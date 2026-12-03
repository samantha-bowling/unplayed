// Steam store data per game: library capsule (portrait box art) and user tags.
//
// Steam's IStoreBrowseService/GetItems returns each app's real asset paths, including
// newer games whose art lives at hashed paths (the old guessable library_600x900.jpg
// URL 404s for those), and its top user tags by weight. Public endpoint, no API key,
// many app ids per call.
//
// games.library_capsule: the full URL. Steam gives the file name plus an
//   asset_url_format such as "steam/apps/620/${FILENAME}?t=1790187113"; the ?t= is
//   Steam's cache-buster, so the URL changes when the art does.
// games.tags: up to 20 tag names, highest weight first ("Horror", "Roguelike"...).
//   GetItems returns tag ids; names come from IStoreService/GetTagList (cached).
// games.library_capsule_checked_at: when both were last fetched from Steam.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const GET_ITEMS_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
const TAG_LIST_URL = "https://api.steampowered.com/IStoreService/GetTagList/v1/?language=english";
const ASSET_BASE = "https://shared.akamai.steamstatic.com/store_item_assets/";
export const CAPSULE_BATCH = 100; // app ids per GetItems call
const TAG_COUNT = 20;

export type StoreItemData = { capsule: string | null; tags: string[] | null };

export type CapsuleLookup =
  | { ok: true; capsules: Map<number, StoreItemData> } // nulls = Steam answered, has none
  | { ok: false; rateLimited: boolean; error: string };

function capsuleUrl(appId: number, assets: Record<string, unknown> | undefined): string | null {
  const file = typeof assets?.library_capsule === "string" ? assets.library_capsule : "";
  if (!file) return null;
  const format = typeof assets?.asset_url_format === "string" && assets.asset_url_format.includes("${FILENAME}")
    ? assets.asset_url_format
    : `steam/apps/${appId}/\${FILENAME}`;
  return ASSET_BASE + format.replace("${FILENAME}", file);
}

// Tag id -> name. Fetched once per function instance; a failed fetch is retried
// on the next call rather than cached.
let tagNames: Promise<Map<number, string>> | null = null;
function getTagNames(): Promise<Map<number, string>> {
  tagNames ??= (async () => {
    const res = await fetch(TAG_LIST_URL, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`tag list HTTP ${res.status}`);
    const payload = await res.json();
    const list: any[] = Array.isArray(payload?.response?.tags) ? payload.response.tags : [];
    if (list.length === 0) throw new Error("tag list empty");
    return new Map(list.map((t) => [Number(t.tagid), String(t.name)]));
  })().catch((err) => {
    tagNames = null;
    throw err;
  });
  return tagNames;
}

function tagList(tags: unknown, names: Map<number, string>): string[] | null {
  if (!Array.isArray(tags)) return null;
  const out = [...tags]
    .sort((a: any, b: any) => Number(b?.weight ?? 0) - Number(a?.weight ?? 0))
    .map((t: any) => names.get(Number(t?.tagid)))
    .filter((n): n is string => !!n)
    .slice(0, TAG_COUNT);
  return out.length > 0 ? out : null;
}

/**
 * Looks up box art and tags for up to CAPSULE_BATCH app ids in one call.
 * On success every id gets an entry (nulls when Steam has none for it).
 */
export async function fetchLibraryCapsules(appIds: number[]): Promise<CapsuleLookup> {
  const ids = appIds.slice(0, CAPSULE_BATCH);
  if (ids.length === 0) return { ok: true, capsules: new Map() };

  const input = {
    ids: ids.map((appid) => ({ appid })),
    context: { language: "english", country_code: "US" },
    data_request: { include_assets: true, include_tag_count: TAG_COUNT },
  };
  try {
    const names = await getTagNames();
    const res = await fetch(`${GET_ITEMS_URL}?input_json=${encodeURIComponent(JSON.stringify(input))}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429) return { ok: false, rateLimited: true, error: "rate limited" };
    if (!res.ok) return { ok: false, rateLimited: false, error: `HTTP ${res.status}` };
    const payload = await res.json();
    const items: any[] = Array.isArray(payload?.response?.store_items) ? payload.response.store_items : [];

    // Steam answered the call, so every id asked about gets a result: nulls unless
    // Steam returned data for it. (Unknown apps come back with appid 0 and their
    // id in `id`, so match on `id`.)
    const capsules = new Map<number, StoreItemData>(ids.map((id) => [id, { capsule: null, tags: null }]));
    for (const item of items) {
      const appId = Number(item?.id ?? item?.appid);
      if (!capsules.has(appId) || item?.success !== 1) continue;
      capsules.set(appId, { capsule: capsuleUrl(appId, item?.assets), tags: tagList(item?.tags, names) });
    }
    return { ok: true, capsules };
  } catch (err) {
    return { ok: false, rateLimited: false, error: (err as Error).message };
  }
}

/** Saves box art, tags and the time they were checked. Returns how many rows failed. */
export async function saveLibraryCapsules(
  supabase: SupabaseClient,
  capsules: Map<number, StoreItemData>,
): Promise<number> {
  const checkedAt = new Date().toISOString();
  const entries = [...capsules.entries()];
  let failed = 0;
  for (let i = 0; i < entries.length; i += 10) {
    const results = await Promise.all(
      entries.slice(i, i + 10).map(([id, data]) =>
        supabase
          .from("games")
          .update({ library_capsule: data.capsule, tags: data.tags, library_capsule_checked_at: checkedAt })
          .eq("id", id)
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
