/**
 * Unplayed v1 time capsule: a stand-in for the Supabase client.
 *
 * The snapshot of v1 served at /v1 never talks to the live database. Every query
 * the v1 code makes is answered from time-capsule.json (one player's data,
 * exported on the day v1 ended), with a small in-memory imitation of the
 * PostgREST query builder: select (with embedded `games` / `user_roles`), the
 * filters v1 uses, or(), order, range, limit, count, single/maybeSingle, and
 * in-memory insert/update/upsert/delete that last until the page reloads.
 * Sign-in always succeeds as the capsule's player; nothing is ever sent anywhere.
 */
import capsule from './time-capsule.json';

type Row = Record<string, any>;
type Result = { data: any; error: any; count?: number | null; status?: number; statusText?: string };

const DATA = capsule as any;
const ME: Row = DATA.user;
export const MUSEUM_USER_ID: string = ME.id;
export const MUSEUM_EXPORTED_AT: string = DATA.exported_at;

// ---------------------------------------------------------------- tables
const tables: Record<string, Row[]> = {
  users: [ME],
  v_public_profiles: [ME],
  user_games: DATA.user_games,
  games: DATA.games,
  game_prices: DATA.game_prices,
  user_metrics: DATA.user_metrics,
  user_spending_metrics: DATA.user_spending_metrics,
  user_clean_score_breakdowns: DATA.user_clean_score_breakdowns,
  game_dust_breakdowns: DATA.game_dust_breakdowns,
  user_genre_stats: DATA.user_genre_stats,
  user_shelf_life: DATA.user_shelf_life,
  leaderboard_entries: DATA.leaderboard,
  leaderboard_snapshots: DATA.leaderboard,
  user_roles: [], // nobody is an admin in the capsule
};
const gamesById = new Map<number, Row>(DATA.games.map((g: Row) => [Number(g.id), g]));

function tableRows(name: string): Row[] {
  if (!tables[name]) tables[name] = [];
  return tables[name];
}

// ---------------------------------------------------------------- helpers
function getPath(row: Row, path: string): any {
  return path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), row as any);
}

const DATE_LIKE = /^\d{4}-\d{2}-\d{2}/;
function compare(a: any, b: any): number {
  if (a == null && b == null) return 0;
  if (typeof a === 'number' || typeof b === 'number') {
    const na = Number(a), nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b) ? 0 : String(a) < String(b) ? -1 : 1;
  const sa = String(a), sb = String(b);
  if (DATE_LIKE.test(sa) && DATE_LIKE.test(sb)) {
    const ta = Date.parse(sa), tb = Date.parse(sb);
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
  }
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function parseLiteral(v: string): any {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}

function likeToRegex(pattern: string, insensitive: boolean): RegExp {
  const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
  return new RegExp(`^${esc}$`, insensitive ? 'i' : '');
}

function test(op: string, actual: any, expected: any): boolean {
  switch (op) {
    case 'eq': return actual != null && compare(actual, expected) === 0;
    case 'neq': return actual == null || compare(actual, expected) !== 0;
    case 'gt': return actual != null && compare(actual, expected) > 0;
    case 'gte': return actual != null && compare(actual, expected) >= 0;
    case 'lt': return actual != null && compare(actual, expected) < 0;
    case 'lte': return actual != null && compare(actual, expected) <= 0;
    case 'is': return expected === null ? actual == null : actual === expected;
    case 'in': return (expected as any[]).some((e) => actual != null && compare(actual, e) === 0);
    case 'like': return actual != null && likeToRegex(String(expected), false).test(String(actual));
    case 'ilike': return actual != null && likeToRegex(String(expected), true).test(String(actual));
    case 'cs':
    case 'contains': {
      const arr = Array.isArray(actual) ? actual : [];
      return (Array.isArray(expected) ? expected : [expected]).every((e) => arr.includes(e));
    }
    default: return true;
  }
}

/** Split on commas that aren't inside parentheses. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** One PostgREST condition, e.g. "hidden.is.null" or "playtime_minutes.lt.30". */
function parseCondition(cond: string): (row: Row) => boolean {
  const m = cond.match(/^(and|or)\((.*)\)$/s);
  if (m) {
    const parts = splitTop(m[2]).map(parseCondition);
    return m[1] === 'and' ? (r) => parts.every((p) => p(r)) : (r) => parts.some((p) => p(r));
  }
  const pieces = cond.split('.');
  const ops = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is', 'in', 'like', 'ilike', 'cs', 'not'];
  const opIdx = pieces.findIndex((p, i) => i > 0 && ops.includes(p));
  const col = pieces.slice(0, opIdx).join('.');
  let op = pieces[opIdx];
  let rest = pieces.slice(opIdx + 1).join('.');
  let negate = false;
  if (op === 'not') {
    negate = true;
    op = rest.split('.')[0];
    rest = rest.split('.').slice(1).join('.');
  }
  let value: any = parseLiteral(rest);
  if (op === 'in') value = rest.replace(/^\(|\)$/g, '').split(',').map((v) => parseLiteral(v.trim().replace(/^"|"$/g, '')));
  if (op === 'like' || op === 'ilike') value = rest.replace(/\*/g, '%');
  return (row) => {
    const ok = test(op, getPath(row, col), value);
    return negate ? !ok : ok;
  };
}

// ---------------------------------------------------------------- select
type Embed = { key: string; relation: string; inner: boolean };
type Selection = { all: boolean; columns: Array<{ key: string; source: string }>; embeds: Embed[] };

function parseSelect(select: string | undefined): Selection {
  const sel: Selection = { all: false, columns: [], embeds: [] };
  const text = (select ?? '*').replace(/\s+/g, '');
  if (!text) { sel.all = true; return sel; }
  for (const token of splitTop(text)) {
    const em = token.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\((.*)\)$/);
    if (em) {
      const [, alias, name, hint] = em;
      // "games:game_id(...)" embeds games through the game_id column.
      const relation = name === 'game_id' ? 'games' : name;
      sel.embeds.push({ key: alias || name, relation, inner: hint === 'inner' });
      continue;
    }
    if (token === '*') { sel.all = true; continue; }
    const cm = token.match(/^(?:(\w+):)?(\w+)(?:::\w+)?$/);
    if (cm) sel.columns.push({ key: cm[1] || cm[2], source: cm[2] });
  }
  if (sel.columns.length === 0) sel.all = true;
  return sel;
}

