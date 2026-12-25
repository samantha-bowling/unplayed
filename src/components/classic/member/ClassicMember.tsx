import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/hooks/use-profile';
import { useMyMembership, useCardSnapshot } from '@/hooks/use-card-snapshot';
import { useCardImage } from '@/hooks/use-card-image';
import { memberShareUrl, storeShareUrl } from '@/lib/member-link';
import { YourStore } from './StoreDoor';
import { StoreVisitorsPanel } from './StoreVisitorsPanel';
import { isVisitEnabled } from '@/hooks/use-visitor-store';
import { useStoreVisit } from '@/hooks/use-store-visit';
import { useUserMetrics } from '@/hooks/use-user-metrics';
import { useMetricsRefresh } from '@/hooks/useMetricsRefresh';
import { queryKeys } from '@/hooks/use-query-keys';
import { getImportState, startImport, subscribeImport } from '@/lib/library-import';
import { PROFILE_BADGES, type ProfileBadgeType } from '@/lib/profile-badges';
import { ANIMATION_PACKS } from '@/lib/profile-animation-packs';
import { MAX_BADGES, TAGLINE_MAX, providerLabel, sameSettings, settingsFrom, settingsPatch, shareLinks, toggleBadge, withFeatured, type MemberSettings } from '@/lib/member-file';
import type { Membership } from '@/store/lib/membership';
import { drawCard, H, SIGNATURE_FONT, W } from '@/store/ui/cardArt';
import { CARD_THEMES } from '@/lib/card-themes';
import AccountDeletionModal from '@/components/AccountDeletionModal';
import SteamLoader from '@/components/SteamLoader';
import { Label, PageTitle, TabPanel } from '../parts';
import TempCard from './TempCard';

/**
 * Classic v2's Member file (board V2Member), your own view of /u/:id: the photo-ID card (drawn by the
 * store's drawCard, so it's the same card everywhere), the public page's settings, and the account
 * stuff that used to be split between the header menu, the dashboard and the leaderboard modal.
 * Featured stat, glow, extra stats, theme and background style the public page; the card stays as is.
 */

const shortDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase() : 'NEVER');
const STORE_SWITCHES_ID = 'store-visitors';
const BADGE_IDS = Object.keys(PROFILE_BADGES) as ProfileBadgeType[];
const LB_LABEL: Record<string, string> = { public: 'ON THE BOARD', anonymous: 'ANONYMOUS', off: 'OFF THE BOARD' };

