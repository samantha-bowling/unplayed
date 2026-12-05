// Shared caller checks for edge functions.
//
// Why this exists: `verify_jwt = true` in config.toml only checks that a token was
// signed by this project. The public anon key shipped in the frontend passes that
// check, so it is not authentication. Functions that do anything admin-only must
// call requireAdmin() first.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export type AdminCaller =
  | { ok: true; kind: "service_role"; userId: null }
  | { ok: true; kind: "admin_user"; userId: string }
  | { ok: false; response: Response };

function deny(status: 401 | 403, message: string, corsHeaders: Record<string, string>): AdminCaller {
  return {
    ok: false,
    response: new Response(JSON.stringify({ error: message }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    }),
  };
}

function bearerToken(req: Request): string | null {
  const header = req.headers.get("Authorization") ?? req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

// True only for a working service-role key. The exact match covers the usual case
// (scheduled jobs and function-to-function calls). The probe covers a key that is
// valid but formatted differently from the env var (for example after a key change);
// only a service-role key can list auth users, so a forged token fails it.
async function isServiceRole(token: string): Promise<boolean> {
  if (SERVICE_ROLE_KEY && token === SERVICE_ROLE_KEY) return true;
  // Only probe tokens that claim to be a service key: a new-style secret key, or a
  // JWT whose (unverified) role says service_role. Anything else (user sessions,
  // the anon key, junk) is refused without a network call, so callers can't make
  // every admin function spend a request on Supabase's admin API.
  if (!looksLikeServiceKey(token)) return false;
  try {
    const probe = createClient(SUPABASE_URL, token, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await probe.auth.admin.listUsers({ page: 1, perPage: 1 });
    return !error;
  } catch {
    return false;
  }
}

function looksLikeServiceKey(token: string): boolean {
  if (token.startsWith("sb_secret_")) return true;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload?.role === "service_role";
  } catch {
    return false;
  }
}

export type UserCaller =
  | { ok: true; userId: string }
  | { ok: false; response: Response };

/**
 * Allows the call only from a signed-in user session. The public anon key and
 * the service role are refused (401): this is for functions that act on behalf
 * of "the current user".
 */
export async function requireUser(
  req: Request,
  corsHeaders: Record<string, string>,
): Promise<UserCaller> {
  const unauthorized = (): UserCaller => ({
    ok: false,
    response: new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    }),
  });

  const token = bearerToken(req);
  if (!token) return unauthorized();

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return unauthorized();

  return { ok: true, userId: data.user.id };
}

/**
 * Allows the call if it comes from a signed-in admin (user_roles, via is_admin)
 * or from the service role (the nightly leaderboard job, other functions).
 * Everyone else gets 401 (no or bad token) or 403 (signed in, not an admin).
 */
export async function requireAdmin(
  req: Request,
  corsHeaders: Record<string, string>,
): Promise<AdminCaller> {
  const token = bearerToken(req);
  if (!token) return deny(401, "Unauthorized", corsHeaders);

  const { data, error } = await admin.auth.getUser(token);
  const user = data?.user;

  if (error || !user) {
    // Not a user session: either the service role or nothing valid.
    if (await isServiceRole(token)) return { ok: true, kind: "service_role", userId: null };
    return deny(401, "Unauthorized", corsHeaders);
  }

  const { data: isAdmin, error: roleError } = await admin.rpc("is_admin", { check_user_id: user.id });
  if (roleError) {
    console.error("[auth] is_admin check failed:", roleError.message);
    return deny(403, "Forbidden", corsHeaders);
  }
  if (isAdmin !== true) return deny(403, "Forbidden", corsHeaders);

  return { ok: true, kind: "admin_user", userId: user.id };
}