function embedValue(row: Row, relation: string): any {
  if (relation === 'games') return gamesById.get(Number(row.game_id ?? row.app_id)) ?? null;
  if (relation === 'user_roles') return tableRows('user_roles').filter((r) => r.user_id === row.id);
  return null;
}

function shape(row: Row, sel: Selection): Row {
  const out: Row = sel.all ? { ...row } : {};
  for (const c of sel.columns) out[c.key] = row[c.source];
  for (const e of sel.embeds) {
    const v = embedValue(row, e.relation);
    out[e.key] = Array.isArray(v) ? v.map((x) => ({ ...x })) : v ? { ...v } : null;
  }
  return out;
}

// ---------------------------------------------------------------- query builder
type Mutation = { kind: 'insert' | 'update' | 'upsert' | 'delete'; values?: any; onConflict?: string };

class Query implements PromiseLike<Result> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ path: string; ascending: boolean; nullsFirst: boolean }> = [];
  private from = 0;
  private to: number | null = null;
  private selection: Selection | null = null;
  private countMode: string | null = null;
  private head = false;
  private mode: 'many' | 'single' | 'maybeSingle' = 'many';
  private mutation: Mutation | null = null;
  private returning = false;

  constructor(private table: string) {}

  select(columns?: string, opts?: { count?: string; head?: boolean }) {
    if (this.mutation) this.returning = true;
    this.selection = parseSelect(columns);
    if (opts?.count) this.countMode = opts.count;
    if (opts?.head) this.head = true;
    return this;
  }
  insert(values: any) { this.mutation = { kind: 'insert', values }; return this; }
  upsert(values: any, opts?: { onConflict?: string }) { this.mutation = { kind: 'upsert', values, onConflict: opts?.onConflict }; return this; }
  update(values: any) { this.mutation = { kind: 'update', values }; return this; }
  delete() { this.mutation = { kind: 'delete' }; return this; }

  private add(fn: (row: Row) => boolean) { this.filters.push(fn); return this; }
  eq(col: string, v: any) { return this.add((r) => test('eq', getPath(r, col), v)); }
  neq(col: string, v: any) { return this.add((r) => test('neq', getPath(r, col), v)); }
  gt(col: string, v: any) { return this.add((r) => test('gt', getPath(r, col), v)); }
  gte(col: string, v: any) { return this.add((r) => test('gte', getPath(r, col), v)); }
  lt(col: string, v: any) { return this.add((r) => test('lt', getPath(r, col), v)); }
  lte(col: string, v: any) { return this.add((r) => test('lte', getPath(r, col), v)); }
  is(col: string, v: any) { return this.add((r) => test('is', getPath(r, col), v)); }
  in(col: string, vs: any[]) { return this.add((r) => test('in', getPath(r, col), vs)); }
  like(col: string, v: string) { return this.add((r) => test('like', getPath(r, col), v)); }
  ilike(col: string, v: string) { return this.add((r) => test('ilike', getPath(r, col), v)); }
  contains(col: string, v: any) { return this.add((r) => test('contains', getPath(r, col), v)); }
  not(col: string, op: string, v: any) {
    const value = op === 'in' && typeof v === 'string' ? v.replace(/^\(|\)$/g, '').split(',').map(parseLiteral) : v;
    return this.add((r) => !test(op, getPath(r, col), value));
  }
  filter(col: string, op: string, v: any) { return this.add((r) => test(op, getPath(r, col), v)); }
  match(obj: Row) { Object.entries(obj).forEach(([k, v]) => this.eq(k, v)); return this; }
  or(expr: string) {
    const parts = splitTop(expr).map(parseCondition);
    return this.add((r) => parts.some((p) => p(r)));
  }
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string }) {
    const path = col.replace(/^(\w+)\((\w+)\)$/, '$1.$2');
    const ascending = opts?.ascending ?? true;
    this.orders.push({ path: opts?.foreignTable ? `${opts.foreignTable}.${path}` : path, ascending, nullsFirst: opts?.nullsFirst ?? !ascending });
    return this;
  }
  range(from: number, to: number) { this.from = from; this.to = to; return this; }
  limit(n: number) { this.to = this.from + n - 1; return this; }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybeSingle'; return this; }
  abortSignal() { return this; }
  returns() { return this; }
  throwOnError() { return this; }

  private matching(rows: Row[]): Row[] {
    const sel = this.selection ?? parseSelect('*');
    let shaped = rows.map((row) => ({ row, view: shape(row, sel) }));
    // Embedded filters ("games.name") read the embedded object; !inner drops rows without one.
    for (const e of sel.embeds) if (e.inner) shaped = shaped.filter((x) => x.view[e.key] != null);
    shaped = shaped.filter((x) => this.filters.every((f) => f({ ...x.row, ...x.view })));
    return shaped.map((x) => x.view).map((v, i) => Object.assign(v, { __row: shaped[i].row }));
  }

  private run(): Result {
    const rows = tableRows(this.table);
    if (this.mutation) return this.mutate(rows);

    let result = this.matching(rows);
    for (const o of [...this.orders].reverse()) {
      result = [...result].sort((a, b) => {
        const va = getPath(a, o.path), vb = getPath(b, o.path);
        if (va == null || vb == null) {
          if (va == null && vb == null) return 0;
          return (va == null ? -1 : 1) * (o.nullsFirst ? 1 : -1);
        }
        const c = compare(va, vb);
        return o.ascending ? c : -c;
      });
    }
    const count = this.countMode ? result.length : null;
    const sliced = this.to === null ? result.slice(this.from) : result.slice(this.from, this.to + 1);
    const data = sliced.map(({ __row, ...rest }) => rest);
    return this.finish(this.head ? null : data, count);
  }

  private mutate(rows: Row[]): Result {
    const m = this.mutation!;
    let affected: Row[] = [];
    if (m.kind === 'update') {
      affected = rows.filter((r) => this.filters.every((f) => f(r)));
      for (const r of affected) Object.assign(r, m.values, { updated_at: new Date().toISOString() });
    } else if (m.kind === 'delete') {
      affected = rows.filter((r) => this.filters.every((f) => f(r)));
      tables[this.table] = rows.filter((r) => !affected.includes(r));
    } else {
      const list = Array.isArray(m.values) ? m.values : [m.values];
      const keys = (m.onConflict ?? 'id').split(',').map((k) => k.trim());
      for (const v of list) {
        const existing = m.kind === 'upsert' ? rows.find((r) => keys.every((k) => r[k] != null && r[k] === v[k])) : undefined;
        if (existing) { Object.assign(existing, v); affected.push(existing); }
        else { const row = { id: crypto.randomUUID?.() ?? String(Math.random()), ...v }; rows.push(row); affected.push(row); }
      }
    }
    if (!this.returning) return this.finish(null, null);
    const sel = this.selection ?? parseSelect('*');
    return this.finish(affected.map((r) => shape(r, sel)), null);
  }

  private finish(data: any, count: number | null): Result {
    if (this.mode === 'many' || data === null) return { data, error: null, count, status: 200, statusText: 'OK' };
    const list = data as Row[];
    if (list.length === 1) return { data: list[0], error: null, count, status: 200, statusText: 'OK' };
    if (list.length === 0 && this.mode === 'maybeSingle') return { data: null, error: null, count, status: 200, statusText: 'OK' };
    return {
      data: null,
      error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: '', hint: '' },
      count,
      status: 406,
      statusText: 'Not Acceptable',
    };
  }

  then<T1 = Result, T2 = never>(
    onfulfilled?: ((value: Result) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: any) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    let result: Result;
    try { result = this.run(); } catch (e: any) { result = { data: null, error: { message: String(e?.message ?? e) } }; }
    return Promise.resolve(result).then(onfulfilled, onrejected);
  }
}