export default function ClassicMember() {
  const { user } = useAuth();
  const { profile, isLoading, inv, rowsLoading, membership } = useMyMembership();
  // CARD THEME repaints the card as you click, before SAVE
  const [previewTheme, setPreviewTheme] = useState<string | null>(null);
  const shown = useMemo(() => (membership && previewTheme ? { ...membership, theme: previewTheme } : membership), [membership, previewTheme]);
  const { nudge: firstVisit } = useStoreVisit();
  // before the first store visit the card isn't printed yet: no snapshot for visitors (they see the temporary card)
  useCardSnapshot(firstVisit ? null : membership, profile?.profile_theme, profile?.public_card, profile?.store_show_playtime !== false);
  // the link-preview picture follows the saved card (and goes away when the page goes private)
  useCardImage(user?.id, profile?.public_card, profile ? profile.profile_visibility !== 'private' : null);
  const url = user ? memberShareUrl(user.id) : '';
  const isPublic = profile?.profile_visibility !== 'private';
  const dust = inv.counted.reduce((t, i) => t + (i.dustScore ?? 0), 0);
  const name = (profile?.steam_name || profile?.profile_username || 'MEMBER').toUpperCase();

  if (!user) return null;
  if (isLoading || !profile) {
    return (
      <div className="classic-page flex-grow py-24">
        <SteamLoader message="Pulling your file…" />
      </div>
    );
  }

  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-8 px-4 pb-16 pt-8 md:gap-10 md:px-8 md:pb-16 md:pt-11">
        <PageTitle
          title="MEMBER FILE"
          line={
            <>
              Your card, your public page, your store, and the account stuff.{' '}
              {isPublic ? 'VIEW AS VISITOR shows the page other people see; SHARE has the links to your page and your store.' : 'Your page is private: visitors see a face-down card.'}
            </>
          }
          action={
            <div className="flex flex-wrap gap-2.5 self-start md:self-auto">
              <Link to={`/u/${user.id}?as=visitor`} className="classic-btn min-h-[44px] bg-[#2E352F] px-4 text-sm !text-[#E8EDE8]">
                VIEW AS VISITOR
              </Link>
              <ShareMenu enabled={isPublic} name={name} dust={dust} url={url} storeUrl={isVisitEnabled() ? storeShareUrl(user.id) : null} />
            </div>
          }
        />
        <YourStore id={user.id} name={name} isPublic={isPublic} switchesId={STORE_SWITCHES_ID} />
        <div className="grid items-start gap-8 lg:grid-cols-[560px_minmax(0,1fr)] lg:gap-9">
          <div className="flex min-w-0 flex-col gap-4">
            {membership && firstVisit ? (
              <TempCard name={membership.name} number={membership.number} />
            ) : membership ? (
              <MemberCard membership={shown ?? membership} url={isPublic ? url : null} steamId={profile.steam_id} />
            ) : (
              <div className="grid aspect-[640/404] place-items-center rounded-[19px] border-[3px] border-dashed border-[#2E352F] p-6 text-center text-[13px] text-[#A8B2A8]">
                {rowsLoading ? 'Printing your card…' : 'Your card prints once your Steam library is in.'}
              </div>
            )}
            <p className="m-0 text-[13px] text-[#A8B2A8]">
              {firstVisit ? (
                <>SAM prints the real card when you walk in: your card theme, your type and your stats are on that one. Until then, visitors see this temporary card too.</>
              ) : (
                <>
                  The same card as in the store, in your card theme. The silver sticker is your dust grade; the back has your tagline, signature and $0.00 late fees. {isPublic ? 'Visitors to your page see this card too.' : ''}
                </>
              )}
            </p>
          </div>
          <CustomizePanel onTheme={setPreviewTheme} />
        </div>
        <div className="grid gap-8 md:grid-cols-3">
          <SteamPanel />
          <TabPanel tab="PRIVACY" color="bg-[#EF5DFF]" className="text-[13px]">
            <Row label="PUBLIC PAGE" value={<span className={isPublic ? 'text-unplayed-mint' : 'text-[#FF3C38]'}>{isPublic ? 'ON' : 'OFF'}</span>} />
            <Row
              label="LEADERBOARD"
              value={
                <Link to="/leaderboard#visibility" className="text-unplayed-mint hover:text-unplayed-amber">
                  {LB_LABEL[profile.leaderboard_visibility ?? 'off'] ?? 'OFF THE BOARD'} ▸
                </Link>
              }
            />
            <p className="m-0 text-[#A8B2A8]">Turn the public page on or off under CUSTOMIZE. The leaderboard has its own switch.</p>
          </TabPanel>
          <AccountPanel steamLinked={!!profile.steam_id} />
        </div>
        {isVisitEnabled() && <StoreVisitorsPanel id={STORE_SWITCHES_ID} />}
      </main>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-h-[40px] items-center justify-between gap-3 border-b-2 border-dotted border-[#2E352F] font-bold">
      <span>{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

/** The card on a canvas at 2x, front or back, with save (yours only), copy page link and the Steam profile. */
export function MemberCard({ membership, url, steamId, visitor = false }: { membership: Membership; url: string | null; steamId?: string | null; visitor?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setPhoto(null);
    if (!membership.photoUrl) return;
    let live = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => live && setPhoto(img);
    img.src = membership.photoUrl;
    return () => {
      live = false;
    };
  }, [membership.photoUrl]);

  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = canvas.current;
      if (!c || !live) return;
      const g = c.getContext('2d')!;
      g.setTransform(2, 0, 0, 2, 0, 0);
      drawCard(g, membership, side, photo);
    };
    draw();
    document.fonts?.ready.then(draw);
    document.fonts?.load(`30px ${SIGNATURE_FONT}`).then(draw, () => undefined);
    return () => {
      live = false;
    };
  }, [membership, side, photo]);

  const save = () => {
    const c = canvas.current;
    if (!c) return;
    const a = document.createElement('a');
    a.download = `unplayed-membership-${side}.png`;
    try {
      a.href = c.toDataURL('image/png');
    } catch {
      drawCard(c.getContext('2d')!, membership, side, null);
      a.href = c.toDataURL('image/png');
      setPhoto(null);
    }
    a.click();
  };
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy", { description: url });
    }
  };
  const chip = (on = false) => `inline-flex min-h-[34px] items-center whitespace-nowrap border-[3px] px-2.5 text-xs font-bold ${on ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] text-[#C9D1C9] hover:text-unplayed-amber'}`;

  return (
    <>
      <canvas
        ref={canvas}
        width={W * 2}
        height={H * 2}
        onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))}
        aria-label={`${visitor ? `${membership.name}'s` : 'Your'} Unplayed membership card, ${side}. ${membership.dna.archetype}. ${membership.titles} titles${membership.hours === null ? '' : `, ${membership.hours} hours`}.`}
        className="block w-full cursor-pointer rounded-[19px] border-[3px] border-black shadow-[6px_6px_0_#000]"
      />
      <div className="flex flex-wrap gap-2.5">
        <button className={chip(side === 'front')} aria-pressed={side === 'front'} onClick={() => setSide('front')}>
          FRONT
        </button>
        <button className={chip(side === 'back')} aria-pressed={side === 'back'} onClick={() => setSide('back')}>
          BACK
        </button>
        {!visitor && (
          <button className={chip()} onClick={save}>
            SAVE IMAGE
          </button>
        )}
        {url && (
          <button className={chip()} onClick={copy}>
            {copied ? 'COPIED' : 'COPY PAGE LINK'}
          </button>
        )}
        {steamId && (
          <a className={chip()} href={`https://steamcommunity.com/profiles/${steamId}`} target="_blank" rel="noopener noreferrer">
            STEAM PROFILE ▸
          </a>
        )}
      </div>
    </>
  );
}

