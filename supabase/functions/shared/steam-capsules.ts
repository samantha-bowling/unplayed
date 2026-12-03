// Steam library capsules (portrait box art) for games.library_capsule.
//
// Steam's IStoreBrowseService/GetItems returns each app's real asset paths, including
// newer games whose art lives at hashed paths (the old guessable library_600x900.jpg
// URL 404s for those). Public endpoint, no API key, many app ids per call.
//
// We store the full URL. Steam gives the file name plus an asset_url_format such as
// "steam/apps/620/${FILENAME}?t=1790187113"; the ?t= is Steam's cache-buster, so the
// URL changes when the art does.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const GET_ITEMS_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
const ASSET_BASE = "https://shared.akamai.steamstatic.com/store_item_assets/";
export const CAPSULE_BATCH = 100; // app ids per GetItems call

export type CapsuleLookup =
  | { ok: true; capsules: Map<number, string | null> } // null = Steam answered, no capsule
  | { ok: false; rateLimited: boolean; error: string };

function capsuleUrl(appId: number, assets: Record<string, unknown> | undefined): string | null {
  const file = typeof assets?.library_capsule === "string" ? assets.library_capsule : "";
  if (!file) return null;
  const format = typeof assets?.asset_url_format === "string" && assets.asset_url_format.includes("${FILENAME}")
    ? assets.asset_url_format
    : `steam/apps/${appId}/\${FILENAME}`;
  return ASSET_BASE + format.replace("${FILENAME}", file);
}

/**
 * Looks up library capsules for up to CAPSULE_BATCH app ids in one call.
 * On success every id gets an entry (null when Steam has no capsule for it).
 */
export async function fetchLibraryCapsules(appIds: number[]): Promise<CapsuleLookup> {
  const ids = appIds.slice(0, CAPSULE_BATCH);
  if (ids.length === 0) return { ok: true, capsules: new Map() };

  const input = {
    ids: ids.map((appid) => ({ appid })),
    context: { language: "english", country_code: "US" },
    data_request: { include_assets: true },
  };
  try {
    const res = await fetch(`${GET_ITEMS_URL}?input_json=${encodeURIComponent(JSON.stringify(input))}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429) return { ok: false, rateLimited: true, error: "rate limited" };
    if (!res.ok) return { ok: false, rateLimited: false, error: `HTTP ${res.status}` };
    const payload = await res.json();
    const items: any[] = Array.isArray(payload?.response?.store_items) ? payload.response.store_items : [];

    // Steam answered the call, so every id asked about gets a result: null unless
    // Steam returned a capsule for it. (Unknown apps come back with appid 0 and
    // their id in `id`, so match on `id`.)
    const capsules = new Map<number, string | null>(ids.map((id) => [id, null]));
    for (const item of items) {
      const appId = Number(item?.id ?? item?.appid);
      if (!capsules.has(appId) || item?.success !== 1) continue;
      capsules.set(appId, capsuleUrl(appId, item?.assets));
    }
    return { ok: true, capsules };
  } catch (err) {
    return { ok: false, rateLimited: false, error: (err as Error).message };
  }
}

/** Saves capsules (and the time they were checked). Returns how many rows failed. */
export async function saveLibraryCapsules(
  supabase: SupabaseClient,
  capsules: Map<number, string | null>,
): Promise<number> {
  const checkedAt = new Date().toISOString();
  const entries = [...capsules.entries()];
  let failed = 0;
  for (let i = 0; i < entries.length; i += 10) {
    const results = await Promise.all(
      entries.slice(i, i + 10).map(([id, url]) =>
        supabase.from("games").update({ library_capsule: url, library_capsule_checked_at: checkedAt }).eq("id", id)
      ),
    );
    for (const r of results) {
      if (r.error) {
        failed++;
        console.error("[steam-capsules] save failed:", r.error.message);
      }
    }
  }
  return failed;
}

/** Fetch and save in one go, for the enrichment paths. Best-effort: never throws. */
export async function refreshLibraryCapsules(supabase: SupabaseClient, appIds: number[]): Promise<void> {
  for (let i = 0; i < appIds.length; i += CAPSULE_BATCH) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1000));
    const lookup = await fetchLibraryCapsules(appIds.slice(i, i + CAPSULE_BATCH));
    if (!lookup.ok) {
      console.error("[steam-capsules] lookup failed:", lookup.error);
      return;
    }
    await saveLibraryCapsules(supabase, lookup.capsules);
  }
}