// ---------------------------------------------------------------- RPCs
const counted = () => tableRows('user_games').filter((ug) => !ug.hidden && !ug.removed_at);

const rpcs: Record<string, (args: any) => any> = {
  get_public_user_metrics: () => tableRows('user_metrics').map((m) => ({ ...m })),
  get_public_top_genres: () =>
    [...tableRows('user_genre_stats')]
      .sort((a, b) => b.game_count - a.game_count || String(a.genre_name).localeCompare(b.genre_name))
      .slice(0, 5)
      .map((g) => ({ genre_name: g.genre_name })),
  get_public_dustiest_game: () => {
    const top = [...tableRows('game_dust_breakdowns')].sort((a, b) => b.current_dust_score - a.current_dust_score)[0];
    return top ? [{ game_name: top.game_name, current_dust_score: top.current_dust_score, header_image: top.header_image }] : [];
  },
  get_public_top_played_game: () => {
    const top = [...counted()].filter((ug) => ug.playtime_minutes != null)
      .sort((a, b) => b.playtime_minutes - a.playtime_minutes)[0];
    const game = top ? gamesById.get(Number(top.game_id)) : null;
    return top ? [{ game_name: game?.name ?? 'Unknown', playtime_hours: top.playtime_minutes / 60 }] : [];
  },
  // The saved numbers are part of the capsule; "recalculating" keeps them as they were.
  calculate_user_metrics_with_clean_score: () => ({ success: true, ...tableRows('user_metrics')[0] }),
  refresh_user_dust_breakdowns: () => tableRows('game_dust_breakdowns').length,
  upsert_user_spending_metrics: () => ({ success: true }),
  mark_onboarding_complete: () => true,
  is_admin: () => false,
  has_role: () => false,
};