/** SHARE: the store link first (it opens your store on a computer), then the page link and the page's X and Reddit posts. */
function ShareMenu({ enabled, name, dust, url, storeUrl }: { enabled: boolean; name: string; dust: number; url: string; storeUrl: string | null }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest('[data-share-menu]')) setOpen(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);
  const links = shareLinks(name, dust, url);
  const item = 'block w-full px-3 py-2.5 text-left text-[13px] font-bold text-[#E8EDE8] hover:bg-[#2E352F]';
  const copy = async (link: string, done: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast(done);
    } catch {
      toast.error("Couldn't copy", { description: link });
    }
    setOpen(false);
  };
  return (
    <div className="relative" data-share-menu>
      <button
        disabled={!enabled}
        title={enabled ? undefined : 'Your page is private: turn PUBLIC PAGE on to share it.'}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="classic-btn min-h-[44px] bg-[#EF5DFF] px-4 text-sm"
      >
        SHARE ▾
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-30 w-[268px] max-w-[calc(100vw-2rem)] border-[3px] border-[#2E352F] bg-[#0B0C0B] shadow-[6px_6px_0_#000]">
          {storeUrl && (
            <button role="menuitem" className={item} onClick={() => void copy(storeUrl, 'Store link copied')}>
              <span className="block text-unplayed-mint">COPY STORE LINK</span>
              <span className="mt-1 block text-xs font-normal text-[#C9D1C9]">Friends walk in on a computer.</span>
            </button>
          )}
          <button role="menuitem" className={`${item} border-b-2 border-dotted border-[#2E352F]`} onClick={() => void copy(url, 'Page link copied')}>
            <span className="block">COPY PAGE LINK</span>
            <span className="mt-1 block text-xs font-normal text-[#A8B2A8]">Your card and your stats.</span>
          </button>
          <a role="menuitem" className={item} href={links.x} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
            SHARE TO X
          </a>
          <a role="menuitem" className={item} href={links.reddit} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
            REDDIT
          </a>
        </div>
      )}
    </div>
  );
}

