import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/hooks/use-profile';
import { useLeaderboardData, type LeaderboardEntry } from '@/hooks/use-leaderboard-data';
import { pageWindow } from '@/lib/library-shelf';
import { canWalkIn, usePublicMembers } from '@/hooks/use-visitor-store';
import { visitStorePath } from '@/lib/visit-store';
import {
  BOARDS,
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  VISIBILITY,
  boardFrom,
  moveCell,
  playerName,
  snapshotDay,
  snapshotTime,
  type Board,
  type Move,
  type Visibility,
} from '@/lib/leaderboard-view';
import SteamLoader from '@/components/SteamLoader';
import { PageTitle, TabPanel } from '../parts';

/**
 * Classic v2's Leaderboard (board V2Leaderboard): DUST DYNASTY and CLEAN SWEEP, the same two boards
 * the store's arcade cabinets show. Ranks come from the daily snapshot (leaderboard_entries, latest
 * snapshot_date). Both boards keep yesterday's rank (Clean Sweep since 2026-12-08), so both have SINCE YESTERDAY.
 */

const MOVE_COLOR: Record<Move['tone'], string> = {
  up: 'text-unplayed-mint',
  down: 'text-[#FF3C38]',
  same: 'text-[#A8B2A8]',
  new: 'text-unplayed-amber',
};
const SKIP_KEY = 'unplayed:leaderboard:welcome-later';

export default function ClassicLeaderboard() {
  const [params, setParams] = useSearchParams();
  const board = boardFrom(params.get('board'));
  const { user } = useAuth();
  const { profile } = useProfile();

  const pick = (b: Board) => {
    const next = new URLSearchParams(params);
    if (b === 'clean') next.set('board', 'clean');
    else next.delete('board');
    setParams(next, { replace: true });
  };

  const welcome = !!user && !!profile && !profile.leaderboard_prompt_shown;

  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-8 px-4 pb-16 pt-8 md:gap-10 md:px-8 md:pb-16 md:pt-11">
        <div className="flex flex-col gap-3.5">
          <div role="group" aria-label="Board" className="inline-flex self-start border-[3px] border-[#2E352F]">
            {BOARDS.map((b) => (
              <button
                key={b.id}
                onClick={() => pick(b.id)}
                aria-pressed={board === b.id}
                className={`px-3 py-2 font-pixel text-[9px] md:px-3.5 md:text-[11px] ${board === b.id ? (b.id === 'dust' ? 'bg-[#EF5DFF] text-[#0B0C0B]' : 'bg-unplayed-mint text-[#0B0C0B]') : 'text-[#A8B2A8] hover:text-[#E8EDE8]'}`}
              >
                {b.label}
              </button>
            ))}
          </div>
          <PageTitle
            title={board === 'dust' ? 'DUST DYNASTY' : 'CLEAN SWEEP'}
            line={
              board === 'dust'
                ? 'All-time rankings: the most neglected libraries on Unplayed. Highest dust wins. Nobody really wins.'
                : 'The other board: highest Clean Score, the same one the Dust Report and the store’s second cabinet show. Playing what you own pays off here.'
            }
            action={
              user && (
                <a href="#visibility" className="classic-btn self-start bg-[#2E352F] px-4 text-sm !text-[#E8EDE8] md:self-auto md:text-[15px] lg:hidden">
                  ⚙ MY VISIBILITY
                </a>
              )
            }
          />
        </div>
        {welcome && <WelcomeStrip />}
        {/* keyed by board so paging starts over on a switch */}
        <BoardBody key={board} board={board} />
      </main>
    </div>
  );
}

