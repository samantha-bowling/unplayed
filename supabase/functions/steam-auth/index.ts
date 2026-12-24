// supabase/functions/steam-auth/index.ts
//
// Links a Steam account to an already signed-in Unplayed user (sign-in itself is
// Discord or Twitch). Steam is never trusted through the browser:
//
// 1. POST {action:"start", origin}: needs a signed-in session. Returns the Steam
//    login URL. Steam requires the return address to be on the site named as the
//    realm, so both are the app's own origin (unplayed.wtf or www.unplayed.wtf):
//    Steam shows "Sign into unplayed.wtf" and sends the browser back to
//    <origin>/auth/steam-callback with a short-lived, signed `state` naming the user.
// 2. POST {action:"finish", params}: the app's callback page forwards Steam's reply
//    here, with the same session. We check the state (signature, expiry, and that
//    the session is the same user who started), the reply's shape, then ask Steam
//    itself whether it is genuine (OpenID 2.0 check_authentication). Only then do we
//    write steam_id / steam_name / steam_avatar to that user's row, server-side.
//    Returns {status:"linked"} or {status:"error", reason}.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const FRONTEND_URL = Deno.env.get("FRONTEND_URL") || "https://unplayed.wtf";
const STEAM_API_KEY = Deno.env.get("STEAM_API_KEY") ?? "";

const STEAM_OPENID = "https://steamcommunity.com/openid/login";
const CALLBACK_PATH = "/auth/steam-callback";
const STATE_TTL_MS = 10 * 60 * 1000;
const CLAIMED_ID_RE = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;

// Sites Steam may send the browser back to: the configured frontend, with and
// without "www.", plus any extra origins in STEAM_LINK_ORIGINS (comma-separated).
const ALLOWED_ORIGINS = (() => {
  const set = new Set<string>();
  const add = (raw: string) => {
    try {
      const u = new URL(raw.trim());
      if (u.protocol !== "https:") return;
      set.add(u.origin);
      const host = u.hostname.startsWith("www.") ? u.hostname.slice(4) : `www.${u.hostname}`;
      set.add(`https://${host}${u.port ? `:${u.port}` : ""}`);
    } catch { /* ignore bad entries */ }
  };
  add(FRONTEND_URL);
  for (const o of (Deno.env.get("STEAM_LINK_ORIGINS") ?? "").split(",")) if (o.trim()) add(o);
  return set;
})();
const DEFAULT_ORIGIN = new URL(FRONTEND_URL).origin;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const enc = new TextEncoder();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
const fail = (reason: string) => json({ status: "error", reason });

// ---- signed state -----------------------------------------------------------

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) =>
    c.charCodeAt(0),
  );