// ---------------------------------------------------------------- auth
const session: any = {
  access_token: 'time-capsule',
  refresh_token: 'time-capsule',
  token_type: 'bearer',
  expires_in: 10 ** 9,
  expires_at: Math.floor(Date.now() / 1000) + 10 ** 9,
  user: {
    id: ME.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: undefined,
    app_metadata: { provider: 'discord', providers: ['discord'] },
    user_metadata: { full_name: ME.steam_name, name: ME.steam_name, avatar_url: ME.steam_avatar },
    created_at: ME.created_at,
  },
};

const NOT_HERE = { message: 'This is the Unplayed v1 time capsule. Sign in on the current Unplayed to use your own library.' };

const auth = {
  getSession: async () => ({ data: { session }, error: null }),
  getUser: async () => ({ data: { user: session.user }, error: null }),
  refreshSession: async () => ({ data: { session, user: session.user }, error: null }),
  onAuthStateChange: (cb: (event: string, s: any) => void) => {
    setTimeout(() => cb('SIGNED_IN', session), 0);
    return { data: { subscription: { id: 'time-capsule', callback: cb, unsubscribe() {} } } };
  },
  signInWithOAuth: async () => ({ data: { provider: null, url: null }, error: NOT_HERE }),
  signOut: async () => ({ error: null }),
  setSession: async () => ({ data: { session, user: session.user }, error: null }),
  exchangeCodeForSession: async () => ({ data: { session, user: session.user }, error: null }),
};

// ---------------------------------------------------------------- functions
export function museumFunction(name: string): { data: any; error: any } {
  switch (name) {
    case 'fetch-steam-reviews':
      return { data: { success: false, error: 'Reviews aren’t part of the time capsule.' }, error: null };
    case 'steam-auth':
    case 'import-library':
    case 'delete-account':
      return { data: null, error: NOT_HERE };
    case 'get-sales':
      return { data: { sales: [], complete: true }, error: null };
    default:
      return { data: { success: true }, error: null };
  }
}

export const supabase: any = {
  from: (table: string) => new Query(table),
  rpc: (name: string, args?: any) => {
    const handler = rpcs[name];
    const result: Result = handler
      ? { data: handler(args ?? {}), error: null }
      : { data: null, error: null };
    return Object.assign(Promise.resolve(result), {
      single: () => Promise.resolve({ ...result, data: Array.isArray(result.data) ? result.data[0] ?? null : result.data }),
      maybeSingle: () => Promise.resolve({ ...result, data: Array.isArray(result.data) ? result.data[0] ?? null : result.data }),
    });
  },
  auth,
  functions: { invoke: async (name: string) => museumFunction(name) },
  channel: () => {
    const ch: any = { on: () => ch, subscribe: () => ch, unsubscribe: async () => 'ok' };
    return ch;
  },
  removeChannel: async () => 'ok',
  removeAllChannels: async () => [],
  storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
};
