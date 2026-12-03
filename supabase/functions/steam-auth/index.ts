// supabase/functions/steam-auth/index.ts
//
// Links a Steam account to an already signed-in Unplayed user (sign-in itself is
// Discord or Twitch). Steam is never trusted through the browser:
//
// 1. POST /steam-auth (signed-in session required): returns the Steam login URL.
//    The return address carries a short-lived, signed `state` naming the user.
// 2. GET /steam-auth/callback: Steam sends the browser back here. We verify the
//    `state` signature and expiry, then ask Steam itself whether the login
//    assertion is genuine (OpenID 2.0 check_authentication). Only then do we
//    write steam_id / steam_name / steam_avatar to that user's row, server-side.
// 3. The browser is redirected to /auth/steam-callback?status=linked, or
//    ?status=error&reason=<code>. The URL never carries a Steam ID to trust.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const FRONTEND_URL = Deno.env.get("FRONTEND_URL") || "https://unplayed.wtf";
const STEAM_API_KEY = Deno.env.get("STEAM_API_KEY") ?? "";

const STEAM_OPENID = "https://steamcommunity.com/openid/login";
const RETURN_URL = `${SUPABASE_URL}/functions/v1/steam-auth/callback`;
const REALM = FRONTEND_URL;
const STATE_TTL_MS = 10 * 60 * 1000;
const CLAIMED_ID_RE = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;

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

// Back to the app. Only a status and a reason code travel in the URL.
const toFrontend = (params: Record<string, string>) =>
  Response.redirect(
    `${FRONTEND_URL}/auth/steam-callback?${new URLSearchParams(params).toString()}`,
    302,
  );
const fail = (reason: string) => toFrontend({ status: "error", reason });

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
async function verifyState(state: string | null): Promise<string | null> {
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

async function startLink(req: Request): Promise<Response> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return json({ error: "Unauthorized" }, 401);

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return json({ error: "Unauthorized" }, 401);

  const state = await signState(data.user.id);
  const login = new URL(STEAM_OPENID);
  login.searchParams.set("openid.ns", "http://specs.openid.net/auth/2.0");
  login.searchParams.set("openid.mode", "checkid_setup");
  login.searchParams.set("openid.return_to", `${RETURN_URL}?state=${encodeURIComponent(state)}`);
  login.searchParams.set("openid.realm", REALM);
  login.searchParams.set("openid.identity", "http://specs.openid.net/auth/2.0/identifier_select");
  login.searchParams.set("openid.claimed_id", "http://specs.openid.net/auth/2.0/identifier_select");

  return json({ url: login.toString() });
}

async function finishLink(url: URL): Promise<Response> {
  const p = url.searchParams;

  // Steam can also send the user back after they cancel.
  if (p.get("openid.mode") === "cancel") return fail("cancelled");

  const userId = await verifyState(p.get("state"));
  if (!userId) return fail("expired");

  // Basic shape of a Steam positive assertion.
  const claimedId = p.get("openid.claimed_id") ?? "";
  const match = claimedId.match(CLAIMED_ID_RE);
  if (
    p.get("openid.mode") !== "id_res" ||
    p.get("openid.op_endpoint") !== STEAM_OPENID ||
    !(p.get("openid.return_to") ?? "").startsWith(RETURN_URL) ||
    p.get("openid.identity") !== claimedId ||
    !match
  ) {
    return fail("not_verified");
  }
  const steamId = match[1];

  // Ask Steam whether this assertion is genuine (and unused: Steam enforces the nonce).
  const check = new URLSearchParams();
  for (const [key, value] of p.entries()) if (key.startsWith("openid.")) check.set(key, value);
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
  let player: { personaname?: string; avatarfull?: string; communityvisibilitystate?: number } | undefined;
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

  await admin.from("admin_audit_logs").insert({
    user_id: userId,
    action: "steam_link",
    target_user_id: userId,
    metadata: { steam_id: steamId, endpoint: "steam-auth" },
  });

  console.log(`[steam-auth] linked steam ${steamId} to user ${userId}`);
  return toFrontend({ status: "linked" });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const isCallback = url.pathname.endsWith("/callback");

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (req.method === "POST" && !isCallback) return await startLink(req);
    if (req.method === "GET" && isCallback) return await finishLink(url);

    // An old page still opening /steam-auth?uid=... directly: ask for a refresh.
    if (req.method === "GET") return fail("refresh");

    return json({ error: "Not Found" }, 404);
  } catch (err) {
    console.error("[steam-auth] unexpected error:", (err as Error).message);
    return isCallback ? fail("server_error") : json({ error: "Something went wrong" }, 500);
  }
});