let stateKey: Promise<CryptoKey> | null = null;
const getStateKey = () =>
  (stateKey ??= crypto.subtle.importKey(
    "raw",
    enc.encode(`unplayed-steam-link-state:${SERVICE_ROLE_KEY}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  ));

async function signState(userId: string): Promise<string> {
  const payload = b64url(
    enc.encode(JSON.stringify({ u: userId, e: Date.now() + STATE_TTL_MS, n: crypto.randomUUID() })),
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await getStateKey(), enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

/** Returns the user id if the state is genuine and unexpired, else null. */
async function verifyState(state: string | null | undefined): Promise<string | null> {
  if (!state) return null;
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await getStateKey(), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (typeof data?.u !== "string" || typeof data?.e !== "number" || data.e < Date.now()) return null;
    return data.u;
  } catch {
    return null;
  }
}

// ---- handlers ---------------------------------------------------------------

async function sessionUserId(req: Request): Promise<string | null> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error || !data?.user ? null : data.user.id;
}

async function startLink(userId: string, requestedOrigin: unknown): Promise<Response> {
  const origin =
    typeof requestedOrigin === "string" && ALLOWED_ORIGINS.has(requestedOrigin) ? requestedOrigin : DEFAULT_ORIGIN;
  const state = await signState(userId);

  const login = new URL(STEAM_OPENID);
  login.searchParams.set("openid.ns", "http://specs.openid.net/auth/2.0");
  login.searchParams.set("openid.mode", "checkid_setup");
  login.searchParams.set("openid.return_to", `${origin}${CALLBACK_PATH}?state=${encodeURIComponent(state)}`);
  login.searchParams.set("openid.realm", origin);
  login.searchParams.set("openid.identity", "http://specs.openid.net/auth/2.0/identifier_select");
  login.searchParams.set("openid.claimed_id", "http://specs.openid.net/auth/2.0/identifier_select");

  return json({ url: login.toString() });
}

function returnToIsOurs(returnTo: string): boolean {
  try {
    const u = new URL(returnTo);
    return ALLOWED_ORIGINS.has(u.origin) && u.pathname === CALLBACK_PATH;
  } catch {
    return false;
  }
}

async function finishLink(userId: string, raw: unknown): Promise<Response> {
  if (!raw || typeof raw !== "object") return fail("not_verified");
  const p = new Map<string, string>();
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && (k === "state" || k.startsWith("openid."))) p.set(k, v);
  }

  if (p.get("openid.mode") === "cancel") return fail("cancelled");

  const stateUser = await verifyState(p.get("state"));
  if (!stateUser) return fail("expired");
  // Only the account that started the link can finish it.
  if (stateUser !== userId) return fail("session_mismatch");

  // Basic shape of a Steam positive assertion.
  const claimedId = p.get("openid.claimed_id") ?? "";
  const match = claimedId.match(CLAIMED_ID_RE);
  const returnTo = p.get("openid.return_to") ?? "";
  if (
    p.get("openid.mode") !== "id_res" ||
    p.get("openid.op_endpoint") !== STEAM_OPENID ||
    !returnToIsOurs(returnTo) ||
    new URL(returnTo).searchParams.get("state") !== p.get("state") ||
    p.get("openid.identity") !== claimedId ||
    !match
  ) {
    return fail("not_verified");
  }
  const steamId = match[1];

  // Every field we rely on must be covered by Steam's signature (Steam signs all of
  // these; a reply that leaves one out isn't a normal Steam reply).
  const signed = new Set((p.get("openid.signed") ?? "").split(","));
  for (const field of ["op_endpoint", "claimed_id", "identity", "return_to", "response_nonce", "assoc_handle"]) {
    if (!signed.has(field)) return fail("not_verified");
  }

  // Ask Steam whether this assertion is genuine (Steam also refuses a reused one).
  const check = new URLSearchParams();
  for (const [key, value] of p) if (key.startsWith("openid.")) check.set(key, value);
  check.set("openid.mode", "check_authentication");
  try {
    const res = await fetch(STEAM_OPENID, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: check.toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    if (!res.ok || !/(^|\n)is_valid:true(\n|$)/.test(text)) return fail("not_verified");
  } catch (err) {
    console.error("[steam-auth] check_authentication failed:", (err as Error).message);
    return fail("server_error");
  }

  // Public profile is required, since the library import needs it.
  let player: { personaname?: string; avatarfull?: string; communityvisibilitystate?: number; timecreated?: number } | undefined;
  try {
    const res = await fetch(
      `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${STEAM_API_KEY}&steamids=${steamId}`,
      { signal: AbortSignal.timeout(10_000) },
    );
    player = (await res.json())?.response?.players?.[0];
  } catch (err) {
    console.error("[steam-auth] GetPlayerSummaries failed:", (err as Error).message);
    return fail("server_error");
  }
  if (!player) return fail("profile_not_found");
  if (player.communityvisibilitystate !== 3) return fail("profile_private");

  // The Steam account linked before this one, if any.
  const { data: before } = await admin.from("users").select("steam_id").eq("id", userId).maybeSingle();
  const previousSteamId: string | null = before?.steam_id ?? null;

  // Write the verified Steam account to the user's row (service role).
  const { error } = await admin.from("users").upsert(
    {
      id: userId,
      steam_id: steamId,
      steam_name: player.personaname ?? "",
      steam_avatar: player.avatarfull ?? null,
      onboarding_complete: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error) {
    // users.steam_id is unique: this Steam account is linked to another Unplayed account.
    if (error.code === "23505") return fail("already_linked");
    console.error("[steam-auth] saving the link failed:", error.message);
    return fail("server_error");
  }

  // When the Steam account was made (the party room's cake has a candle for each year). On its own, so linking
  // still works if the column isn't there yet; null when Steam doesn't say, so an old account's date never stays.
  const { error: createdError } = await admin
    .from("users")
    .update({ steam_created_at: player.timecreated ? new Date(player.timecreated * 1000).toISOString() : null })
    .eq("id", userId);
  if (createdError) console.warn("[steam-auth] saving the Steam account's date skipped:", createdError.message);

  // Switched to a different Steam account: the old account's games stop counting
  // (marked removed, kept with notes and hidden state). The next import un-marks
  // any that the new account also owns. Without this, the two libraries merged.
  if (previousSteamId && previousSteamId !== steamId) {
    const { error: clearError } = await admin
      .from("user_games")
      .update({ removed_at: new Date().toISOString() })
      .eq("user_id", userId)
      .is("removed_at", null);
    if (clearError) console.error("[steam-auth] marking the old library removed failed:", clearError.message);
  }

  await admin.from("admin_audit_logs").insert({
    user_id: userId,
    action: "steam_link",
    target_user_id: userId,
    metadata: { steam_id: steamId, endpoint: "steam-auth" },
  });

  console.log(`[steam-auth] linked steam ${steamId} to user ${userId}`);
  return json({ status: "linked" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // An old page or link still opening steam-auth directly in the browser.
  if (req.method === "GET") {
    return Response.redirect(`${DEFAULT_ORIGIN}${CALLBACK_PATH}?status=error&reason=refresh`, 302);
  }
  if (req.method !== "POST") return json({ error: "Not Found" }, 404);

  try {
    const userId = await sessionUserId(req);
    if (!userId) return json({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    if (body?.action === "start") return await startLink(userId, body.origin);
    if (body?.action === "finish") return await finishLink(userId, body.params);
    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    console.error("[steam-auth] unexpected error:", (err as Error).message);
    return json({ error: "Something went wrong" }, 500);
  }
});
