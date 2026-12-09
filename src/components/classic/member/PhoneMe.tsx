import { useMemo, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useCardSnapshot, useMyMembership } from '@/hooks/use-card-snapshot';
import { useCardImage } from '@/hooks/use-card-image';
import { memberShareUrl } from '@/lib/member-link';
import { StoreVisitorsPanel } from './StoreVisitorsPanel';
import { isVisitEnabled } from '@/hooks/use-visitor-store';
import { useProfile } from '@/hooks/use-profile';
import { useUserMetrics } from '@/hooks/use-user-metrics';
import { useCleanScoreBreakdowns } from '@/hooks/use-clean-score-breakdowns';
import { useMetricsRefresh } from '@/hooks/useMetricsRefresh';
import { useLeaderboardData } from '@/hooks/use-leaderboard-data';
import { usePickHistory } from '@/hooks/use-pick-history';
import { queryKeys } from '@/hooks/use-query-keys';
import { getImportState, startImport, subscribeImport } from '@/lib/library-import';
import { CLEAN_FACTORS } from '@/lib/dust-report';
import { gamesToNextGrade } from '@/lib/today-picker';
import { receipt, usd } from '@/lib/damage';
import { shelfHours, shelfItems } from '@/lib/library-shelf';
import { listenRate, pickLines, PICK_GRACE_DAYS, type PickVerdict } from '@/lib/pick-history';
import { snapshotTime } from '@/lib/leaderboard-view';
import { dustGrade } from '@/store/lib/dustGrade';
import { cleanTier } from '@/store/lib/arcade';
import { useStoreSales } from '@/store/data/useStoreSales';
import AccountDeletionModal from '@/components/AccountDeletionModal';
import SteamLoader from '@/components/SteamLoader';
import { Label, TabPanel } from '../parts';
import { Art } from '../today/TodayPanels';
import { MemberCard } from './ClassicMember';
import TempCard from './TempCard';
import { useStoreVisit } from '@/hooks/use-store-visit';

/**
 * Me on a phone (board PhoneMe), the ME tab: your card, clean streak, shelf health, the damage, pick
 * history (saved to the account), your Dust Dynasty rank and the settings. Dust Report, The Damage and
 * the Leaderboard are reached from here on phones (the bottom tabs replaced the menu). Customizing the
 * card and the public page stays on the Member file (/u/<id>).
 */

const LB_LABEL: Record<string, string> = { public: 'ON THE BOARD', anonymous: 'ANONYMOUS', off: 'OFF THE BOARD' };
const shortDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase() : 'NEVER');

function Verdict({ v }: { v: PickVerdict }) {
  if (v.kind === 'played') return <span className="whitespace-nowrap text-unplayed-mint">PLAYED {shelfHours(v.minutes)}</span>;
  if (v.kind === 'sealed') return <span className="whitespace-nowrap text-unplayed-amber">STILL SEALED</span>;
  return <span className="whitespace-nowrap text-[#FF3C38]">IGNORED</span>;
}

function SettingRow({ to, onClick, label, value, danger }: { to?: string; onClick?: () => void; label: string; value?: React.ReactNode; danger?: boolean }) {
  const cls = `flex min-h-[52px] w-full items-center justify-between gap-3 border-b-2 border-dotted border-[#2E352F] bg-transparent px-1 text-left text-sm font-bold ${danger ? 'text-[#FF3C38]' : 'text-[#E8EDE8]'}`;
  const right = <span className="flex-none text-xs text-unplayed-mint">{value ?? '▸'}</span>;
  return to ? (
    <Link to={to} className={cls}>
      <span>{label}</span>
      {right}
    </Link>
  ) : (
    <button onClick={onClick} className={cls}>
      <span>{label}</span>
      {right}
    </button>
  );
}