function BoardBody({ board }: { board: Board }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, isLoading, error, refetch, userEntry, lastUpdated, pagination } = useLeaderboardData(board, DEFAULT_PAGE_SIZE);
  const rows = data ?? [];
  const dust = board === 'dust';
  const day = snapshotDay(lastUpdated.date);
  const when = useMemo(() => snapshotTime(), []);
  const onPage = !!user && rows.some((r) => r.user_id === user.id);
  const cols = dust ? 4 : 3;
  const scoreColor = dust ? 'text-[#EF5DFF]' : 'text-unplayed-mint';
  const walkIn = canWalkIn();
  const { data: publicIds } = usePublicMembers(
    rows.filter((r) => !r.is_anonymous && r.user_id && r.user_id !== user?.id).map((r) => r.user_id as string),
    walkIn,
  );

  useEffect(() => {
    if (error) toast.error("Couldn't load the board", { description: 'Try REFRESH in a moment.' });
  }, [error]);

  const rank = (r: LeaderboardEntry, i: number) => (dust ? r.ranking : r.clean_ranking) ?? (pagination.page - 1) * pagination.pageSize + i + 1;
  const score = (r: LeaderboardEntry) => (dust ? r.dust_score : r.clean_score) ?? 0;

  const firstRank = rows.length ? rank(rows[0], 0) : 0;
  const pinned = userEntry && !onPage ? (userEntry.rank < firstRank ? 'above' : 'below') : null;
  const dots = (
    <tr>
      <td colSpan={cols} className="border-b-2 border-dotted border-[#2E352F] py-2 text-center tracking-[.3em] text-[#6A746A]">
        · · ·
      </td>
    </tr>
  );
  const ownRow = userEntry && (
    <tr className="bg-unplayed-mint text-[#0B0C0B]">
      <td className="px-1.5 py-2.5 font-pixel text-[11px] md:px-2.5 md:text-[13px]">{userEntry.rank}</td>
      <td className="truncate px-1.5 py-2.5 font-bold md:px-2.5">{playerName(userEntry)} (YOU)</td>
      <td className="px-1.5 py-2.5 text-right font-bold md:px-2.5">{userEntry.score.toLocaleString()}</td>
      <td className="px-1.5 py-2.5 text-right font-bold md:px-2.5">{moveCell(userEntry.move, userEntry.previous).text}</td>
    </tr>
  );

  const table = (
    <section className="min-w-0 border-[6px] border-[#2E352F] bg-[#070807] px-3 py-5 shadow-[0_0_0_3px_#000,8px_8px_0_#000] md:px-[30px] md:py-[26px]">
      <div className={`mb-1.5 text-center font-pixel text-sm [text-shadow:3px_3px_0_#000] md:text-lg ${dust ? 'text-[#EF5DFF]' : 'text-unplayed-mint'}`}>HIGH SCORES</div>
      <div className="mb-3.5 text-center text-xs text-[#A8B2A8] md:text-[13px]">
        ALL-TIME · UPDATED DAILY AT {when}
        {day && <> · SNAPSHOT {day}</>}
      </div>
      {isLoading ? (
        <div className="py-10">
          <SteamLoader message="Counting the dust…" />
        </div>
      ) : rows.length === 0 ? (
        <p className="m-0 py-8 text-center font-bold text-unplayed-amber">No one on this board yet. Be the first: pick ON THE BOARD or ANONYMOUS.</p>
      ) : (
        <table className="w-full table-fixed border-collapse text-sm md:text-base">
          <thead>
            <tr className="text-left font-pixel text-[8px] text-[#A8B2A8] md:text-[9px]">
              <th className="w-[52px] border-b-[3px] border-[#2E352F] px-1.5 py-2 font-normal md:w-[84px] md:px-2.5">RANK</th>
              <th className="border-b-[3px] border-[#2E352F] px-1.5 py-2 font-normal md:px-2.5">PLAYER</th>
              <th className="w-[84px] border-b-[3px] border-[#2E352F] px-1.5 py-2 text-right font-normal md:w-[120px] md:px-2.5">{dust ? 'DUST' : 'CLEAN'}</th>
              <th className="w-[64px] border-b-[3px] border-[#2E352F] px-1.5 py-2 text-right font-normal md:w-[170px] md:px-2.5">
                <span className="md:hidden">±</span>
                <span className="hidden md:inline">SINCE YESTERDAY</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pinned === 'above' && (
              <>
                {ownRow}
                {dots}
              </>
            )}
            {rows.map((r, i) => {
              const you = !!user && r.user_id === user.id;
              const name = playerName(r);
              const linked = !r.is_anonymous && !!r.user_id;
              const m = dust
                ? moveCell(r.rank_change ?? (r.previous_ranking != null && r.ranking != null ? r.previous_ranking - r.ranking : null), r.previous_ranking)
                : moveCell(r.previous_clean_ranking != null && r.clean_ranking != null ? r.previous_clean_ranking - r.clean_ranking : null, r.previous_clean_ranking ?? null);
              return (
                <tr key={r.id} className={you ? 'bg-unplayed-mint text-[#0B0C0B]' : ''}>
                  <td className={`border-b-2 border-dotted border-[#2E352F] px-1.5 py-2.5 font-pixel text-[11px] md:px-2.5 md:text-[13px] ${you ? '' : 'text-unplayed-amber'}`}>{rank(r, i)}</td>
                  <td className="truncate border-b-2 border-dotted border-[#2E352F] px-1.5 py-2.5 font-bold md:px-2.5">
                    {linked && !you ? (
                      <span className="flex min-w-0 items-baseline gap-2">
                        <button onClick={() => navigate(`/u/${r.user_id}`)} className="min-w-0 truncate text-left hover:text-unplayed-amber" aria-label={`View ${name}'s member file`}>
                          {name}
                        </button>
                        {walkIn && publicIds?.has(r.user_id as string) && (
                          <Link to={visitStorePath(r.user_id as string)} className="shrink-0 font-pixel text-[8px] text-unplayed-mint hover:text-unplayed-amber" aria-label={`Walk into ${name}'s store`}>
                            STORE ▸
                          </Link>
                        )}
                      </span>
                    ) : (
                      <>
                        {name}
                        {you && ' (YOU)'}
                      </>
                    )}
                  </td>
                  <td className={`border-b-2 border-dotted border-[#2E352F] px-1.5 py-2.5 text-right font-bold md:px-2.5 ${you ? '' : scoreColor}`}>{score(r).toLocaleString()}</td>
                  <td className={`border-b-2 border-dotted border-[#2E352F] px-1.5 py-2.5 text-right font-bold md:px-2.5 ${you ? '' : MOVE_COLOR[m.tone]}`}>{m.text}</td>
                </tr>
              );
            })}
            {pinned === 'below' && (
              <>
                {dots}
                {ownRow}
              </>
            )}
          </tbody>
        </table>
      )}
      {rows.length > 0 && (
        <div className="mt-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <span className="mr-1 text-[#A8B2A8]">SHOW</span>
            {PAGE_SIZES.map((n) => (
              <button
                key={n}
                onClick={() => pagination.setPageSize(n)}
                aria-pressed={pagination.pageSize === n}
                className={`min-h-[34px] min-w-[38px] border-[3px] px-2 ${pagination.pageSize === n ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] text-[#C9D1C9]'}`}
              >
                {n}
              </button>
            ))}
            <span className="ml-2 hidden text-[#A8B2A8] md:inline">
              OF {pagination.totalItems.toLocaleString()} PLAYERS
            </span>
          </div>
          {pagination.totalPages > 1 && (
            <nav aria-label="Pages" className="flex flex-nowrap items-center gap-1 font-bold md:gap-1.5">
              <button disabled={pagination.page <= 1} onClick={() => pagination.goToPage(pagination.page - 1)} className="min-h-[36px] border-[3px] border-[#2E352F] px-2 text-xs text-[#C9D1C9] disabled:opacity-40" aria-label="Previous page">
                ◀
              </button>
              {pageWindow(pagination.page, pagination.totalPages, 3).map((p, k) =>
                p === null ? (
                  <span key={`gap-${k}`} aria-hidden="true" className="px-1 text-[#7A837A]">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    onClick={() => pagination.goToPage(p)}
                    aria-current={p === pagination.page ? 'page' : undefined}
                    className={`min-h-[36px] min-w-[32px] border-[3px] px-1.5 text-xs md:min-w-[36px] md:px-2 ${p === pagination.page ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] text-[#C9D1C9]'}`}
                  >
                    {p}
                  </button>
                ),
              )}
              <button disabled={pagination.page >= pagination.totalPages} onClick={() => pagination.goToPage(pagination.page + 1)} className="min-h-[36px] border-[3px] border-[#2E352F] px-2 text-xs text-[#C9D1C9] disabled:opacity-40" aria-label="Next page">
                ▶
              </button>
            </nav>
          )}
        </div>
      )}
    </section>
  );

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      {table}
      <div className="flex flex-col gap-8">
        <VisibilityPanel />
        <TabPanel tab="HOW IT WORKS" color="bg-unplayed-amber" className="text-[13px]">
          {dust ? (
            <p className="m-0">
              <b>Dust:</b> the sum of every counted game's dust (age, quality, price, genre, playtime). Extras, software and ignored games don't count.
            </p>
          ) : (
            <p className="m-0">
              <b>Clean Score:</b> 0 to 100 from four parts: OPENED (sealed games you've since played), RECENT PLAY, PROPER SESSIONS (an hour or more) and VARIETY. The Dust Report breaks yours down.{' '}
              <Link to="/dust#clean" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
                SEE YOURS ▸
              </Link>
            </p>
          )}
          <p className="m-0">
            <b>All-time:</b> ranked from a daily snapshot, so it moves once a day, not live. Tied scores share a rank.
          </p>
          <p className="m-0">
            <b>Schedule:</b> a new snapshot every day at {when} (midnight UTC); your own numbers refresh every 10 minutes in between.
          </p>
          <button onClick={() => refetch()} className="classic-btn mt-1 self-start bg-unplayed-amber px-4 text-sm">
            ↻ REFRESH
          </button>
        </TabPanel>
      </div>
    </div>
  );
}

