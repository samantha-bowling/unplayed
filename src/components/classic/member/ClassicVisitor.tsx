import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useProfileStats, type ProfileStats } from '@/hooks/use-profile-stats';
import { PROFILE_BADGES, type ProfileBadgeType } from '@/lib/profile-badges';
import { cardTheme, themeBand } from '@/lib/card-themes';
import { membershipFrom, readSnapshot } from '@/lib/card-snapshot';
import { shareLinks } from '@/lib/member-file';
import { memberShareUrl, storeShareUrl } from '@/lib/member-link';
import { canWalkIn, storeNeedsComputer } from '@/hooks/use-visitor-store';
import { visitStorePath } from '@/lib/visit-store';
import type { UserProfile } from '@/hooks/use-profile';
import { ProfileBackgroundAnimations } from '@/components/profile/ProfileBackgroundAnimations';
import type { AnimationPackId } from '@/lib/profile-animation-packs';
import SteamLoader from '@/components/SteamLoader';
import { MemberCard } from './ClassicMember';
import TempCard from './TempCard';
import GiftListPanel from './GiftListPanel';
import { memberNumber } from '@/lib/store-visit';
import { TabPanel } from '../parts';

/**
 * Someone else's member file (board V2MemberVisitor, direction A with the real card; Sam 2026-12-07).
 * The card comes from the member's saved snapshot (`public_card`), in their card theme; the header
 * band takes the theme's colors. Stats come from the visitor-safe RPCs (useProfileStats, not owner).
 */

// Badges that expose money or counts stay off visitor pages, as before (the card is the owner's choice).
const RESTRICTED: ProfileBadgeType[] = ['library_value', 'total_games', 'played_games'];

function badgeData(type: ProfileBadgeType, stats: ProfileStats | null | undefined) {
  const config = PROFILE_BADGES[type];
  if (type === 'top_genre') return config.format(stats?.genreStats);
  if (type === 'top_played_game') return config.format(stats?.topPlayedGame);
  if (type === 'dustiest_game') return config.format(stats?.dustiestGame);
  if (type === 'leaderboard_rank') return config.format(stats?.leaderboardRank);
  return config.format(stats?.metrics);
}

/** A stat the member keeps from visitors: hours played with their playtime switch off. */
function keptPrivate(type: ProfileBadgeType, stats: ProfileStats | null | undefined) {
  return type === 'total_playtime' && stats?.metrics?.total_playtime_hours === null;
}

const TILE_TABS = ['bg-unplayed-amber', 'bg-[#EF5DFF]', 'bg-unplayed-mint'];