export default function PhoneMe() {
  const { user, signOut } = useAuth();
  const queryClient = useQueryClient();
  const { profile, isLoading, inv, rowsLoading, membership } = useMyMembership();
  const { updateProfileAsync, isUpdating } = useProfile();
  const { nudge: firstVisit } = useStoreVisit();
  useCardSnapshot(firstVisit ? null : membership, profile?.profile_theme, profile?.public_card, profile?.store_show_playtime !== false);
  useCardImage(user?.id, profile?.public_card, profile ? profile.profile_visibility !== 'private' : null);
  const { data: metrics } = useUserMetrics();
  const { data: clean } = useCleanScoreBreakdowns();
  const { refreshUserMetrics, isRefreshing } = useMetricsRefresh();
  const { userEntry } = useLeaderboardData('dust', 10);
  const { data: picks, isLoading: picksLoading } = usePickHistory();
  const sales = useStoreSales(inv, false);
  const imp = useSyncExternalStore(subscribeImport, getImportState);
  const [deleting, setDeleting] = useState(false);
  const [homeHelp, setHomeHelp] = useState(false);

  const grade = useMemo(() => dustGrade(inv), [inv]);
  const next = useMemo(() => gamesToNextGrade(inv), [inv]);
  const r = useMemo(() => receipt(inv.counted, sales.available ? sales.byAppId : null), [inv, sales.available, sales.byAppId]);
  const under30 = useMemo(() => inv.counted.filter((i) => i.playtimeMinutes > 0 && i.playtimeMinutes < 30).length, [inv]);
  const lines = useMemo(() => pickLines(picks ?? [], shelfItems(inv)), [picks, inv]);
  const rate = listenRate(lines);

  if (!user) return null;
  if (isLoading || !profile) {
    return (
      <div className="classic-page flex-grow py-24">
        <SteamLoader message="Pulling your file…" />
      </div>
    );
  }

  const isPublic = profile.profile_visibility !== 'private';
  const url = memberShareUrl(user.id);
  const since = profile.created_at ? new Date(profile.created_at).getFullYear() : null;
  const syncing = imp.userId === user.id && imp.phase === 'running';
  const cleanScore = Math.round(metrics?.cleanScore ?? clean?.totalCleanScore ?? 0);

  const togglePublic = async () => {
    try {
      await updateProfileAsync({ profile_visibility: isPublic ? 'private' : 'public' });
      toast.success(isPublic ? 'Your page is private now' : 'Your page is public now');
    } catch {
      toast.error("Couldn't change it", { description: 'Please try again.' });
    }
  };
  const recalc = async () => {
    try {
      await refreshUserMetrics();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.userMetrics(user.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.cleanScoreBreakdowns(user.id) }),
        queryClient.invalidateQueries({ queryKey: ['libraryGames', user.id] }),
      ]);
    } catch {
      /* useMetricsRefresh shows its own toast */
    }
  };
  const link = 'mt-1 self-start text-[13px] font-bold text-unplayed-mint hover:text-unplayed-amber';

  return (
    <div className="classic-page flex-grow">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b-[3px] border-[#2E352F] bg-[#070807] px-4 py-3.5">
        <h1 className="m-0 font-pixel text-xs font-normal text-unplayed-amber">MEMBER</h1>
        {since && <span className="font-pixel text-[8px] text-[#A8B2A8]">SINCE {since}</span>}
      </header>

      <main id="main-content" className="flex flex-col gap-9 px-4 pb-10 pt-5">
        <section aria-label="Membership card" className="flex flex-col gap-3">
          {membership && firstVisit ? (
            <TempCard name={membership.name} number={membership.number} />
          ) : membership ? (
            <MemberCard membership={membership} url={isPublic ? url : null} />
          ) : (
            <div className="grid aspect-[640/404] place-items-center rounded-[19px] border-[3px] border-dashed border-[#2E352F] p-6 text-center text-[13px] text-[#A8B2A8]">
              {rowsLoading ? 'Printing your card…' : 'Your card prints once your Steam library is in.'}
            </div>
          )}
          {!firstVisit && <p className="m-0 text-xs text-[#A8B2A8]">Tap it to flip. The same card SAM prints in the store, in your card theme{isPublic ? '; visitors to your page see it too' : ''}.</p>}
        </section>

        <TabPanel tab="CLEAN STREAK" color="bg-unplayed-mint">
          <div className="flex items-baseline gap-3">
            <span className="font-vt text-[52px] leading-[0.85] text-white [text-shadow:3px_3px_0_#000]">{clean?.cleanStreakDays ?? 0}</span>
            <span className="text-[13px] text-[#C9D1C9]">
              {(clean?.cleanStreakDays ?? 0) === 1 ? 'day' : 'days'} in a row you've played something, going by each game's last-played date. Clean Score <b className="text-unplayed-mint">{cleanScore}</b> ({cleanTier(cleanScore).toUpperCase()}).
            </span>
          </div>
          {clean && (
            <div className="grid grid-cols-4 gap-1.5">
              {CLEAN_FACTORS.map(([key, label, max]) => (
                <div key={key} className="border-2 border-[#2E352F] bg-[#0B0C0B] px-1.5 py-1.5">
                  <Label>{label === 'PROPER SESSIONS' ? 'SESSIONS' : label === 'RECENT PLAY' ? 'RECENT' : label}</Label>
                  <div className="text-sm font-bold text-unplayed-mint">
                    {Math.round(clean[key] ?? 0)}
                    <span className="text-[10px] text-[#7A837A]">/{max}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabPanel>

        <TabPanel tab="SHELF HEALTH" color="bg-unplayed-amber">
          <div className="flex items-center gap-4">
            <div role="img" aria-label={`Dust grade ${grade.grade}`} className="flex h-[84px] w-[84px] flex-none flex-col items-center justify-center border-[3px] border-black bg-[linear-gradient(135deg,#D7DCE2,#9AA3AD)] shadow-[3px_3px_0_#000]">
              <span className="font-pixel text-[6px] text-[#2E352F]">SHELF HEALTH</span>
              <span className="font-vt text-[56px] leading-[0.8] text-[#0B0C0B]">{grade.grade}</span>
            </div>
            <dl className="m-0 grid flex-1 grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[13px]">
              <dt className="text-[#A8B2A8]">AVG DUST</dt>
              <dd className="m-0 text-right font-bold text-unplayed-amber">{Math.round(grade.average)}</dd>
              <dt className="text-[#A8B2A8]">UNPLAYED</dt>
              <dd className="m-0 text-right font-bold">{grade.sealed.toLocaleString()}</dd>
              <dt className="text-[#A8B2A8]">UNDER 30 MIN</dt>
              <dd className="m-0 text-right font-bold">{under30.toLocaleString()}</dd>
              <dt className="text-[#A8B2A8]">NEXT GRADE</dt>
              <dd className="m-0 text-right font-bold text-unplayed-mint">{next ? `${next.grade}: PLAY ${next.n}` : grade.grade === 'A' ? 'TOP' : '—'}</dd>
            </dl>
          </div>
          <Link to="/dust" className={link}>
            DUST REPORT ▸
          </Link>
        </TabPanel>

        <TabPanel tab="THE DAMAGE" color="bg-[#FF3C38]">
          <div className="grid grid-cols-2 gap-2">
            {[
              [usd(r.sealedCents, true), 'SEALED, AT TODAY’S PRICES'],
              r.onSale ? [usd(r.onSale.offCents, true), `OFF, ON SALE TODAY (${r.onSale.count} SEALED)`] : null,
              [r.unpriced.toLocaleString(), 'NO PRICE TAG (FREE OR DELISTED)'],
              r.perHourCents != null ? [usd(r.perHourCents), 'PER HOUR ACTUALLY PLAYED'] : null,
            ]
              .filter((x): x is [string, string] => !!x)
              .map(([v, l]) => (
                <div key={l} className="border-2 border-[#2E352F] bg-[#0B0C0B] px-2.5 py-2">
                  <div className="font-vt text-[30px] leading-none text-white">{v}</div>
                  <Label>{l}</Label>
                </div>
              ))}
          </div>
          <Link to="/spend" className={link}>
            THE FULL RECEIPT ▸
          </Link>
        </TabPanel>

        <TabPanel tab="PICK HISTORY" color="bg-[#EF5DFF]">
          <p className="m-0 text-[13px] text-[#C9D1C9]">
            What the picker gave you, and whether you listened.
            {rate.judged > 0 && (
              <>
                {' '}
                <b className="text-unplayed-mint">
                  {rate.listened} of {rate.judged}
                </b>{' '}
                so far.
              </>
            )}
          </p>
          {picksLoading ? (
            <p className="m-0 text-xs text-[#A8B2A8]">Loading…</p>
          ) : !lines.length ? (
            <p className="m-0 text-[13px] text-[#A8B2A8]">
              No picks saved yet.{' '}
              <Link to="/" className="font-bold text-unplayed-mint">
                SHUFFLE ONE ON TODAY ▸
              </Link>
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {lines.slice(0, 12).map((l) => (
                <li key={l.key} className="flex min-h-[48px] items-center gap-2.5 border-b-2 border-dotted border-[#2E352F] py-1.5 text-xs font-bold">
                  <span aria-hidden="true" className="block h-[42px] w-[28px] flex-none overflow-hidden border-2 border-black bg-[#1C211D]">
                    <Art item={l.item} className="h-full w-full object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[#E8EDE8]">{l.item.title.toUpperCase()}</span>
                    <span className="font-normal text-[#A8B2A8]">{shortDate(l.pickedAt)}</span>
                  </span>
                  <Verdict v={l.verdict} />
                </li>
              ))}
            </ul>
          )}
          <p className="m-0 text-[11px] text-[#7A837A]">
            Saved to your account (last 50 picks), so it follows you to every device. PLAYED = time since the pick · STILL SEALED = not yet, picked in the last {PICK_GRACE_DAYS} days · IGNORED = {PICK_GRACE_DAYS}+ days and still not played.
          </p>
        </TabPanel>

        <TabPanel tab="DUST DYNASTY" color="bg-unplayed-amber">
          {userEntry ? (
            <div className="flex items-baseline gap-3">
              <span className="font-vt text-[52px] leading-[0.85] text-white [text-shadow:3px_3px_0_#000]">#{userEntry.rank.toLocaleString()}</span>
              <span className="text-[13px] font-bold">
                {userEntry.move == null ? (
                  <span className="text-[#A8B2A8]">NEW ON THE BOARD</span>
                ) : userEntry.move > 0 ? (
                  <span className="text-unplayed-mint">▲ {userEntry.move} SINCE YESTERDAY</span>
                ) : userEntry.move < 0 ? (
                  <span className="text-[#FF3C38]">▼ {-userEntry.move} SINCE YESTERDAY</span>
                ) : (
                  <span className="text-[#A8B2A8]">— SAME AS YESTERDAY</span>
                )}
              </span>
            </div>
          ) : (
            <p className="m-0 text-[13px] text-[#A8B2A8]">You're not on the board{profile.leaderboard_visibility === 'off' || !profile.leaderboard_visibility ? ' (yours is set to OFF THE BOARD)' : ` yet: it updates daily at ${snapshotTime()}`}.</p>
          )}
          <Link to="/leaderboard" className={link}>
            FULL LEADERBOARD ▸
          </Link>
        </TabPanel>

        <section aria-label="Settings" className="flex flex-col">
          <button
            onClick={togglePublic}
            disabled={isUpdating}
            role="switch"
            aria-checked={isPublic}
            className="flex min-h-[60px] w-full items-center justify-between gap-3 border-b-2 border-dotted border-[#2E352F] bg-transparent px-1 text-left"
          >
            <span className="flex flex-col">
              <span className="text-sm font-bold text-[#E8EDE8]">Public page</span>
              <span className="text-xs text-[#A8B2A8]">Puts your link on the back of the card</span>
            </span>
            <span aria-hidden="true" className={`relative h-7 w-12 flex-none border-2 border-black ${isPublic ? 'bg-unplayed-mint' : 'bg-[#2E352F]'}`}>
              <span className={`absolute top-0.5 h-[20px] w-[20px] border-2 border-black bg-[#E8EDE8] transition-[left] ${isPublic ? 'left-[22px]' : 'left-0.5'}`} />
            </span>
          </button>
          {isVisitEnabled() && <StoreVisitorsPanel compact />}
          <SettingRow to={`/u/${user.id}`} label="Card theme, tagline & stats" value="CUSTOMIZE ▸" />
          {isPublic && <SettingRow to={`/u/${user.id}?as=visitor`} label="View as visitor" />}
          {profile.steam_id ? (
            <SettingRow onClick={() => !syncing && void startImport({ userId: user.id, steamId: profile.steam_id! })} label="Sync with Steam" value={syncing ? 'SYNCING…' : `${shortDate(profile.last_sync)} ↻`} />
          ) : (
            <SettingRow to={`/u/${user.id}`} label="Link Steam" />
          )}
          <SettingRow onClick={() => !isRefreshing && void recalc()} label="Recalculate dust" value={isRefreshing ? 'WORKING…' : `${shortDate(metrics?.lastCalculated)} ↻`} />
          <SettingRow to="/leaderboard#visibility" label="Leaderboard name" value={`${LB_LABEL[profile.leaderboard_visibility ?? 'off'] ?? 'OFF THE BOARD'} ▸`} />
          <SettingRow onClick={() => setHomeHelp((h) => !h)} label="Add to home screen" value={homeHelp ? '▴' : '▸'} />
          {homeHelp && (
            <p className="m-0 border-b-2 border-dotted border-[#2E352F] px-1 py-2.5 text-xs text-[#C9D1C9]">
              iPhone: Safari&apos;s Share button, then <b>Add to Home Screen</b>. Android: Chrome&apos;s ⋮ menu, then <b>Add to Home screen</b>. It opens like an app, tabs and all.
            </p>
          )}
          <SettingRow onClick={() => void signOut()} label="Sign out" value="" />
          <SettingRow onClick={() => setDeleting(true)} label="Delete account" value="" danger />
          {deleting && <AccountDeletionModal open={deleting} onOpenChange={setDeleting} />}
        </section>
      </main>
    </div>
  );
}