/** PUBLIC / ANON / PRIVATE, saved as soon as you pick one. Signed out, it's a JOIN line instead. */
function VisibilityPanel() {
  const { user } = useAuth();
  const { profile, updateProfileAsync, isUpdating } = useProfile();
  const current = (profile?.leaderboard_visibility ?? 'off') as Visibility;

  const set = async (v: Visibility) => {
    if (v === current) return;
    try {
      await updateProfileAsync({ leaderboard_visibility: v, leaderboard_prompt_shown: true, ...(v === 'off' ? { leaderboard_opted_out_explicitly: true } : {}) });
      toast('Saved', { description: v === 'off' ? "You're off the board now." : v === 'anonymous' && current === 'public' ? 'Your name comes off the board now.' : 'You show up from the next daily snapshot.' });
    } catch {
      toast.error("Couldn't save that", { description: 'Try again in a moment.' });
    }
  };

  return (
    <TabPanel id="visibility" tab="HOW YOU SHOW UP" color="bg-unplayed-mint" className="text-[13px]">
      {!user ? (
        <p className="m-0">
          Members pick how they show up: by Steam name, anonymous, or not at all.{' '}
          <Link to="/auth" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
            JOIN ▸
          </Link>
        </p>
      ) : (
        <div role="radiogroup" aria-label="How you show up" className="flex flex-col gap-2.5">
          {VISIBILITY.map((o) => (
            <button
              key={o.id}
              role="radio"
              aria-checked={current === o.id}
              disabled={isUpdating || !profile}
              onClick={() => set(o.id)}
              className="flex items-start gap-2.5 text-left disabled:cursor-wait"
            >
              <span className={`inline-flex min-h-[34px] w-[86px] flex-none items-center justify-center border-[3px] text-xs font-bold ${current === o.id ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] text-[#C9D1C9]'}`}>
                {o.label}
              </span>
              <span className="pt-1.5">{o.line}</span>
            </button>
          ))}
        </div>
      )}
    </TabPanel>
  );
}

