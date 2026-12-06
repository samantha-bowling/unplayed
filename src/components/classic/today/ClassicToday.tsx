import { useMemo } from 'react';
import { useUserGames } from '@/hooks/use-user-games';
import { useProfile } from '@/hooks/use-profile';
import { buildInventory } from '@/store/data/inventory';
import { buildMembership } from '@/store/lib/membership';
import { isDesktop, isStoreEnabled } from '@/store';
import SteamLoader from '@/components/SteamLoader';
import TonightsPick from './TonightsPick';
import PlainSteps from './PlainSteps';
import { MemberPanel, Overdue, SamLine, ShelfHealth, StaffPicks, StorePanel, StoreTeaser } from './TodayPanels';

/**
 * Classic v2's Today (signed in): Tonight's pick (+ the store panel on desktop), a line from SAM, then
 * Overdue, Staff Picks and Member (phones: shelf health). Before there's a library: the plain steps.
 * Boards: DesktopClassic, PhoneToday.
 */
export default function ClassicToday({ userId }: { userId: string }) {
  const { profile, isLoading: profileLoading } = useProfile();
  const { data: rows, isLoading } = useUserGames();
  const inv = useMemo(() => buildInventory(rows ?? []), [rows]);
  const membership = useMemo(
    () =>
      inv.total
        ? buildMembership(inv, {
            id: userId,
            name: profile?.steam_name || profile?.profile_username,
            photoUrl: profile?.steam_avatar,
            tagline: profile?.profile_tagline,
            createdAt: profile?.created_at,
            publicProfile: profile?.profile_visibility === 'public',
          })
        : null,
    [inv, userId, profile],
  );
  const storeOn = isStoreEnabled();
  const desktop = isDesktop();

  let body: JSX.Element;
  if ((isLoading && !rows) || (profileLoading && !profile)) {
    body = (
      <div className="flex justify-center py-24">
        <SteamLoader message="Unlocking the shop..." size="md" variant="secondary" />
      </div>
    );
  } else if (!profile?.steam_id || inv.owned === 0) {
    body = <PlainSteps userId={userId} steamId={profile?.steam_id ?? null} name={profile?.steam_name || profile?.profile_username || null} />;
  } else {
    body = (
      <>
        <div className="flex flex-wrap gap-x-8 gap-y-10">
          <TonightsPick inv={inv} userId={userId} />
          {storeOn && desktop && <StorePanel />}
        </div>
        <SamLine inv={inv} />
        <div className="grid grid-cols-1 gap-x-8 gap-y-9 md:grid-cols-[repeat(auto-fit,minmax(330px,1fr))] md:gap-y-10">
          <Overdue inv={inv} />
          <StaffPicks inv={inv} />
          <MemberPanel inv={inv} membership={membership} userId={userId} />
          <ShelfHealth inv={inv} membership={membership} />
          {storeOn && !desktop && <StoreTeaser />}
        </div>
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
