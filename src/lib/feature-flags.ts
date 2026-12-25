/**
 * Feature flags for controlling application behavior.
 * Use these to enable/disable features or rollback changes quickly.
 */
export const FEATURE_FLAGS = {
  /**
   * When true, use direct Supabase RPC calls instead of edge functions
   * for metrics calculations. This reduces edge function invocations.
   * Set to false to rollback to edge function calls if issues arise.
   */
  USE_DIRECT_RPC: true,

  /**
   * The 3D store (src/store). On for everyone since 2026-12-08 (desktop only; phones always get the
   * classic site). ?store=1 was the per-browser opt-in before launch (see isStoreEnabled in src/store/index.ts).
   */
  STORE_MODE: true,

  /**
   * The Backlog rooms behind the back hall's EMERGENCY EXIT (the lobby, the Rotunda, its six rooms, the Great
   * Library, Bob's room). Open (Sam, 2026-12-23; closed 12-14 to 12-23 while the rooms were redone). Set to false to close it
   * again: the door just doesn't open (clicking it or walking into it), and the hall, break room, restroom and
   * stockroom stay open. The library needs docs/runbooks/great-library-2026-12.md (steps 2 to 4 and 6) in the
   * live database. The hosted playtest artifact and the dev preview use StoreExperience's `backlogOpen` prop.
   */
  BACKLOG_ROOMS: true,

  /**
   * Member link previews (src/lib/share-card.ts): SHARE and COPY PAGE LINK hand out
   * card.unplayed.wtf/u/<id>, which chat apps preview with the member's card. Turn on once the
   * share address answers (runbook docs/runbooks/member-cards-2026-12.md, step 6).
   */
  SHARE_CARDS: true,

  /**
   * Visiting someone else's store (board VisitStore): the owner's switches on the Member file and
   * phone Me, WALK INTO THEIR STORE on member pages, STORE ▸ on the leaderboard. On since 2026-12-08
   * (runbooks docs/runbooks/visit-stores-2026-12.md, store-link-previews-2026-12.md).
   */
  VISIT_STORES: true,

  /**
   * Extended cache staleness times (in milliseconds).
   * These values are used when USE_DIRECT_RPC is true to reduce API calls.
   */
  CACHE_STALE_TIMES: {
    SPENDING_METRICS: 4 * 60 * 60 * 1000, // 4 hours
    GENRE_STATS: 30 * 60 * 1000, // 30 minutes
    SHELF_LIFE: 30 * 60 * 1000, // 30 minutes
    DUST_BREAKDOWNS: 30 * 60 * 1000, // 30 minutes
    CLEAN_SCORE_BREAKDOWNS: 30 * 60 * 1000, // 30 minutes
    USER_METRICS: 30 * 60 * 1000, // 30 minutes
  },
} as const;

/**
 * Data retention periods in days for database cleanup.
 * Only affects non-user-data tables.
 */
export const RETENTION_DAYS = {
  /** Completed/failed entries in steam_app_queue */
  COMPLETED_QUEUE_ITEMS: 7,
  /** Old sync status records in steam_app_sync */
  OLD_SYNC_RECORDS: 30,
} as const;

export type FeatureFlags = typeof FEATURE_FLAGS;
export type RetentionDays = typeof RETENTION_DAYS;