/** First visit: the old welcome modal's three choices, as a strip at the top. */
function WelcomeStrip() {
  const { updateProfileAsync, isUpdating } = useProfile();
  const [later, setLater] = useState(() => {
    try {
      return sessionStorage.getItem(SKIP_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (later) return null;

  const join = async (v: Visibility) => {
    try {
      await updateProfileAsync({ leaderboard_visibility: v, leaderboard_prompt_shown: true, ...(v === 'off' ? { leaderboard_opted_out_explicitly: true } : {}) });
      toast(v === 'off' ? 'Off the board. Change it any time.' : 'Welcome to the Dust Dynasty', { description: v === 'off' ? undefined : 'You show up from the next daily snapshot.' });
    } catch {
      toast.error("Couldn't save that", { description: 'Try again in a moment.' });
    }
  };
  const skip = () => {
    try {
      sessionStorage.setItem(SKIP_KEY, '1');
    } catch {
      /* private mode */
    }
    setLater(true);
  };

  return (
    <TabPanel tab="FIRST VISIT" color="bg-[#EF5DFF]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-6">
        <div className="min-w-0 flex-1">
          <div className="font-vt text-[34px] leading-[0.9] text-white [text-shadow:3px_3px_0_#000] md:text-[44px]">WELCOME TO THE DUST DYNASTY</div>
          <p className="m-0 mt-1.5 text-[13px]">Pick how you take part. You can change it any time.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={isUpdating} onClick={() => join('public')} className="classic-btn min-h-[44px] bg-unplayed-mint px-4 text-sm">
            ON THE BOARD
          </button>
          <button disabled={isUpdating} onClick={() => join('anonymous')} className="classic-btn min-h-[44px] bg-unplayed-amber px-4 text-sm">
            ANONYMOUS
          </button>
          <button disabled={isUpdating} onClick={() => join('off')} className="classic-btn min-h-[44px] bg-[#2E352F] px-4 text-sm !text-[#E8EDE8]">
            OFF THE BOARD
          </button>
          <button onClick={skip} className="text-[13px] font-bold text-unplayed-mint hover:text-unplayed-amber">
            MAYBE LATER
          </button>
        </div>
      </div>
    </TabPanel>
  );
}