/** The public page's settings, saved together. */
function CustomizePanel({ onTheme }: { onTheme: (theme: string | null) => void }) {
  const { profile, updateProfileAsync, isUpdating } = useProfile();
  const saved = useMemo(() => settingsFrom(profile), [profile]);
  const [s, setS] = useState<MemberSettings>(saved);
  useEffect(() => setS(saved), [saved]);
  // the card on the left shows the theme you're trying; back to the saved one when you save or undo
  useEffect(() => onTheme(s.theme === saved.theme ? null : s.theme), [s.theme, saved.theme, onTheme]);
  const dirty = !sameSettings(s, saved);
  const tooLong = s.tagline.length > TAGLINE_MAX;

  const save = async () => {
    if (tooLong) return;
    try {
      await updateProfileAsync(settingsPatch(s));
      toast('Saved', { description: s.publicPage ? 'Your public page is up to date.' : 'Your page is private now.' });
    } catch {
      toast.error("Couldn't save that", { description: 'Try again in a moment.' });
    }
  };
  const badge = (id: ProfileBadgeType) => {
    const next = toggleBadge(s.badges, id, s.featured);
    if (next === null) toast(`Up to ${MAX_BADGES} extra stats`, { description: 'Turn one off first.' });
    else setS({ ...s, badges: next });
  };
  const chip = (on: boolean) => `inline-flex min-h-[34px] items-center whitespace-nowrap border-[3px] px-2.5 text-xs font-bold ${on ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] text-[#C9D1C9] hover:text-unplayed-amber'}`;
  const row = 'grid gap-2 md:grid-cols-[150px_minmax(0,1fr)] md:items-center md:gap-4';

  return (
    <TabPanel tab="CUSTOMIZE" color="bg-unplayed-mint" className="text-[13px] font-bold">
      <div className="flex flex-col gap-3.5">
        <div className={row}>
          <Label>PUBLIC PAGE</Label>
          <div className="flex gap-1.5">
            <button className={chip(s.publicPage)} aria-pressed={s.publicPage} onClick={() => setS({ ...s, publicPage: true })}>
              PUBLIC
            </button>
            <button className={chip(!s.publicPage)} aria-pressed={!s.publicPage} onClick={() => setS({ ...s, publicPage: false })}>
              PRIVATE
            </button>
          </div>
        </div>
        <div className={row}>
          <Label>
            <label htmlFor="member-tagline">TAGLINE</label>
          </Label>
          <div className="flex flex-col gap-1">
            <input
              id="member-tagline"
              value={s.tagline}
              maxLength={TAGLINE_MAX + 10}
              onChange={(e) => setS({ ...s, tagline: e.target.value })}
              placeholder="Roguelikes at 2am, RPGs in theory."
              className={`min-h-[40px] border-[3px] bg-[#0B0C0B] px-2.5 font-bold text-[#E8EDE8] placeholder:font-normal placeholder:text-[#6A746A] focus:outline-none focus:ring-2 focus:ring-unplayed-mint ${tooLong ? 'border-[#FF3C38]' : 'border-[#2E352F]'}`}
            />
            <span className={`text-[11px] font-normal ${tooLong ? 'text-[#FF3C38]' : 'text-[#A8B2A8]'}`}>
              {s.tagline.length}/{TAGLINE_MAX} · printed on the back of your card
            </span>
          </div>
        </div>
        <div className={row}>
          <Label>
            <label htmlFor="member-featured">FEATURED STAT</label>
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="member-featured"
              value={s.featured}
              onChange={(e) => setS(withFeatured(s, e.target.value as ProfileBadgeType))}
              className="min-h-[40px] border-[3px] border-[#2E352F] bg-[#0B0C0B] px-2 font-bold text-[#E8EDE8] focus:outline-none focus:ring-2 focus:ring-unplayed-mint"
            >
              {BADGE_IDS.map((id) => (
                <option key={id} value={id}>
                  {PROFILE_BADGES[id].name}
                </option>
              ))}
            </select>
            <button className={chip(s.glow)} aria-pressed={s.glow} onClick={() => setS({ ...s, glow: !s.glow })}>
              MINT GLOW
            </button>
          </div>
        </div>
        <div className={row}>
          <Label>
            EXTRA STATS ({s.badges.length}/{MAX_BADGES})
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {BADGE_IDS.filter((id) => id !== s.featured).map((id) => (
              <button key={id} className={chip(s.badges.includes(id))} aria-pressed={s.badges.includes(id)} onClick={() => badge(id)}>
                {PROFILE_BADGES[id].name.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className={row}>
          <Label>CARD THEME</Label>
          <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Card theme">
            {CARD_THEMES.map((t) => (
              <button key={t.id} role="radio" aria-checked={s.theme === t.id} title={`${t.name}: ${t.line}`} onClick={() => setS({ ...s, theme: t.id })} className="flex flex-col items-center gap-1">
                <span className={`flex h-[34px] w-[54px] gap-[3px] rounded border-[3px] py-[3px] pl-[22px] pr-[3px] ${s.theme === t.id ? 'border-unplayed-mint' : 'border-[#2E352F]'}`} style={{ background: t.ink }}>
                  {t.bands.map((c) => (
                    <span key={c} className="flex-1" style={{ background: c }} />
                  ))}
                </span>
                <span className={`text-[10px] ${s.theme === t.id ? 'text-unplayed-mint' : 'text-[#A8B2A8]'}`}>{t.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className={row}>
          <Label>PAGE BACKGROUND</Label>
          <div className="flex flex-wrap gap-1.5">
            {Object.values(ANIMATION_PACKS).map((p) => (
              <button key={p.id} className={chip(s.background === p.id)} aria-pressed={s.background === p.id} onClick={() => setS({ ...s, background: p.id })}>
                {p.name.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t-2 border-dotted border-[#2E352F] pt-3.5">
          <button disabled={!dirty || tooLong || isUpdating} onClick={save} className="classic-btn min-h-[44px] bg-unplayed-mint px-4 text-sm">
            {isUpdating ? 'SAVING…' : 'SAVE'}
          </button>
          {dirty && (
            <button onClick={() => setS(saved)} className="text-[13px] font-bold text-[#A8B2A8] hover:text-unplayed-amber">
              UNDO CHANGES
            </button>
          )}
          <span className="text-[12px] font-normal text-[#A8B2A8]">The card theme colors your card everywhere and your public page's header; the stat, glow, extras and background style your public page.</span>
        </div>
      </div>
    </TabPanel>
  );
}

function SteamPanel() {
  const { user, signInWithProvider } = useAuth();
  const { profile } = useProfile();
  const { data: metrics } = useUserMetrics();
  const { refreshUserMetrics, isRefreshing } = useMetricsRefresh();
  const queryClient = useQueryClient();
  const imp = useSyncExternalStore(subscribeImport, getImportState);
  const running = imp.userId === user?.id && imp.phase === 'running';

  if (!profile?.steam_id) {
    return (
      <TabPanel tab="STEAM" color="bg-unplayed-amber" className="text-[13px]">
        <Row label="STEAM" value={<span className="text-[#FF3C38]">NOT LINKED</span>} />
        <button onClick={() => void signInWithProvider('steam')} className="classic-btn mt-1 min-h-[44px] self-start bg-unplayed-mint px-4 text-sm">
          LINK STEAM
        </button>
        <p className="m-0 text-[#A8B2A8]">Link Steam to import your library and print your card.</p>
      </TabPanel>
    );
  }

  const recalc = async () => {
    try {
      await refreshUserMetrics();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.userMetrics(user?.id) }),
        queryClient.invalidateQueries({ queryKey: ['libraryGames', user?.id] }),
      ]);
    } catch {
      /* useMetricsRefresh shows its own toast */
    }
  };

  return (
    <TabPanel tab="STEAM" color="bg-unplayed-amber" className="text-[13px]">
      <Row label="LAST SYNC" value={<span className="text-unplayed-amber">{running ? 'SYNCING…' : shortDate(profile.last_sync)}</span>} />
      <Row label="DUST LAST WORKED OUT" value={<span className="text-unplayed-amber">{shortDate(metrics?.lastCalculated)}</span>} />
      <div className="flex flex-wrap gap-2.5 pt-1.5">
        <button disabled={running} onClick={() => user && void startImport({ userId: user.id, steamId: profile.steam_id! })} className="classic-btn min-h-[44px] bg-unplayed-mint px-4 text-sm">
          ↻ {running ? 'SYNCING…' : 'SYNC'}
        </button>
        <button disabled={isRefreshing} onClick={recalc} className="classic-btn min-h-[44px] bg-[#2E352F] px-4 text-sm !text-[#E8EDE8]">
          {isRefreshing ? 'WORKING…' : 'RECALCULATE'}
        </button>
      </div>
      <p className="m-0 text-[#A8B2A8]">Sync fetches new games. You can leave the page while it runs.</p>
    </TabPanel>
  );
}

function AccountPanel({ steamLinked }: { steamLinked: boolean }) {
  const { user, signOut } = useAuth();
  const [deleting, setDeleting] = useState(false);
  return (
    <TabPanel tab="ACCOUNT" color="bg-[#FF3C38]" className="text-[13px]">
      <Row label="SIGNED IN WITH" value={providerLabel(user?.app_metadata as { provider?: string; providers?: string[] } | undefined)} />
      <Row label="STEAM" value={<span className={steamLinked ? 'text-unplayed-mint' : 'text-[#FF3C38]'}>{steamLinked ? 'LINKED' : 'NOT LINKED'}</span>} />
      <div className="flex gap-4 pt-1.5 font-bold">
        <button onClick={() => void signOut()} className="text-unplayed-mint hover:text-unplayed-amber">
          SIGN OUT
        </button>
        <button onClick={() => setDeleting(true)} className="text-[#FF3C38] hover:text-unplayed-amber">
          DELETE ACCOUNT
        </button>
      </div>
      {deleting && <AccountDeletionModal open={deleting} onOpenChange={setDeleting} />}
    </TabPanel>
  );
}

/** What a visitor sees when the member keeps their file private. */
export function FaceDown() {
  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col px-4 pb-16 pt-8 md:px-8 md:pt-11">
        <TabPanel tab="A PRIVATE FILE" color="bg-[#2E352F] !text-[#E8EDE8]">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
            <div aria-hidden="true" className="grid h-[76px] w-[120px] flex-none place-items-center rounded-lg border-[3px] border-dashed border-[#2E352F] bg-[#1b1c22] font-pixel text-lg text-[#6A746A]">
              ?
            </div>
            <div>
              <h1 className="m-0 font-vt text-[40px] font-normal leading-[0.9] text-white [text-shadow:3px_3px_0_#000]">THIS CARD IS FACE DOWN</h1>
              <p className="m-0 mt-1 text-[13px]">
                This member keeps their file private.{' '}
                <Link to="/" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
                  BACK TO UNPLAYED ▸
                </Link>
              </p>
            </div>
          </div>
        </TabPanel>
      </main>
    </div>
  );
}
