import { useMemo } from 'react';
import { useUserGames } from '@/hooks/use-user-games';
import { useProfile } from '@/hooks/use-profile';
import { buildInventory } from '@/store/data/inventory';
import SteamLoader from '@/components/SteamLoader';
import TonightsPick from './TonightsPick';
import PlainSteps from './PlainSteps';
import { Overdue, SamLine, StaffPicks } from './TodayPanels';
import UnplayedTvPanel from './UnplayedTvPanel';
import { FirstVisitPanel, FirstVisitPhoneLine } from './FirstVisit';
import { useStoreVisit } from '@/hooks/use-store-visit';

/**
 * Classic v2's Today (signed in): Tonight's pick on its own, a line from SAM, then your shelves (Overdue,
 * Staff Picks). The store is the header's button; the Member card lives on the MEMBER tab and the grade on
 * the Dust Report. Before there's a library: the plain steps. Boards: V2TodayStandalone, PhoneToday.
 */
export default function ClassicToday({ userId }: { userId: string }) {
  const { profile, isLoading: profileLoading } = useProfile();
  const { data: rows, isLoading } = useUserGames();
  const inv = useMemo(() => buildInventory(rows ?? []), [rows]);
  const { nudge: firstVisit } = useStoreVisit();
  let body: JSX.Element;
  if ((isLoading && !rows) || (profileLoading && !profile)) {
    body = (
      <div className="flex justify-center py-24">
        <SteamLoader message="Opening up…" size="md" variant="secondary" />
      </div>
    );
  } else if (!profile?.steam_id || inv.owned === 0) {
    body = <PlainSteps userId={userId} steamId={profile?.steam_id ?? null} name={profile?.steam_name || profile?.profile_username || null} />;
  } else {
    body = (
      <>
        {firstVisit && <FirstVisitPhoneLine userId={userId} />}
        <TonightsPick inv={inv} userId={userId} />
        <SamLine inv={inv} />
        {firstVisit && <FirstVisitPanel inv={inv} userId={userId} />}
        <div className="grid grid-cols-1 gap-x-8 gap-y-9 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-y-10">
          <Overdue inv={inv} />
          <StaffPicks inv={inv} />
        </div>
        <UnplayedTvPanel />
      </>
    );
  }

  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-9 px-4 pb-16 pt-8 md:gap-12 md:px-8 md:pb-[72px] md:pt-12">
        {body}
      </main>
    </div>
  );
}