export default function ClassicVisitor({ userId, profile }: { userId: string; profile: UserProfile }) {
  const { user } = useAuth();
  const { data: stats, isLoading } = useProfileStats(userId, false);
  const theme = cardTheme(profile.profile_theme);
  const url = `${window.location.origin}/u/${userId}`;
  const name = (profile.steam_name || profile.profile_username || 'Member').toUpperCase();
  const snapshot = useMemo(() => readSnapshot(profile.public_card), [profile.public_card]);
  // the card in the member's current theme, with the link visitors can copy
  const membership = useMemo(() => (snapshot ? { ...membershipFrom(snapshot, url), theme: profile.profile_theme ?? snapshot.theme } : null), [snapshot, url, profile.profile_theme]);
  const featured = ((profile.profile_main_stat || 'dust_score') as ProfileBadgeType);
  const extras = [profile.profile_badge_1, profile.profile_badge_2, profile.profile_badge_3].filter((b): b is ProfileBadgeType => !!b && !RESTRICTED.includes(b as ProfileBadgeType) && b !== featured && !keptPrivate(b as ProfileBadgeType, stats));
  const featuredData = RESTRICTED.includes(featured) || keptPrivate(featured, stats) ? badgeData('dust_score', stats) : badgeData(featured, stats);
  const glow = profile.show_mint_glow ?? true;
  const dust = stats?.metrics ? stats.metrics.total_dust_score : 0;
  const rank = stats?.leaderboardRank ?? null;
  const shareUrl = memberShareUrl(userId);
  const links = shareLinks(name, dust, shareUrl);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy", { description: shareUrl });
    }
  };
  const chip = 'inline-flex min-h-[34px] items-center whitespace-nowrap border-[3px] border-[#2E352F] px-2.5 text-xs font-bold text-[#C9D1C9] hover:text-unplayed-amber';

  return (
    <div className="classic-page relative flex-grow">
      <ProfileBackgroundAnimations packId={(profile.background_animation_pack || 'gaming') as AnimationPackId} enabled={!!profile.background_animation_pack && profile.background_animation_pack !== 'none'} />
      <PageMeta title={name} description={`${name}'s member file on Unplayed: their Steam library, the dust on it, and their membership card.`} path={`/u/${userId}`} noindex />
      <main id="main-content" className="relative mx-auto flex max-w-[1240px] flex-col gap-8 px-4 pb-16 pt-8 md:gap-9 md:px-8 md:pt-11">
        <header className="flex flex-col gap-4 border-[3px] border-black px-5 py-5 shadow-[6px_6px_0_#000] md:flex-row md:items-center md:gap-6 md:px-7" style={{ background: themeBand(theme) }}>
          <div className="min-w-0 flex-1">
            <div className="font-pixel text-[9px] text-[#C9D1C9]">MEMBER FILE · PUBLIC</div>
            <h1 className="m-0 truncate font-vt text-[52px] font-normal leading-[0.9] text-white [text-shadow:4px_4px_0_#000] md:text-[72px]">{name}</h1>
            {profile.profile_tagline && <p className="m-0 mt-1 text-[15px] font-bold text-white [text-shadow:2px_2px_0_#000] md:text-[17px]">"{profile.profile_tagline}"</p>}
          </div>
          {rank !== null && (
            <div className="self-start border-[3px] border-black bg-[#0B0C0B] px-4 py-3 text-right shadow-[4px_4px_0_#000] md:self-auto">
              <div className="font-pixel text-[9px] text-[#A8B2A8]">DUST DYNASTY</div>
              <div className="font-vt text-[56px] leading-[0.9] text-unplayed-amber [text-shadow:3px_3px_0_#000]">#{rank}</div>
              <Link to="/leaderboard" className="text-[13px] font-bold text-unplayed-mint hover:text-unplayed-amber">
                SEE THE BOARD ▸
              </Link>
            </div>
          )}
        </header>

        {storeNeedsComputer() && <TheirStorePanel name={profile.steam_name || profile.profile_username || 'This member'} url={storeShareUrl(userId)} />}

        {isLoading ? (
          <div className="py-10">
            <SteamLoader message="Pulling the file…" />
          </div>
        ) : (
          <>
            <div className="grid items-start gap-8 lg:grid-cols-[566px_minmax(0,1fr)]">
              <div className="flex min-w-0 flex-col gap-3.5">
                {membership ? (
                  <MemberCard membership={membership} url={null} steamId={profile.steam_id} visitor />
                ) : (
                  // no card saved yet (it's saved once they've been to the store): the temporary one (V2FirstVisit)
                  <TempCard name={profile.steam_name || profile.profile_username || 'Member'} number={memberNumber(userId)} visitor />
                )}
              </div>
              <div className="grid gap-7 sm:grid-cols-2">
                <TabPanel tab="FEATURED" color="bg-unplayed-mint" className="sm:col-span-2">
                  <div className={`break-words font-vt text-[64px] leading-[0.9] md:text-[88px] ${glow ? 'text-unplayed-mint [text-shadow:0_0_14px_rgba(163,247,191,.85),4px_4px_0_#000]' : 'text-white [text-shadow:4px_4px_0_#000]'}`}>{featuredData.value}</div>
                  <div className="font-pixel text-[9px] uppercase text-[#A8B2A8]">{featuredData.subtitle ?? featuredData.label}</div>
                </TabPanel>
                {extras.map((b, i) => {
                  const d = badgeData(b, stats);
                  return (
                    <TabPanel key={b} tab={d.label.toUpperCase()} color={TILE_TABS[i % 3]}>
                      <div className="break-words font-vt text-[40px] leading-[0.9] text-white [text-shadow:3px_3px_0_#000] md:text-[48px]">{d.value}</div>
                      {d.subtitle && <div className="font-pixel text-[9px] uppercase text-[#A8B2A8]">{d.subtitle}</div>}
                    </TabPanel>
                  );
                })}
              </div>
            </div>

            <GiftListPanel userId={userId} name={profile.steam_name || profile.profile_username || 'Member'} steamId={profile.steam_id ?? null} />

            {(stats?.dustiestGame || stats?.topPlayedGame) && (
              <div className="grid gap-8 md:grid-cols-2">
                {stats?.dustiestGame && (
                  <TabPanel tab="DUSTIEST ON THE SHELF" color="bg-[#EF5DFF]">
                    <div className="flex items-center gap-4">
                      {stats.dustiestGame.header_image ? (
                        <img src={stats.dustiestGame.header_image} alt="" loading="lazy" className="h-[70px] w-[150px] flex-none border-[3px] border-black object-cover md:h-[86px] md:w-[184px]" />
                      ) : null}
                      <div className="min-w-0">
                        <div className="truncate text-[17px] font-bold">{stats.dustiestGame.game_name.toUpperCase()}</div>
                        <div className="text-[13px] text-[#A8B2A8]">{stats.dustiestGame.current_dust_score.toLocaleString()} dust and still in the wrap.</div>
                      </div>
                    </div>
                  </TabPanel>
                )}
                {stats?.topPlayedGame && (
                  <TabPanel tab="MOST PLAYED" color="bg-unplayed-mint">
                    <div className="truncate text-[17px] font-bold">{stats.topPlayedGame.game_name.toUpperCase()}</div>
                    <div className="text-[13px] text-[#A8B2A8]">{stats.topPlayedGame.playtime_hours === null ? 'Their most played. Worn out the tape.' : `${Math.round(stats.topPlayedGame.playtime_hours).toLocaleString()} hours. Worn out the tape.`}</div>
                  </TabPanel>
                )}
              </div>
            )}
          </>
        )}

        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="flex flex-wrap gap-2.5">
            {canWalkIn() && (
              <Link to={visitStorePath(userId)} className="classic-btn min-h-[34px] bg-unplayed-mint px-3 text-xs">
                WALK INTO THEIR STORE ▸
              </Link>
            )}
            <button className={chip} onClick={copy}>
              {copied ? 'COPIED' : 'COPY PAGE LINK'}
            </button>
            <a className={chip} href={links.x} target="_blank" rel="noopener noreferrer">
              SHARE TO X
            </a>
            <a className={chip} href={links.reddit} target="_blank" rel="noopener noreferrer">
              REDDIT
            </a>
          </div>
          <div className="flex items-center gap-3.5 md:ml-auto">
            {user ? (
              user.id === userId ? (
                <Link to={`/u/${user.id}`} className="classic-btn min-h-[44px] bg-unplayed-mint px-4 text-sm">
                  ◀ BACK TO YOUR FILE
                </Link>
              ) : (
                <Link to={`/u/${user.id}`} className="classic-btn min-h-[44px] bg-[#2E352F] px-4 text-sm !text-[#E8EDE8]">
                  YOUR FILE ▸
                </Link>
              )
            ) : (
              <>
                <span className="text-[13px] text-[#A8B2A8]">Want a card like this?</span>
                <Link to="/auth" className="classic-btn min-h-[44px] bg-unplayed-mint px-4 text-sm">
                  GET YOUR OWN CARD: JOIN
                </Link>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

/** On a phone, where store links land here instead: there's a store, and it needs a computer. */
function TheirStorePanel({ name, url }: { name: string; url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy", { description: url });
    }
  };
  return (
    <TabPanel tab="THEIR STORE" color="bg-[#EF5DFF]">
      <p className="m-0 break-words text-base font-bold">{name} has a whole store you can walk around in.</p>
      <p className="m-0 text-sm text-[#C9D1C9]">It doesn't fit on a phone. Open this link on a computer to go in.</p>
      <button onClick={copy} className="classic-btn min-h-[44px] bg-unplayed-mint px-4 text-sm">
        {copied ? 'COPIED' : 'COPY STORE LINK'}
      </button>
    </TabPanel>
  );
}
