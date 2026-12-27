import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { toast } from 'sonner';
import { useStoreInventory } from './data/useStoreInventory';
import { useStoreSales, type GetSalesResponse, type StoreSales } from './data/useStoreSales';
import type { UserGame } from '@/hooks/use-user-games';
import { newArrivals, openBox, overdue, overdueFor, posterPicks, type Inventory, type StoreItem } from './data/inventory';
import { clickSound, playClip } from './engine/placeSound';
import { PixelRenderer, webglAvailable } from './engine/pixelRenderer';
import type { Phase } from './engine/timeOfDay';
import { buildExterior, type ExteriorStage } from './scene/exterior';
import { buildInterior, type EggId, type InteriorHit, type InteriorStage, type ViewName } from './scene/interior';
import { BACK_STOPS, type BackArea } from './scene/backroom';
import { preloadClerk } from './scene/clerkRig';
import { checkout } from './lib/checkout';
import { hiddenGems } from './lib/picker';
import { useLeaderboardData } from '@/hooks/use-leaderboard-data';
import { dustGrade } from './lib/dustGrade';
import { buildMembership, type Membership } from './lib/membership';
import { MembershipCard } from './ui/MembershipCard';
import { useAuth } from '@/context/AuthContext';
import { useHushClassicMusic } from '@/context/AudioPlayerContext';
import { useProfile } from '@/hooks/use-profile';
import { isVisitEnabled } from '@/hooks/use-visitor-store';
import { storeShareUrl } from '@/lib/member-link';
import { setNeonHum, setSfxMuted, sfx } from './engine/sfx';
import { connectedPads, createPadReader, PAD } from './engine/gamepad';
import { PAD_JOG } from './engine/walk';
import { createMouseLook, mouseLookOn, type MouseHold, type MouseLook } from './engine/mouseLook';
import { arcadeName, dustTally, toBoard, type AttractTables, type Board, type BoardRow, type CleanParts } from './lib/arcade';
import { ArcadeCabinet, type ArcadeData } from './ui/ArcadeCabinet';
import { OptionsMenu } from './ui/OptionsMenu';
import { InfomercialPlayer } from './ui/InfomercialPlayer';
import { TrailerPlayer } from './ui/TrailerPlayer';
import { ChannelPlayer } from './ui/ChannelPlayer';
import { preloadTvCase } from './ui/tvCaseArt';
import { turnKnob } from './ui/tvKnob';
import { DeliveryProblem, MembershipApplication, UnpackingHud } from './ui/NewMember';
import { useLibraryImport } from './data/useLibraryImport';
import AuthModal from '@/components/AuthModal';
import { BoxBack } from './ui/BoxBack';
import { WishBack, WishlistPanel } from './ui/WishBack';
import { ReadPanel } from './ui/ReadPanel';
import { wouldSay } from './engine/chatter';
import { onSpeech, type Speaker } from './engine/speech';
import { onHandOver, putDown, type Readable } from './engine/readable';
import { topOfList, useGiftList, useStoreWishlist, type GetWishlistResponse, type StoreWishlist, type Wish } from './data/useStoreWishlist';
import { AskSam, DustReport, GameList, Receipt, Terminal } from './ui/panels';
import { Catalog } from './ui/Catalog';
import { prefersReducedMotion } from './engine/timeOfDay';
import { SpeechBubble } from './ui/SpeechBubble';
import { TALK_SPOT, talkOver } from './ui/talkSpot';
import { LibraryCard, LibraryDirectory, LibraryTalk } from './ui/LibraryDesk';
import { GalaxyView } from './ui/GalaxyView';
import { padTarget } from './engine/padTarget';
import { PizzaChart } from './ui/PizzaChart';
import { FortuneCard } from './ui/FortuneCard';
import { useCleanScoreBreakdowns } from '@/hooks/use-clean-score-breakdowns';
import { useDustBreakdowns } from '@/hooks/use-dust-breakdowns';
import { markStoreVisit } from '@/hooks/use-store-visit';
import { useQueryClient } from '@tanstack/react-query';
import { foundIn } from './lib/foundStars';
import { figureFor } from './lib/telescope';
import type { FoundFigure } from './scene/moonSet';
import type { LibraryStats } from './lib/libraryStats';
import { StoreLite } from './ui/StoreLite';
import { FEATURE_FLAGS } from '@/lib/feature-flags';
import { arrangeHost, arranging } from './scene/arrange/layout';
import { WHY_ROOMS } from './lib/backlogRooms';
import { bothOwn, possessive, steamStorePage, visitWelcome, type StoreVisit } from './lib/visit';
import { createStoreRadio, radioStartsMuted, STORE_TRACKS, type RadioTrack, type StoreRadio } from './engine/storeRadio';

export interface StoreExperienceProps {
  /** Show invented demo stock even when signed in. Signed-out visitors always get demo stock. */
  demo?: boolean;
  /** Force a mode. Default: LITE on touch or small screens (or without WebGL), GAME otherwise. */
  mode?: 'game' | 'lite';
  /** Skip the storefront and start inside. */
  startInside?: boolean;
  /** Force a time of day (preview/testing). Default follows the player's clock. */
  phase?: Phase | 'auto';
  /** Renders a "leave" button when provided. */
  onExit?: () => void;
  /** As the app's home: a "Classic site" button on the storefront and top bar, back to the old site. */
  onClassic?: () => void;
  /**
   * Dev preview only: exported library rows and a saved get-sales response, instead of the live ones;
   * optionally sample leaderboards and clean score for the arcade cabinets (there's no sign-in there).
   */
  fixture?: {
    rows: UserGame[];
    sales?: GetSalesResponse;
    wishlist?: GetWishlistResponse;
    arcade?: { dust?: Board; clean?: Board; cleanParts?: CleanParts; join?: ArcadeData['join'] };
    /** Walk through a new member's first visit: no Steam yet, Steam but nothing imported, or a private library. */
    newMember?: 'new' | 'linked' | 'private';
    /** Who's on the membership card (there's no profile in a preview): Steam name, avatar url, tagline. */
    member?: { name?: string; photoUrl?: string; tagline?: string; steamSince?: string };
  };
  /** Someone else's store (/u/<id>/store): their shelf and card, nothing personal, nothing of yours changes. */
  visit?: StoreVisit;
  /**
   * Whether the back hall's EMERGENCY EXIT opens onto the Backlog (lobby, Rotunda, rooms, library). Default:
   * FEATURE_FLAGS.BACKLOG_ROOMS. The hosted playtest artifact and the dev preview pass true.
   */
  backlogOpen?: boolean;
}

// a new member's first visit leaves a couple of notes for this browser (an unpacking left halfway, the card printed)
const note = {
  get: (k: string) => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) window.localStorage.removeItem(k);
      else window.localStorage.setItem(k, v);
    } catch {
      /* private mode: the notes just don't stick */
    }
  },
};

type Held = { item: StoreItem; via: 'shelf' | 'search' | 'pick' };
const EGG_LABELS: Record<EggId, string> = {
  door: 'Door',
  'open-sign': 'OPEN sign',
  window: 'Window',
  ficus: 'Monstera',
  'corner-tv': 'TV',
  camera: 'Security camera',
  baskets: 'Baskets',
  bob: 'Bob',
  spinner: 'Strategy guides',
  'shop-bell': 'Bell',
  snacks: 'Snacks',
};
/** What the big TV can be on: Steam trailers ('tv'), the infomercial, or our YouTube channel. */
type TvPanel = 'tv' | 'infomercial' | 'channel';
const onBigTv = (p: Panel): p is TvPanel => p === 'tv' || p === 'infomercial' || p === 'channel';
type Panel = 'none' | 'libtalk' | 'libcard' | 'libdir' | 'wishlist' | 'read' | 'apply' | 'delivery' | 'galaxy' | 'fortune' | 'terminal' | 'ask' | 'stockroom' | 'bargains' | 'overdue' | 'openbox' | 'receipt' | 'catalog' | 'dust' | 'card' | 'photo' | 'tv' | 'infomercial' | 'channel' | 'pizza' | 'arcade-dust' | 'arcade-clean' | 'options';
type Place = 'outside' | 'entering' | 'inside';

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

function defaultMode(): 'game' | 'lite' {
  if (!webglAvailable()) return 'lite';
  if (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) return 'lite';
  if (typeof window !== 'undefined' && window.innerWidth < 768) return 'lite';
  return 'game';
}

/**
 * Unplayed, the store. The player's Steam library as a retro rental store: walk the aisles,
 * ask SAM, let the counter computer pick, check a game out (launches it in Steam).
 * Data comes only from useUserGames() via useStoreInventory().
 */
export default function StoreExperience({ demo = false, mode: forcedMode, startInside = false, phase = 'auto', onExit, onClassic, fixture, visit, backlogOpen = FEATURE_FLAGS.BACKLOG_ROOMS }: StoreExperienceProps) {
  // the classic site's header music is for the classic site: the store has its own radio
  useHushClassicMusic();
  // dev previews (no sign-in) can walk through a new member's first visit: the shelves stay empty until the pretend import lands
  const sim = fixture?.newMember;
  const [simLinked, setSimLinked] = useState(sim === 'linked' || sim === 'private');
  const [simStocked, setSimStocked] = useState(!sim);
  const stock = useStoreInventory({ demo, rows: fixture ? (simStocked ? fixture.rows : []) : visit?.rows, playtimeHidden: !!visit && !visit.show.playtime });
  // someone else's store: their shelf, and none of the signed-in player's own things (sales, wishlist, card, import)
  const guest = !!visit;
  const { inventory, status, isDemo } = stock;
  const queryClient = useQueryClient();
  const { user, signInWithProvider } = useAuth();
  const { profile, updateProfileAsync } = useProfile();
  const membership = useMemo(
    () =>
      visit
        ? visit.card
        : inventory.owned
        ? buildMembership(inventory, {
            id: user?.id,
            // the photo-ID card: the Steam name and avatar first
            name: fixture?.member?.name ?? (profile?.steam_name || profile?.profile_username),
            photoUrl: fixture?.member?.photoUrl ?? profile?.steam_avatar,
            tagline: fixture?.member?.tagline ?? profile?.profile_tagline,
            createdAt: profile?.created_at,
            publicProfile: profile?.profile_visibility === 'public',
            // the member's card theme, the same everywhere the card is drawn
            theme: profile?.profile_theme,
          })
        : null,
    [inventory, user?.id, profile, fixture?.member, visit],
  );
  const sales = useStoreSales(inventory, isDemo, fixture?.sales, guest);
  const ownWishlist = useStoreWishlist(isDemo, fixture?.wishlist, guest);
  // a visit with their Gift list on: their Steam wishlist on the rack (board GiftList); off, the rack is on hold
  const giftFor = visit?.show.wishlist ? visit : null;
  const giftList = useGiftList(giftFor ? giftFor.memberId : null);
  const wishlist = giftFor ? giftList : ownWishlist;
  // the Dust page's two tables (signed in only): the back of house's cleaning log and dust jars
  const cleanQ = useCleanScoreBreakdowns();
  const dustQ = useDustBreakdowns();
  const libraryStats = useMemo<LibraryStats>(() => {
    if (isDemo || fixture || guest) return { clean: null, dust: null };
    const rows = dustQ.data ?? [];
    const avg = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r), 0) / rows.length;
    return {
      clean: cleanQ.data ?? null,
      dust: rows.length
        ? { qualityScore: avg((r) => r.qualityScore), priceScore: avg((r) => r.priceScore), ageScore: avg((r) => r.ageScore), genreScore: avg((r) => r.genreScore), playtimeFactor: avg((r) => r.playtimeFactor) }
        : null,
    };
  }, [isDemo, fixture, guest, cleanQ.data, dustQ.data]);
  // ---- the arcade: DUST DYNASTY (the dust leaderboard) and CLEAN SWEEP (the clean one), the same
  // tables as the classic Leaderboard page, plus your own numbers for each cabinet's bonus round
  const { data: dustRows, userEntry: dustOwn } = useLeaderboardData('dust');
  const { data: cleanRows, userEntry: cleanOwn } = useLeaderboardData('clean');
  const visibility = profile?.leaderboard_visibility ?? 'off';
  // dev previews have no sign-in: their join choice lives here for the visit
  const [previewJoin, setPreviewJoin] = useState<ArcadeData['join']>(fixture?.arcade?.join ?? 'none');
  const arcade = useMemo<ArcadeData>(() => {
    const live = !isDemo && !fixture && !guest && !!user;
    const tally = dustTally(inventory, live && dustQ.data?.length ? dustQ.data : null);
    const c = cleanQ.data;
    const cleanParts: CleanParts | null = fixture?.arcade?.cleanParts ?? (live && c ? { conversion: c.backlogConversionScore, recency: c.recencyScore, depth: c.sessionDepthScore, diversity: c.diversityScore, streakDays: c.cleanStreakDays } : null);
    // your line: rank and score from your own snapshot row, so they always agree
    const onBoard = live && visibility !== 'off';
    const dust = fixture?.arcade?.dust ?? toBoard(dustRows, onBoard ? dustOwn : null, 'dust');
    const clean = fixture?.arcade?.clean ?? toBoard(cleanRows, onBoard ? cleanOwn : null, 'clean');
    // joining: asked once, on whichever cabinet you play first; never again once you've said no
    const join: ArcadeData['join'] = fixture ? previewJoin : !live || !profile ? 'none' : visibility !== 'off' ? 'joined' : profile.leaderboard_prompt_shown || profile.leaderboard_opted_out_explicitly ? 'watching' : 'ask';
    return {
      dust,
      clean,
      tally,
      cleanParts,
      name: arcadeName(profile?.profile_username || profile?.steam_name || 'YOU', 10),
      join,
      board: fixture ? (previewJoin === 'joined' ? 'anonymous' : 'off') : visibility,
      setJoin: async (v) => {
        if (fixture) return setPreviewJoin(v === 'off' ? 'watching' : 'joined');
        await updateProfileAsync({ leaderboard_visibility: v, leaderboard_prompt_shown: true, ...(v === 'off' ? { leaderboard_opted_out_explicitly: true } : {}) });
      },
    };
  }, [isDemo, fixture, guest, user, inventory, dustQ.data, cleanQ.data, dustRows, dustOwn, cleanRows, cleanOwn, visibility, profile, updateProfileAsync, previewJoin]);
  // what the two cabinets show between plays: the top of each board (your own hours if the dust board is empty)
  const highScores = useMemo<AttractTables>(() => {
    const line = (r: BoardRow, dust: boolean) => ({ name: r.name, score: dust && r.score >= 10000 ? `${(r.score / 1000).toFixed(1)}K` : String(r.score) }); // no commas: the cabinet's screen is narrow
    const dust = arcade.dust.rows.length >= 3
      ? { title: 'HIGH SCORES', rows: arcade.dust.rows.slice(0, 4).map((r) => line(r, true)), you: arcade.dust.you ? line(arcade.dust.you, true) : null }
      : inventory.playtimeHidden
      ? { title: 'DUSTIEST', rows: dustGrade(inventory).dustiest.slice(0, 4).map((i) => ({ name: arcadeName(i.title.split(' ')[0], 9), score: String(i.dustScore ?? 0) })), you: null }
      : {
          title: 'YOUR HOURS',
          rows: inventory.counted.filter((i) => i.played).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes).slice(0, 4).map((i) => ({ name: arcadeName(i.title.split(' ')[0], 9), score: `${Math.round(i.playtimeMinutes / 60)}H` })),
          you: null,
        };
    const clean = arcade.clean.rows.length >= 3 ? { title: 'CLEANEST', rows: arcade.clean.rows.slice(0, 4).map((r) => line(r, false)), you: arcade.clean.you ? line(arcade.clean.you, false) : null } : null;
    return { dust, clean };
  }, [arcade, inventory]);

  const canGame = useMemo(() => webglAvailable(), []);
  // a forced 'game' still needs WebGL: without it (acceleration off, some VMs) the 3D store can't start, so
  // it's the lite store rather than an error page
  const [mode, setMode] = useState<'game' | 'lite'>(() => (forcedMode === 'game' && !webglAvailable() ? 'lite' : (forcedMode ?? defaultMode())));
  const [held, setHeld] = useState<Held | null>(null);
  // a wishlisted box in hand (not yours, so it has its own box back)
  const [wish, setWish] = useState<Wish | null>(null);
  // paper picked up to read (the cleaning log, the corkboard)
  const [reading, setReading] = useState<Readable | null>(null);
  // pick a game up and the TV puts its trailer on next
  useEffect(() => {
    if (held) api.current?.showOnTv(held.item);
  }, [held]);
  const [panel, setPanel] = useState<Panel>('none');
  // the planetarium: whose sky it is, and which of its constellations have been found (they hang on the wall)
  const skyKey = visit ? `visit:${visit.name.trim().toLowerCase()}` : isDemo ? 'demo' : `own:${user?.id ?? ''}`;
  const looking = panel === 'galaxy';
  const skyFound = useMemo(() => {
    const cons = looking ? [] : inventory.aisles.filter((a) => a.items.some((i) => !i.extra));
    const have = foundIn(skyKey);
    return { found: cons.filter((a) => have.has(a.genre)).map((a) => ({ genre: a.genre, color: a.color, fig: figureFor(a.genre) })), total: cons.length };
  }, [looking, inventory, skyKey]);
  /** The Great Unplayed Library: the book whose card is open, and whether you're standing at it. */
  const [libCard, setLibCard] = useState<{ pos: number; here: boolean } | null>(null);
  const [speech, setSpeech] = useState<{ lines: string[]; nonce: number; who: Speaker }>({ lines: [], nonce: 0, who: 'sam' });
  const api = useRef<InteriorStage | null>(null);
  const pizzaSeen = useRef(false);
  const tvSeen = useRef(false);
  const tapeSeen = useRef(false);
  const channelSeen = useRef(false);
  const tvNow = useCallback(() => api.current?.tvNow() ?? null, []);
  const tvFlip = useCallback((dir: 1 | -1) => api.current?.flipTv(dir), []);
  // Madame Poussière: SAM only chimes in on the first reading (and the first pick); the cards go in order
  const fortuneSeen = useRef(false);
  const fortunePicked = useRef(false);
  const fortuneDraws = useRef(0);
  const fortuneAct = useRef<(() => unknown) | null>(null);
  const pizzaAnchors = useCallback(() => api.current?.pizzaAnchors() ?? null, []);

  const say = useCallback((lines: string[], who: Speaker = 'sam') => setSpeech((s) => ({ lines, nonce: s.nonce + 1, who })), []);
  /** SAM on a thing you clicked: the first time, and not every time after (engine/chatter). */
  const remark = useCallback((thing: string, lines: string[]) => void (wouldSay(thing, lines) && say(lines)), [say]);
  /** A slice of the pizza, picked in the picture or by its label. */
  const pickSlice = useCallback(
    (slice: number) => {
      const said = api.current?.pickSlice(slice);
      if (said) say(said.lines, said.who);
    },
    [say],
  );
  // Bob, Madame Poussière (and SAM, when she's in the back) speak from their scenes through the same bubble
  useEffect(() => onSpeech((lines, who) => say(lines, who)), [say]);
  // paper handed to you in a scene (Bob's member file) opens like a picked-up note
  useEffect(
    () =>
      onHandOver((read) => {
        setHeld(null);
        setWish(null);
        setReading(read);
        setPanel('read');
      }),
    [],
  );

  useEffect(() => {
    if (panel !== 'read') putDown();
  }, [panel]);

  // ---- a new member's first visit, from where their account is: no Steam yet → the application at
  // the counter; Steam but nothing imported → their delivery on a pallet inside the door, which
  // unpacks as the import lands (real counts); then SAM prints their card
  const steamLinked = sim ? simLinked : !!profile?.steam_id;
  const stage: 'apply' | 'delivery' | null =
    sim || (!isDemo && !fixture && !guest && user && profile && (status === 'ready' || status === 'empty')) ? (!steamLinked ? 'apply' : !inventory.owned ? 'delivery' : null) : null;
  const memberName = sim ? 'New member' : profile?.profile_username || profile?.steam_name || (user?.user_metadata?.full_name as string | undefined) || 'New member';
  const simulate = useMemo(() => (sim ? { total: fixture!.rows.length, empty: sim === 'private' } : undefined), [sim, fixture]);
  const importer = useLibraryImport({ userId: user?.id, steamId: profile?.steam_id ?? undefined, simulate });
  const noteKey = useCallback((k: string) => `unplayed:${k}:${user?.id ?? 'preview'}`, [user?.id]);
  const [linking, setLinking] = useState(false);

  const signWithSteam = useCallback(() => {
    if (sim) {
      setSimLinked(true);
      setPanel('none');
      api.current?.setView('entrance');
      say(['Signed. Welcome to Unplayed.', "Your delivery's by the door. Click it and I'll unpack."]);
      return;
    }
    // Steam's own page, then back to /auth/steam-callback, then home (the store): the pallet's waiting
    setLinking(true);
    void signInWithProvider('steam', { redirectTo: `${window.location.origin}/auth/steam-callback` }).then(() => window.setTimeout(() => setLinking(false), 8000));
  }, [sim, say, signInWithProvider]);

  const unpack = useCallback(() => {
    if (importer.phase === 'running') return;
    setPanel('none');
    api.current?.react('nod-sarcastic');
    sfx.drawer();
    say(['Here we go.', 'Shelving them as they come off the truck.']);
    void importer.start();
  }, [importer, say]);

  const sync = useCallback(() => {
    if (importer.phase === 'running') return;
    setPanel('none');
    if (sim) return say(['Checking Steam for anything new.', 'Nothing. Your backlog thanks you.']);
    say(['Checking Steam for anything new.']);
    void importer.start();
  }, [importer, say, sim]);

  // a first import running (started here, or on its own right after Steam was linked): if they
  // leave before it lands, the next visit says so
  useEffect(() => {
    if (importer.phase === 'running' && !importer.quiet && importer.before === 0) note.set(noteKey('unpacking'), '1');
  }, [importer.phase, importer.quiet, importer.before, noteKey]);

  // the pallet comes apart as the rows land
  useEffect(() => {
    if (importer.phase !== 'running') return;
    const span = (importer.total ?? 0) - importer.before;
    api.current?.setDelivery(span > 0 ? 1 - (importer.shelved - importer.before) / span : 1);
  }, [importer.phase, importer.shelved, importer.total, importer.before]);

  const printCard = useCallback(() => {
    note.set(noteKey('card-printed'), '1');
    // the account remembers the first visit, so the classic pages' first-visit nudges stop everywhere
    if (user && !isDemo) void markStoreVisit(user.id, queryClient);
    setHeld(null);
    setPanel('card');
    say(["Here. Your card. Laminated it myself.", "Don't lose it."]);
  }, [noteKey, say, user, isDemo, queryClient]);

  // how the import ended: the shelves fill (one rebuild, behind a blink) and SAM prints the card;
  // or the delivery came back empty, short, or not at all
  useEffect(() => {
    const p = importer.phase;
    // the daily sync started on its own: the app's toast covers it, the store stays quiet (and in someone
    // else's store, your own import is none of their shelves' business)
    if (importer.quiet || guest) return;
    if (p === 'done') {
      if (sim) setSimStocked(true);
      // not inside the store (the storefront, or another page): the card waits for the next walk-in
      if (!api.current) return;
      note.set(noteKey('unpacking'), null);
      const added = importer.shelved - importer.before;
      if (importer.before > 0) {
        // a sync from Options
        say([added > 0 ? `${added.toLocaleString()} new. They're on the shelves.` : 'Nothing new on Steam. Your backlog thanks you.']);
        importer.reset();
        return;
      }
      api.current?.setDelivery(0);
      const firstCard = !note.get(noteKey('card-printed'));
      const t1 = window.setTimeout(() => {
        api.current?.setView('counter');
        api.current?.react('cocky');
        if (firstCard) {
          api.current?.printReceipt();
          sfx.whirr();
        }
        say([`${added.toLocaleString()} games. Shelved.`, firstCard ? 'Hold still. Printing your card.' : 'Welcome back to your backlog.']);
      }, 900);
      const t2 = window.setTimeout(() => {
        importer.reset();
        if (firstCard) printCard();
      }, 3600);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
    if (p === 'empty' || p === 'late' || p === 'error') {
      if (p !== 'late') note.set(noteKey('unpacking'), null);
      setHeld(null);
      setPanel('delivery');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importer.phase]);

  // what the store says as you walk in, when it's a new member's visit (false: the usual welcome)
  const onEntered = useCallback((): boolean => {
    if (visit) {
      say(visitWelcome(visit.name, inventory));
      return true;
    }
    if (stage === 'apply') {
      say(['New face. Membership is free.', "The application's at the counter. I'll wait."]);
      window.setTimeout(() => api.current?.setView('counter'), prefersReducedMotion() ? 0 : 1400);
      window.setTimeout(() => setPanel((p) => (p === 'none' ? 'apply' : p)), prefersReducedMotion() ? 200 : 2600);
      return true;
    }
    if (stage === 'delivery') {
      // the import starts on its own once Steam is linked, so the pallet is usually already coming apart
      say(
        importer.phase === 'running'
          ? ["Delivery for you. Steam's still loading the truck.", "I'm unpacking. Watch the count."]
          : note.get(noteKey('unpacking'))
            ? ['Your delivery came back. The truck had a moment.', "Click the pallet and I'll try again."]
            : ["Delivery for you. It's heavy.", "Click the pallet and I'll start unpacking."],
      );
      return true;
    }
    const firstCard = !note.get(noteKey('card-printed'));
    // a member walking in with their card already printed (in this browser): the account remembers the visit
    if (user && !isDemo && !firstCard) void markStoreVisit(user.id, queryClient);
    if (inventory.owned && ((user && !isDemo) || sim) && (note.get(noteKey('unpacking')) || firstCard)) {
      // the import landed while they were out (or this is their first walk-in since it did): shelves are
      // full, and SAM has their card
      const missed = !!note.get(noteKey('unpacking'));
      note.set(noteKey('unpacking'), null);
      say(missed ? ['You missed the fun part.', firstCard ? "I shelved them anyway. Here's your card." : 'I shelved them anyway.'] : ['Oh. A member.', 'Your card came in. Laminated it myself.']);
      if (firstCard)
        window.setTimeout(() => {
          api.current?.setView('counter');
          api.current?.printReceipt();
          window.setTimeout(printCard, 2400);
        }, 1600);
      return true;
    }
    return false;
  }, [visit, inventory, stage, say, noteKey, printCard, importer.phase, user, isDemo, sim, queryClient]);
  const colorFor = useMemo(() => {
    const m = new Map(inventory.aisles.map((a) => [a.genre, a.color]));
    return (genre: string) => m.get(genre) ?? 0xc9b79c;
  }, [inventory]);

  const doCheckout = useCallback(
    (item: StoreItem) => {
      if (visit) {
        // their copy, not yours to launch: the Steam page instead
        window.open(steamStorePage(item.appId), '_blank', 'noopener');
        say([pick(["That's theirs. Here's where to get your own.", 'Look, but buy your own.'])]);
        return;
      }
      if (isDemo) {
        toast('Demo stock', { description: 'Become a member to check out your own games: Discord or Twitch, then link Steam.' });
        say(["That's a display copy. Become a member and I'll ring up your own stuff."]);
        return;
      }
      checkout(item);
      api.current?.react(Math.random() < 0.15 ? 'happy' : 'nod-sarcastic');
      say([pick(['Due back whenever.', 'Enjoy. Or let it collect dust. Your call.', "Rung up. Don't tell anyone I helped."])]);
      setHeld(null);
      setPanel('none');
    },
    [visit, isDemo, say],
  );

  const showMe = useCallback(
    (item: StoreItem) => {
      setHeld(null);
      setPanel(item.hidden ? 'stockroom' : 'none');
      if (mode === 'game' && api.current) api.current.askFor(item);
      else setHeld({ item, via: 'shelf' });
    },
    [mode],
  );

  // easter eggs in the front of the store: a sound, a little in-world bit, and a line from SAM
  const pokes = useRef(new Map<EggId, number>());
  // the shop bell's recent rings, so SAM can tell a ring from somebody leaning on it
  const bellRings = useRef<number[]>([]);
  // carrying a box (yours or a wishlisted one): the security towers by the door notice
  useEffect(() => {
    api.current?.setCarrying(!!held || !!wish);
  }, [held, wish, api]);
  const stockroomKnocks = useRef(0);
  const [closedUp, setClosedUp] = useState(false);
  // store sound (the PA and the little sounds), shared by the top bar's button and Options
  const [muted, setMuted] = useState(radioStartsMuted);
  const [signInOpen, setSignInOpen] = useState(false);
  // outside or in (the top bar's way out says THEIR PAGE on the sidewalk, LEAVE inside)
  const [where, setWhere] = useState<Place>(startInside ? 'entering' : 'outside');
  const both = useMemo(() => (visit ? bothOwn(visit.mine, inventory) : 0), [visit, inventory]);
  const enteredAt = useRef(Date.now());
  const poke = useCallback(
    (id: EggId) => {
      const n = (pokes.current.get(id) ?? 0) + 1;
      pokes.current.set(id, n);
      const res = api.current?.poke(id);
      if (id === 'bob') return; // Bob talks for himself, in the back
      const quip = (lines: string[]) => remark(`egg:${id}`, lines);
      const shelved = inventory.counted;
      const sealed = shelved.filter((i) => !i.played).length;
      const nth = <T,>(xs: T[]) => xs[(n - 1) % xs.length];
      // someone else's store: the jokes are about their shelf, not yours
      const them = visit?.name;
      switch (id) {
        case 'door':
          sfx.bell();
          quip([nth(them ? [`Leaving? ${them}'s ${sealed} sealed games won't notice.`, "Door's that way. Their backlog isn't going anywhere.", 'Wipe your feet on the way out. Habit.'] : [`Leaving? ${sealed} sealed games say bye.`, "That bell's older than your backlog. Barely.", 'The door works both ways. Theoretically.'])]);
          break;
        case 'open-sign':
          sfx.buzz();
          if (res && res.off) {
            api.current?.react('shake-annoyed');
            say(['Great. Now we look closed.', 'It comes back. Usually.']);
          } else quip([nth(["Don't touch the sign.", "It buzzes. It's supposed to buzz."])]);
          break;
        case 'window':
          sfx.knock();
          quip([nth(them ? ["You're inside someone else's backlog. Enjoy the view.", "Don't tap the glass. Their games get nervous too.", 'Nothing out there they own either.'] : ["We're open. You're inside. It's fine.", "Don't tap the glass. The games get nervous.", 'Nothing out there you own.'])]);
          break;
        case 'ficus':
          sfx.rustle();
          quip([nth(["It's plastic. Like 'I'll play it this weekend.'", "Don't water it. Someone watered it.", "It's the only thing in here that's never been played either."])]);
          break;
        case 'baskets':
          sfx.basket();
          quip([nth(them ? ["Baskets are for members. You can hold one. Emotionally.", `${shelved.length} of ${them}'s games. That's ${Math.ceil(shelved.length / 8)} baskets, if you were wondering.`] : ['Take a basket. Fill it with stuff you won\'t play.', `${shelved.length} games. That's ${Math.ceil(shelved.length / 8)} baskets, if you were wondering.`])]);
          break;
        case 'spinner': {
          sfx.whirr();
          const quit = openBox(inventory).length;
          quip([
            nth([
              them
                ? quit
                  ? `Strategy guides. For the ${quit} ${them} quit inside an hour.`
                  : `Strategy guides. ${them} never quit anything fast enough to need one.`
                : quit
                  ? `Strategy guides. For the ${quit} you quit inside an hour.`
                  : "Strategy guides. You've never quit anything fast enough to need one.",
              "It spins. That's the whole feature.",
              "The guides are sealed too. Nobody reads the guide.",
            ]),
          ]);
          break;
        }
        case 'shop-bell': {
          sfx.bell();
          const now = performance.now();
          bellRings.current = [...bellRings.current.filter((at) => now - at < 8000), now];
          const k = bellRings.current.length;
          if (n === 1) say([them ? "That's for customers. You're... a customer. Fine. Hi." : "That's for customers. You're a member."]);
          else if (k === 3) say(['I heard it.']);
          else if (k === 5) {
            api.current?.react('sigh');
            say(["Every time that rings I think someone's here to rent something."]);
          } else if (k === 7) {
            api.current?.react('shake-annoyed');
            say(['I will take the clapper out.', "I've done it before."]);
          }
          break;
        }
        case 'snacks':
          sfx.crinkle();
          api.current?.react('sigh');
          quip([
            nth([
              "Snacks are free. The register doesn't have a button for them.",
              'Those came with the lease.',
              'Take one. Nobody counts them. I counted them once.',
              `That's ${n} snack${n === 1 ? '' : 's'}. I'm not writing it down.`,
            ]),
          ]);
          break;
        case 'camera': {
          sfx.whirr();
          const mins = Math.max(1, Math.round((Date.now() - enteredAt.current) / 60000));
          quip([nth(["Smile. It's not plugged in.", "Okay. It's plugged in.", `You've been in here ${mins} minute${mins === 1 ? '' : 's'}. It's judging. Not me.`])]);
          break;
        }
        case 'corner-tv': {
          sfx.channel();
          const ch = res && res.channel;
          const lines: Record<string, string> = {
            'NOW SHOWING': 'Leave it on three.',
            'DUST REPORT': them ? `Channel four is just about ${them} now.` : 'Channel four is just about you now.',
            SPORTS: "You're losing.",
            WEATHER: 'Dusty, with a chance of you starting something.',
            'NO SIGNAL': 'Thirteen never comes in.',
          };
          if (ch && lines[ch] && n % 2) quip([lines[ch]]);
          break;
        }
      }
    },
    [inventory, remark, say, visit],
  );

  // the TV cart, up close and with sound: the infomercial, the trailers of the games nobody opened, or our YouTube channel
  useEffect(() => {
    if (where !== 'inside') return;
    const soon = setTimeout(preloadTvCase, 6000); // after the store itself has settled
    return () => clearTimeout(soon);
  }, [where]);
  const openTv = useCallback((on: TvPanel) => {
    setHeld(null);
    api.current?.holdTv(true);
    if (on === 'tv' && !api.current?.tvNow()) api.current?.flipTv(1);
    setPanel(on);
  }, []);
  /** From one to another, already up close. */
  const switchTv = (on: TvPanel) => {
    turnKnob(1);
    openTv(on);
  };
  /** Turned off (the panel's already closing): SAM has a word the first time, for each. */
  const tvOff = useCallback(
    (was: TvPanel) => {
      api.current?.holdTv(false);
      const seen = was === 'tv' ? tvSeen : was === 'channel' ? channelSeen : tapeSeen;
      if (seen.current) return;
      seen.current = true;
      if (was === 'infomercial') say(["That's our infomercial. They told me it would only air once.", 'It aired twice.']);
      else if (was === 'channel') say(["That's our channel. We could only afford the one.", 'The knob goes all the way around. So does the channel.']);
      else say(visit ? [`Those were the ones ${visit.name} never opened. Oldest first.`] : ['Those were the ones you never opened. Oldest first.', "See one you like? It's been here the whole time."]);
    },
    [say, visit],
  );

  // someone else's store: the personal things are off, and a few spots answer for them. True: handled here.
  const visitHit = useCallback(
    (hit: NonNullable<InteriorHit>): boolean => {
      if (!visit) return false;
      const name = visit.name;
      switch (hit.kind) {
        case 'counter':
          setHeld(null);
          api.current?.react('shake-no');
          say([pick(["Store computer. It wants their password.", "That's logged in as them. Hands off."])]);
          return true;
        case 'pos':
        case 'printer':
          setHeld(null);
          api.current?.react('whatever');
          say([pick(["Printer's out of paper. For visitors.", "Receipts are for members. Their receipts are for them."])]);
          return true;
        case 'stockroom':
          if (visit.show.backlog) return false;
          setHeld(null);
          sfx.knock();
          api.current?.react('shake-no');
          say(['Staff only today.', `${name} keeps the back rooms private.`]);
          return true;
        case 'card':
          setHeld(null);
          api.current?.react('acknowledge');
          if (membership) {
            setPanel('card');
            say([pick([`That's ${name}'s card. Don't bend it.`, `Looking for ${name}? Not in. Never in. That's their card.`])]);
          } else say([`${name} hasn't picked up their card yet.`, 'It happens. Laminators are slow.']);
          return true;
        case 'bargain':
          setHeld(null);
          api.current?.react('shake-annoyed');
          say(["Bargain bin's roped off.", 'Inventory day. Every day, for visitors.']);
          return true;
        case 'clerk': {
          api.current?.react(pick(['whatever', 'look-away', 'cocky', 'sigh', 'nod-sarcastic'] as const));
          const sealed = inventory.counted.filter((i) => !i.played).length;
          say([
            pick([
              `${name} owns ${inventory.total.toLocaleString()} games. ${sealed.toLocaleString()} still sealed. I'm not judging. Out loud.`,
              "You don't work here and neither do they. We're both just standing in it.",
              "Browsing someone else's backlog. Bold.",
            ]),
          ]);
          return true;
        }
        case 'openbox':
          setHeld(null);
          setPanel('openbox');
          api.current?.react('whatever');
          say([`Open box. ${name} tried these for like four minutes.`]);
          return true;
        case 'tv':
          openTv(hit.tape ? 'infomercial' : 'tv');
          return true;
        case 'pizza':
          setHeld(null);
          setPanel('pizza');
          api.current?.pizza(true);
          playClip('carton', 0.8);
          if (!pizzaSeen.current) {
            pizzaSeen.current = true;
            say(['(intercom) That pizza was delivered in 2019.', `(intercom) Slices are what ${name} hasn't opened. Don't eat any.`]);
          }
          return true;
        default:
          return false;
      }
    },
    [openTv, visit, say, membership, inventory],
  );

  const onHit = useCallback(
    (hit: InteriorHit) => {
      if (!hit) return;
      if (hit.kind !== 'wish') setWish(null);
      if (hit.kind === 'wish') {
        setPanel('none');
        setHeld(null);
        api.current?.spotlight(null);
        setWish(hit.wish);
        const w = hit.wish;
        if (giftFor && Math.random() < 0.6)
          say([
            w.comingSoon
              ? pick(['Not out yet. You can still get it to them early.', `${giftFor.name} wants it the day it comes out.`])
              : w.price.discountPercent > 0
                ? pick([`${w.price.discountPercent}% off. ${giftFor.name} would never know.`, 'On sale. Generous and thrifty. Rare combo.'])
                : pick(['Their list. Your wallet. I just work here.', `${giftFor.name} put it on the list. I'm just saying.`, 'Gift it on Steam. We only shelve the wanting.']),
          ]);
        else if (!giftFor && Math.random() < 0.5)
          say([
            w.comingSoon
              ? pick(['Not out yet. You can look.', "That one's still a promise.", 'Display copy. The real one ships later.'])
              : w.price.discountPercent > 0
                ? pick([`${w.price.discountPercent}% off. Not that I'm saying anything.`, "On sale. I'm legally required to be thrilled."])
                : pick(["Not ours. It's Steam's. We just shelve the wanting.", 'Wanted, not owned. Classic.', "You'd have to buy that one."]),
          ]);
        return;
      }
      if (hit.kind === 'wishlist') {
        setHeld(null);
        api.current?.spotlight(null);
        if (visit && !giftFor) {
          api.current?.react('shake-no');
          say([pick(["That rack's on hold for staff.", "Wishlists are for members. Their wish is that you don't touch it."])]);
          return;
        }
        setPanel('wishlist');
        return;
      }
      if (visit && visitHit(hit)) return;
      if (hit.kind === 'delivery') {
        setHeld(null);
        if (importer.phase === 'running') say([pick([`${(importer.shelved - importer.before).toLocaleString()} down. Keep your shirt on.`, "I'm going as fast as Steam goes."])]);
        else unpack();
        return;
      }
      if (stage === 'apply' && (hit.kind === 'counter' || hit.kind === 'clerk' || hit.kind === 'card' || hit.kind === 'pos')) {
        setHeld(null);
        setPanel('apply');
        say([pick(['Sign at the bottom.', "It's one line. I believe in you."])]);
        return;
      }
      if (hit.kind === 'item') {
        setPanel('none');
        setHeld({ item: hit.item, via: 'shelf' });
        api.current?.spotlight(hit.item);
      } else if (hit.kind === 'counter') {
        setHeld(null);
        setPanel('terminal');
        api.current?.react('dismiss');
        remark('counter', ["Computer picks. I don't."]);
      } else if (hit.kind === 'kiosk') {
        // lean in, then the catalog takes over the whole window
        setHeld(null);
        setPanel('none');
        api.current?.lean('kiosk');
        api.current?.react('look-away');
        sfx.channel();
        window.setTimeout(() => setPanel('catalog'), prefersReducedMotion() ? 0 : 650);
      } else if (hit.kind === 'stockroom') {
        // knock once: SAM says no. Knock again: the door gives, and you're in the Backlog.
        setHeld(null);
        sfx.knock();
        const n = inventory.stockroom.length;
        // after closing there's no SAM to say no: the door just gives
        const knocks = closedUp ? 2 : ++stockroomKnocks.current;
        if (knocks >= 2) {
          setPanel('none');
          api.current?.react('whatever');
          if (!closedUp)
            say(
              knocks === 2
                ? ["Fine. Don't touch anything.", "And don't startle Bob. He's been back there since the grand opening."]
                : [pick(['Say hi to Bob.', 'Back again? Bob will be thrilled. Internally.', "Bring me a soda if there's one back there."])],
            );
          api.current?.enterBacklog();
        } else {
          api.current?.react('shake-no');
          if (n) {
            setPanel('stockroom');
            say([`That's the stockroom. ${n} game${n === 1 ? '' : 's'} you hid.`, "Employees only. Here's the list."]);
          } else say(['Stockroom. Employees only.', 'Nothing back there but my lunch. And Bob.']);
        }
      } else if (hit.kind === 'tv') {
        openTv(hit.tape ? 'infomercial' : 'tv');
      } else if (hit.kind === 'photo') {
        // lean in to look at the old store; going there is the player's call
        setHeld(null);
        setPanel('photo');
        api.current?.lean('photo');
        api.current?.react('nod-lengthy');
        remark('photo', ["That's our first location.", 'We used to be a website. It still works, if you want to go look.']);
      } else if (hit.kind === 'backlog-exit' || hit.kind === 'emergency-exit') {
        api.current?.door(hit.kind);
      } else if (hit.kind === 'hall-door') {
        api.current?.leaveBacklog();
      } else if (hit.kind === 'front-exit') {
        api.current?.exitToFront();
      } else if (hit.kind === 'arcade') {
        // lean in to the cabinet, then its screen takes over (like the kiosk)
        setHeld(null);
        setPanel('none');
        api.current?.lean(hit.which === 'dust' ? 'arcade-dust' : 'arcade-clean');
        sfx.drawer(); // the coin going in
        remark(`arcade-${hit.which}`, [
          hit.which === 'dust'
            ? pick(["That one's rigged. Highest score wins, and the score is how much you haven't played.", 'Dust Dynasty. Bob says he holds the record. Bob is not on the board.', visit ? `It costs a quarter. ${visit.name} has ${inventory.counted.filter((i) => !i.played).length} games they haven't opened. Go ahead.` : `It costs a quarter. You've got ${inventory.counted.filter((i) => !i.played).length} games you haven't opened. Go ahead.`])
            : pick(['Clean Sweep. Somebody plays their games. Weird.', "The clean one. Nobody plays it. That's kind of the joke.", 'High score is a clean shelf. Good luck.']),
        ]);
        window.setTimeout(() => setPanel(hit.which === 'dust' ? 'arcade-dust' : 'arcade-clean'), prefersReducedMotion() ? 0 : 650);
      } else if (hit.kind === 'pizza') {
        // the lid goes up, then you lean over the box: the pie chart takes over
        setHeld(null);
        setPanel('pizza');
        api.current?.pizza(true);
        playClip('carton', 0.8);
        if (!pizzaSeen.current) {
          pizzaSeen.current = true;
          say(['(intercom) That pizza was delivered in 2019.', "(intercom) Slices are what you haven't opened. Bob says it's his. It's yours."]);
        }
      } else if (hit.kind === 'pizza-slice') {
        pickSlice(hit.slice);
      } else if (hit.kind === 'fortune') {
        // first click: a quarter goes in and she reads; once the card's printed, a click pulls it
        fortuneAct.current = hit.act ?? null;
        const step = hit.act?.();
        if (step === 'pull') {
          setHeld(null);
          fortuneDraws.current += 1;
          setPanel('fortune');
          // SAM's aside waits until the reading's over, so it doesn't talk over Madame Poussière
          if (!fortuneSeen.current) {
            fortuneSeen.current = true;
            say(['(intercom, faintly) Oh no. Not Madame Poussière.', '(intercom, faintly) She charged Bob fifty cents once.']);
          }
        }
      } else if (hit.kind === 'lib-sam' || hit.kind === 'lib-book' || hit.kind === 'lib-directory') {
        // the Great Unplayed Library: SAM at the desk, a spine off the shelf, the directory board
        const lib = api.current?.library();
        if (!lib?.ready) return;
        setHeld(null);
        if (hit.kind === 'lib-sam') talkToLibrarian();
        else if (hit.kind === 'lib-book') {
          playClip('book', 1.4);
          lib.glow(hit.pos);
          setLibCard({ pos: hit.pos, here: true }); // you're at the shelf: nowhere to walk to
          setPanel('libcard');
        } else setPanel('libdir');
      } else if (hit.kind === 'telescope') {
        setHeld(null);
        sfx.knock();
        setPanel('galaxy');
      } else if (hit.kind === 'note') {
        hit.act?.();
        const heard = clickSound(hit.label);
        if (heard) playClip(heard);
        if ('read' in hit && hit.read) {
          setHeld(null);
          setReading(hit.read);
          setPanel('read');
        }
        remark(hit.label, hit.lines);
      } else if (hit.kind === 'bargain') {
        setHeld(null);
        const n = sales.items.length;
        if (!sales.available) say(['Bargain bin. Mostly dust and one cracked case.']);
        else if (!n) say(["Nothing you own is on sale. Congrats, I guess."]);
        if (sales.available) api.current?.react('cocky');
        else {
          setPanel('bargains');
          const top = sales.items[0];
          remark('bargain', [
            `${n} game${n === 1 ? '' : 's'} you own ${n === 1 ? 'is' : 'are'} on sale right now.`,
            `${top.item.title} is ${top.sale.discountPercent}% off today. Don't look it up.`,
          ]);
        }
      } else if (hit.kind === 'overdue') {
        setHeld(null);
        const late = overdue(inventory);
        api.current?.react('shake-annoyed');
        if (!late.length) say(['No late fees. Don\'t ask how we stay open.']);
        else {
          setPanel('overdue');
          const first = late[0];
          remark('overdue', [
            `${first.title}. Checked out ${new Date(first.lastPlayed!).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}. Still not back.`,
            visit ? `No fees. We just think about ${visit.name}.` : "No fees. We just think about you. Play one and its slip comes down.",
          ]);
        }
      } else if (hit.kind === 'openbox') {
        setHeld(null);
        setPanel('openbox');
        api.current?.react('whatever');
        remark('openbox', ['Open box. You tried these for like four minutes.', 'Like new. Give one a real shot.']);
      } else if (hit.kind === 'card') {
        setHeld(null);
        setPanel('card');
        api.current?.react('acknowledge');
        remark('card', [pick(["Here. Your card. Don't lose it.", 'Same card. Still warm.', 'Your card. It says a lot about you. Mostly bad.'])]);
      } else if (hit.kind === 'lights') {
        sfx.knock();
        setClosedUp((c) => {
          const next = !c;
          api.current?.setClosed(next);
          say(next ? ["Closing up. Take your time.", 'Lock up when you leave.'] : ["We're open. Ugh."]);
          return next;
        });
        setPanel('none');
        setHeld(null);
      } else if (hit.kind === 'grade') {
        setHeld(null);
        setPanel('dust');
        const g = dustGrade(inventory);
        remark('grade', [g.grade === 'A' ? 'An A. Suspicious.' : g.grade === 'F' ? 'An F. The inspector cried a little.' : `A ${g.grade}. The inspector's coming back.`]);
      } else if (hit.kind === 'pos' || hit.kind === 'printer') {
        setHeld(null);
        setPanel('receipt');
        api.current?.printReceipt();
        if (hit.kind === 'printer') sfx.whirr();
        else sfx.drawer();
        api.current?.react('cocky');
        remark(
          hit.kind,
          hit.kind === 'printer'
            ? ['Printing your lifetime backlog audit.', 'Green-bar paper. The good stuff.']
            : ['Printing your lifetime receipt.', "Don't read it in public."],
        );
      } else if (hit.kind === 'egg') {
        poke(hit.egg);
      } else if (hit.kind === 'clerk') {
        api.current?.react(pick(['whatever', 'look-away', 'cocky', 'sigh', 'nod-sarcastic'] as const));
        const unplayed = inventory.counted.filter((i) => !i.played).length;
        say([
          pick([
            `You own ${inventory.total.toLocaleString()} games. ${unplayed.toLocaleString()} still sealed. I'm not judging. Out loud.`,
            'Due date is whenever. Late fees are emotional.',
            'If you need help, the computer is right there.',
            "Can I help you? That wasn't a question.",
          ]),
        ]);
      }
    },
    [openTv, inventory, remark, say, sales, poke, pickSlice, closedUp, stage, importer.phase, importer.shelved, importer.before, unpack, visit, visitHit, giftFor],
  );


  // anything else taking over the screen (Ask SAM, a held box, Esc) stands you back up from the pizza
  useEffect(() => {
    if (panel !== 'pizza') api.current?.pizza(false);
  }, [panel]);

  /** In the library, SAM is the librarian: Ask SAM (X, or the button) opens her conversation there. False elsewhere. */
  function talkToLibrarian(): boolean {
    const lib = api.current?.library();
    if (!lib?.ready || !lib.inside) return false;
    setHeld(null);
    lib.talking(true);
    lib.onWalkAway = () => setPanel((p) => (p === 'libtalk' ? 'none' : p));
    setPanel('libtalk');
    return true;
  }

  // Escape closes whatever is open; with nothing open (and the store open), it opens Options
  const escState = useRef({ panel, held, wish, closedUp, signInOpen });
  escState.current = { panel, held, wish, closedUp, signInOpen };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const now = escState.current;
      // that Esc belongs to someone else's dialog (the sign-in one): not ours to act on
      const from = e.target as HTMLElement | null;
      if (now.signInOpen || (from?.closest?.('[role="dialog"]') && !from.closest('[data-store-panels]'))) return;
      if (now.panel === 'none' && !now.held && !now.wish && !now.closedUp) {
        setPanel('options');
        return;
      }
      setClosedUp((c) => {
        if (c) api.current?.setClosed(false);
        return false;
      });
      if (onBigTv(now.panel)) tvOff(now.panel);
      // the kiosk catalog uses Escape to go back a screen, and logs itself off
      setPanel((p) => {
        if (p === 'photo') api.current?.lean(null);
        if (p === 'pizza') api.current?.pizza(false);
        if (p === 'arcade-dust' || p === 'arcade-clean') api.current?.lean(null);
        if (p === 'libtalk') api.current?.library()?.talking(false);
        if (p === 'libcard') api.current?.library()?.glow(null);
        return p === 'catalog' ? p : 'none';
      });
      setHeld((h) => {
        if (h) api.current?.spotlight(null);
        return null;
      });
      setWish(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tvOff]);

  const hold = useCallback((item: StoreItem, via: Held['via']) => {
    setPanel('none');
    setWish(null);
    setHeld({ item, via });
  }, []);

  // a visit: SAM names one of their sealed games for you to tell them about (players' favorites first, no repeats)
  const pickedForThem = useRef(new Set<number>());
  const pickForThem = useCallback(() => {
    if (!visit) return;
    const pool = hiddenGems(inventory, 12).filter((i) => !i.played);
    const fresh = pool.filter((i) => !pickedForThem.current.has(i.appId));
    if (!fresh.length) pickedForThem.current.clear();
    const choice = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
    setPanel('none');
    setWish(null);
    if (!choice) {
      say([`${visit.name} has played everything. I'm as surprised as you are.`]);
      return;
    }
    pickedForThem.current.add(choice.appId);
    api.current?.react(pick(['cocky', 'nod-sarcastic', 'acknowledge'] as const));
    say([pick([`${choice.title}. Still sealed.`, `${choice.title}. Never opened.`, `${choice.title}. Been sitting there a while.`]), pick([`Tell ${visit.name} SAM said so.`, `Tell ${visit.name} I picked it. They'll listen. They won't.`, `If ${visit.name} asks, it was your idea.`])]);
    setHeld({ item: choice, via: 'pick' });
  }, [visit, inventory, say]);
  const placard = useMemo(() => (visit ? { name: visit.name, number: visit.card?.number ?? null, since: visit.card?.since ?? null } : undefined), [visit]);
  const onPlacard = useCallback(() => {
    if (!visit) return;
    if (membership) {
      setPanel('card');
      say([`${visit.name}. Member since ${visit.card?.since ?? 'a while'}.`, "Put it back when you're done."]);
    } else say([`${visit.name} hasn't picked up their card yet.`]);
  }, [visit, membership, say]);

  const closeHeld = () => {
    setHeld(null);
    api.current?.spotlight(null);
  };

  return (
    <div className={`relative h-[100dvh] w-full bg-[#0d0b1e] ${mode === 'lite' ? 'overflow-y-auto' : 'overflow-hidden'}`}>
      {mode === 'game' ? (
        <GameCanvas
          inventory={inventory}
          ready={status === 'ready' || status === 'empty'}
          startInside={startInside}
          phase={phase}
          onSay={say}
          onHit={onHit}
          apiRef={api}
          inputBlocked={panel === 'ask' || panel === 'read' || onBigTv(panel) || panel === 'catalog' || panel === 'arcade-dust' || panel === 'arcade-clean' || panel === 'options' || panel === 'apply' || panel === 'delivery'}
          overlay={panel === 'catalog' ? 'catalog' : panel === 'pizza' ? 'pizza' : panel !== 'none' || held || wish ? 'panel' : 'none'}
          highScores={highScores}
          libraryStats={libraryStats}
          skyFound={skyFound}
          closed={closedUp}
          onClassic={onClassic}
          signedIn={!!user || !!fixture}
          onSignIn={() => setSignInOpen(true)}
          signInOpen={signInOpen}
          onSignInClose={() => setSignInOpen(false)}
          delivery={stage === 'delivery' ? memberName : null}
          onEntered={onEntered}
          visitName={visit?.name}
          onPlace={setWhere}
          placard={placard}
          onPlacard={onPlacard}
          visitorBacklog={visit ? visit.show.backlog : undefined}
          visitorGift={giftFor ? giftFor.name : undefined}
          visitorMine={visit ? visit.mine : undefined}
          onPickForThem={visit ? pickForThem : undefined}
          backlogOpen={backlogOpen}
          muted={muted}
          onMuted={setMuted}
          behindTv={onBigTv(panel)}
          onOptions={() => setPanel('options')}
          onPanel={(p) => {
            if (p === 'ask' && talkToLibrarian()) return;
            if (visit && p === 'terminal') pickForThem();
            else setPanel(p);
          }}
          sales={sales}
          wishlist={wishlist}
          membership={membership}
          steamSince={guest || isDemo ? null : (fixture?.member?.steamSince ?? profile?.steam_created_at ?? null)}
          status={status}
          retry={stock.refetch}
        />
      ) : (
        <StoreLite inventory={inventory} sales={sales} onHold={hold} />
      )}

      {/* top bar */}
      <div data-hud className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
        <div className="pointer-events-auto flex items-center gap-2">
          {visit && (
            <button onClick={visit.onLeave} className="border-2 border-black bg-[#f6f3ea] px-2 py-0.5 font-vt text-lg uppercase leading-none text-black shadow-[3px_3px_0_#000] hover:bg-unplayed-amber">
              {where === 'outside' ? '◀ Their page' : `◀ Leave ${possessive(visit.name)} store`}
            </button>
          )}
          {visit && both > 0 && where !== 'outside' && (
            <span className="border-2 border-black bg-unplayed-mint px-1.5 py-1 font-pixel text-[8px] leading-none text-black shadow-[2px_2px_0_#000]">YOU BOTH OWN {both.toLocaleString()}</span>
          )}
          {onClassic && (
            <button onClick={onClassic} className="border-2 border-black bg-[#f6f3ea] px-2 py-0.5 font-vt text-lg uppercase leading-none text-black shadow-[3px_3px_0_#000] hover:bg-unplayed-amber">
              {user ? '◀ Classic site' : '◀ Back'}
            </button>
          )}
          {onExit && !onClassic && (
            <button onClick={onExit} className="border-2 border-black bg-[#f6f3ea] px-2 py-0.5 font-vt text-lg uppercase leading-none text-black shadow-[3px_3px_0_#000] hover:bg-unplayed-amber">
              ◀ Leave
            </button>
          )}
          {isDemo && <span className="border border-dashed border-unplayed-amber bg-black/60 px-1.5 py-0.5 font-mono text-[10px] uppercase text-unplayed-amber">Demo stock</span>}
          {canGame && !forcedMode && (
            <div role="group" aria-label="Store mode" className="pointer-events-auto flex border-2 border-black font-vt text-lg uppercase leading-none shadow-[3px_3px_0_#000]">
              {(['game', 'lite'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    setMode(m);
                    setPanel('none');
                  }}
                  aria-pressed={mode === m}
                  className={`px-2 py-0.5 ${mode === m ? 'bg-unplayed-mint text-black' : 'bg-[#1b1c22] text-[#f6f3ea] hover:bg-black'}`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {importer.phase === 'running' && !importer.quiet && mode === 'game' && (
        <UnpackingHud shelved={importer.shelved - importer.before} total={importer.total !== null ? importer.total - importer.before : null} />
      )}

      {/* panels */}
      {/* on phones the bottom bar wraps to two rows: panels (and SAM) sit above both */}
      <div data-store-panels className="pointer-events-none fixed inset-x-0 bottom-32 flex flex-col items-center gap-3 px-3 sm:bottom-16 sm:items-end sm:pr-6">
        {panel === 'catalog' && (
          <Catalog
            inventory={inventory}
            checkoutLabel={visit ? 'STEAM PAGE' : undefined}
            onCheckout={(item) => {
              api.current?.lean(null);
              doCheckout(item);
            }}
            onShowMe={(item) => {
              api.current?.lean(null);
              setPanel('none');
              showMe(item);
            }}
            onClose={() => {
              api.current?.lean(null);
              setPanel('none');
              say(['Find anything? No? Cool.']);
            }}
          />
        )}
        {panel === 'options' && (
          <OptionsMenu
            onClose={() => setPanel('none')}
            onClassic={onClassic}
            muted={muted}
            onMuted={setMuted}
            ambience={backlogOpen}
            arcade={arcade}
            signedIn={!!user || !!fixture}
            steam={steamLinked && !stage && !guest ? { lastSync: sim ? new Date().toISOString() : (profile?.last_sync ?? null), busy: importer.phase === 'running', onSync: sync } : undefined}
            onSignIn={() => {
              setPanel('none');
              setSignInOpen(true);
            }}
          />
        )}
        {(panel === 'arcade-dust' || panel === 'arcade-clean') && (
          <ArcadeCabinet
            which={panel === 'arcade-dust' ? 'dust' : 'clean'}
            data={arcade}
            onClose={() => {
              api.current?.lean(null);
              setPanel('none');
            }}
          />
        )}
        {panel === 'pizza' && (
          <PizzaChart
            inventory={inventory}
            anchors={pizzaAnchors}
            onSlice={pickSlice}
            onPoint={(slice) => api.current?.pointSlice(slice)}
            onClose={() => {
              api.current?.pizza(false);
              setPanel('none');
            }}
          />
        )}
        {panel === 'card' && membership && (
          <MembershipCard
            membership={membership}
            // your own card only, and only while your page is public (a private store's doors are locked)
            storeUrl={!visit && user && membership.profileUrl && isVisitEnabled() ? storeShareUrl(user.id) : null}
            onStoreCopied={() => {
              api.current?.react('whatever');
              say(['Fine. Send them over.', "I'm not cleaning up first."]);
            }}
            onClose={() => setPanel('none')}
          />
        )}
        {panel === 'apply' && (
          <MembershipApplication
            name={memberName}
            linking={linking}
            onSign={signWithSteam}
            onClose={() => {
              setPanel('none');
              say(['Take your time. The shelves will wait. They have practice.']);
            }}
          />
        )}
        {panel === 'delivery' && (importer.phase === 'empty' || importer.phase === 'late' || importer.phase === 'error') && (
          <DeliveryProblem
            kind={importer.phase}
            shelved={importer.shelved - importer.before}
            total={importer.total !== null ? importer.total - importer.before : null}
            message={importer.error}
            onRetry={() => {
              importer.reset();
              unpack();
            }}
            onClose={() => {
              setPanel('none');
              importer.reset();
            }}
          />
        )}
        {panel === 'fortune' && (
          <FortuneCard
            inventory={inventory}
            draw={fortuneDraws.current - 1}
            onPick={(item) => {
              setPanel('none');
              setHeld({ item, via: 'shelf' });
              if (!fortunePicked.current) {
                fortunePicked.current = true;
                say([`(intercom, faintly) Madame Poussière picked ${item.title}?`, '(intercom, faintly) Better listen to her. She gets weird if you ignore it.']);
              }
            }}
            onAgain={() => {
              // another quarter: back to the cabinet for a new reading
              setPanel('none');
              fortuneAct.current?.();
            }}
            onClose={() => setPanel('none')}
          />
        )}
        {panel === 'libcard' && libCard && api.current?.library() && (
          <LibraryCard
            lib={api.current.library()!}
            pos={libCard.pos}
            here={libCard.here}
            onClose={() => {
              api.current?.library()?.glow(null);
              setPanel('none');
            }}
            onWalk={() => {
              setPanel('none');
              api.current?.library()?.walkTo(libCard.pos, () => {
                setLibCard({ pos: libCard.pos, here: true });
                setPanel('libcard');
              });
            }}
            onFetch={() => {
              setPanel('none');
              api.current?.library()?.fetch(libCard.pos, () => {
                setLibCard({ pos: libCard.pos, here: true });
                setPanel('libcard');
              });
            }}
          />
        )}
        {panel === 'libdir' && api.current?.library() && (
          <LibraryDirectory
            lib={api.current.library()!}
            onClose={() => setPanel('none')}
            onGo={(pos, name) => {
              setPanel('none');
              const lib = api.current?.library();
              lib?.glow(pos);
              lib?.walkTo(pos, () => say([`The start of ${name}. Everything after this, A to Z.`]));
            }}
          />
        )}
        {panel === 'galaxy' && (
          <GalaxyView
            inventory={inventory}
            skyKey={skyKey}
            onClose={() => setPanel('none')}
            onPick={(item) => {
              setPanel('none');
              setHeld({ item, via: 'shelf' });
              say([`(intercom, faintly) ${item.title}. You found it in the sky?`, item.played ? `(intercom, faintly) ${visit ? `${visit.name} played` : 'You played'} that one. It still counts as a star.` : '(intercom, faintly) Still sealed. Even up there.']);
            }}
          />
        )}
        {panel === 'tv' && (
          <TrailerPlayer
            now={tvNow}
            onFlip={tvFlip}
            startMuted={muted}
            onFind={(item) => {
              tvSeen.current = true; // SAM's about to talk about the game instead
              tvOff('tv');
              setPanel('none');
              showMe(item);
            }}
            onInfomercial={() => switchTv('infomercial')}
            onChannel={() => switchTv('channel')}
            onClose={() => {
              tvOff('tv');
              setPanel('none');
            }}
          />
        )}
        {panel === 'infomercial' && (
          <InfomercialPlayer
            onTrailers={api.current?.tvHasGames() ? () => switchTv('tv') : undefined}
            onChannel={() => switchTv('channel')}
            onClose={() => {
              tvOff('infomercial');
              setPanel('none');
            }}
          />
        )}
        {panel === 'channel' && (
          <ChannelPlayer
            startMuted={muted}
            onTrailers={api.current?.tvHasGames() ? () => switchTv('tv') : undefined}
            onInfomercial={() => switchTv('infomercial')}
            onClose={() => {
              tvOff('channel');
              setPanel('none');
            }}
          />
        )}
        {panel === 'photo' && (
          <div className="pointer-events-auto w-full max-w-sm border-[3px] border-black bg-[#f2eedd] p-4 font-mono text-[#1b1c22] shadow-[6px_6px_0_#000]">
            <p className="text-[10px] font-bold tracking-widest text-[#8a6a1c]">OUR FIRST LOCATION</p>
            <p className="mt-1 text-sm">Unplayed v1, the site before the store. A time capsule: look around, nothing there saves.</p>
            <div className="mt-3 flex gap-2">
              <a
                href={`${import.meta.env.BASE_URL}v1/index.html`}
                target="_blank"
                rel="noopener"
                className="flex-1 border-[3px] border-black bg-[#a3f7bf] px-3 py-2 text-center text-sm font-bold shadow-[3px_3px_0_#000]"
                onClick={() => say(['Wipe your feet.'])}
              >
                Visit the old store ▸
              </a>
              <button
                className="border-[3px] border-black px-3 py-2 text-sm font-bold"
                onClick={() => {
                  api.current?.lean(null);
                  setPanel('none');
                }}
              >
                Back
              </button>
            </div>
          </div>
        )}
        {panel === 'dust' && <DustReport grade={dustGrade(inventory)} onShowMe={(item) => { setPanel('none'); showMe(item); }} onClose={() => setPanel('none')} />}
        {panel === 'receipt' && <Receipt inventory={inventory} onClose={() => setPanel('none')} />}
        {panel === 'terminal' && <Terminal inventory={inventory} onCheckout={doCheckout} onShowMe={showMe} onClose={() => setPanel('none')} />}
        {panel === 'ask' && (
          <AskSam
            inventory={inventory}
            colorFor={colorFor}
            onChoose={(item) => {
              setPanel('none');
              if (mode === 'game') setHeld({ item, via: 'search' });
              else hold(item, 'search');
            }}
            onClose={() => setPanel('none')}
          />
        )}
        {panel === 'stockroom' && (
          <GameList
            title="Stockroom"
            note="Games you hid. Still yours."
            items={inventory.stockroom}
            colorFor={colorFor}
            onChoose={(item) => hold(item, 'shelf')}
            onClose={() => setPanel('none')}
          />
        )}
        {panel === 'bargains' && (
          <GameList
            title="Bargain bin"
            note={`Games you own, on sale on Steam right now (US prices).${sales.complete ? '' : ' Still checking the rest of your library…'}`}
            items={sales.items.map((d) => d.item)}
            colorFor={colorFor}
            badgeFor={(item) => {
              const d = sales.byAppId.get(item.appId);
              return d ? `-${d.discountPercent}%` : undefined;
            }}
            onChoose={(item) => hold(item, 'shelf')}
            onClose={() => setPanel('none')}
          />
        )}
        {panel === 'overdue' && (
          <GameList
            title="Overdue"
            note="Started, then not touched in 6+ months. Play one to clear its slip."
            items={overdue(inventory)}
            colorFor={colorFor}
            badgeFor={(item) => (item.lastPlayed ? overdueFor(item.lastPlayed) : undefined)}
            onChoose={(item) => hold(item, 'shelf')}
            onClose={() => setPanel('none')}
          />
        )}
        {panel === 'openbox' && (
          <GameList
            title="Open box"
            note="Opened, then put down within the hour. Like new."
            items={openBox(inventory)}
            colorFor={colorFor}
            badgeFor={(item) => `${item.playtimeMinutes} MIN`}
            onChoose={(item) => hold(item, 'shelf')}
            onClose={() => setPanel('none')}
          />
        )}
        {panel === 'read' && reading && <ReadPanel read={reading} onClose={() => setPanel('none')} />}
        {panel === 'wishlist' && (
          <WishlistPanel
            out={giftFor ? topOfList(wishlist.out) : wishlist.out}
            soon={wishlist.soon}
            total={wishlist.total}
            gift={giftFor ? { name: giftFor.name, steamId: giftFor.steamId } : undefined}
            onChoose={(w) => {
              setPanel('none');
              setWish(w);
            }}
            onClose={() => setPanel('none')}
          />
        )}
        {wish && <WishBack wish={wish} gift={giftFor?.name} onClose={() => setWish(null)} />}
        {held && (
          <BoxBack
            sale={sales.byAppId.get(held.item.appId)}
            currency={sales.currency}
            item={held.item}
            color={colorFor(held.item.genre)}
            onCheckout={doCheckout}
            onClose={closeHeld}
            onShowMe={mode === 'game' && held.via !== 'shelf' && !held.item.hidden ? showMe : undefined}
            guest={visit ? { playtime: visit.show.playtime, worth: visit.show.worth, mine: visit.mine ? (visit.mine.get(held.item.appId) ?? null) : undefined } : undefined}
          />
        )}
      </div>

      <AuthModal open={signInOpen} onOpenChange={setSignInOpen} />

      {/* SAM, Bob, Madame and the worm talk at the bottom center, above the jump bar and the controls (ui/talkSpot).
          The library's conversation sits where her bubble always does (the bubble itself is hidden meanwhile). */}
      {panel === 'libtalk' && api.current?.library() ? (
        <div className={`pointer-events-none fixed ${TALK_SPOT.nothing}`}>
          <LibraryTalk
            lib={api.current.library()!}
            onClose={() => {
              api.current?.library()?.talking(false);
              setPanel((p) => (p === 'libtalk' ? 'none' : p));
            }}
            onCard={(pos, here) => {
              api.current?.library()?.talking(false);
              setLibCard({ pos, here });
              setPanel('libcard');
            }}
            onDirectory={() => setPanel('libdir')}
            onMine={() => {
              api.current?.library()?.talking(false);
              setPanel('ask');
            }}
          />
        </div>
      ) : null}
      {/* Always mounted, hidden while the library's conversation or the big TV is up: mounting it again would replay whoever spoke last
          (closing SAM's prompts at the library desk replayed Bob's check-in line from the lobby). */}
      <div data-talk className={`pointer-events-none fixed ${panel === 'libtalk' || onBigTv(panel) ? 'hidden' : TALK_SPOT[talkOver(panel, !!(held || wish), mode === 'game' && where === 'outside')]}`}>
        <SpeechBubble lines={speech.lines} nonce={speech.nonce} who={speech.who} />
      </div>
    </div>
  );
}

/** What the cursor (or the controller's reticle) is over, for the label at the top of the screen. */
const hitLabel = (h: InteriorHit, guestName?: string): string | null =>
  h?.kind === 'item' ? h.item.title : h?.kind === 'wish' ? h.wish.title : h?.kind === 'wishlist' ? 'The list' : h?.kind === 'counter' ? 'Counter' : h?.kind === 'kiosk' ? 'Catalog kiosk' : h?.kind === 'stockroom' ? 'Employees only' : h?.kind === 'clerk' ? 'SAM' : h?.kind === 'bargain' ? 'Bargain bin' : h?.kind === 'overdue' ? 'Overdue notices' : h?.kind === 'openbox' ? 'Open box' : h?.kind === 'pos' ? 'Register' : h?.kind === 'printer' ? 'Dot-matrix printer' : h?.kind === 'grade' ? 'Dust grade' : h?.kind === 'lights' ? 'Light switch' : h?.kind === 'card' ? (guestName ? `${possessive(guestName)} card` : 'Your membership card') : h?.kind === 'photo' ? 'Our first location' : h?.kind === 'tv' ? (h.tape ? 'Watch the infomercial' : 'Watch trailers') : h?.kind === 'backlog-exit' ? 'Exit' : h?.kind === 'emergency-exit' ? 'Emergency exit' : h?.kind === 'hall-door' ? 'Sales floor' : h?.kind === 'note' ? h.label : h?.kind === 'pizza' ? 'Pizza box' : h?.kind === 'fortune' ? 'Madame Poussière' : h?.kind === 'delivery' ? 'Your delivery' : h?.kind === 'arcade' ? (h.which === 'dust' ? 'Dust Dynasty' : 'Clean Sweep') : h?.kind === 'telescope' ? 'Coin-op viewer' : h?.kind === 'front-exit' ? 'Exit' : h?.kind === 'egg' ? EGG_LABELS[h.egg] : h?.kind === 'lib-book' ? h.label : h?.kind === 'lib-sam' ? 'SAM' : h?.kind === 'lib-directory' ? 'Directory' : null;

/** The middle of the screen (the reticle), in the pointer's -1..1 coordinates. */
const CENTER = new THREE.Vector2(0, 0);
/** How far round the pointer a click looks for something small, and at how many points. */
const NEAR_PX = 14;
const NEAR_RING = 8;

const VIEWS: Array<[ViewName, string]> = [
  ['entrance', 'Entrance'],
  ['counter', 'Counter'],
  ['aisles', 'Aisles'],
  ['back', 'Back'],
];

function GameCanvas({
  inventory,
  ready,
  startInside,
  phase,
  onSay,
  onHit,
  apiRef,
  inputBlocked,
  overlay,
  onPanel,
  sales,
  wishlist,
  membership,
  steamSince,
  status,
  retry,
  highScores,
  libraryStats,
  skyFound,
  closed,
  onClassic,
  signedIn,
  onSignIn,
  signInOpen,
  onSignInClose,
  muted,
  behindTv,
  onMuted,
  onOptions,
  delivery,
  onEntered,
  visitName,
  onPlace,
  placard,
  onPlacard,
  visitorBacklog,
  visitorGift,
  visitorMine,
  onPickForThem,
  backlogOpen,
}: {
  /** Whether the EMERGENCY EXIT opens onto the Backlog (StoreExperienceProps.backlogOpen). */
  backlogOpen: boolean;
  /** A visit: their name in the right-hand window outside, and what clicking it does. */
  placard?: { name: string; number: string | null; since: string | null };
  onPlacard?: () => void;
  /** A visit: whether their Backlog rooms are open (the interior's visitor signs). */
  visitorBacklog?: boolean;
  /** A visit with their Gift list on: their name on the rack (WISHLISTS becomes <NAME>'S GIFT LIST). */
  visitorGift?: string;
  /** A visit: the visitor's own games (signed in), so the library's "you own" means them, not the host. */
  visitorMine?: Map<number, number> | null;
  /** A visit: PICK ONE FOR THEM, where PICK FOR ME would be. */
  onPickForThem?: () => void;
  /** Someone else's store: whose (the storefront's words, the card's label, no PICK FOR ME). */
  visitName?: string;
  /** Tells the top bar whether you're on the sidewalk or inside. */
  onPlace?: (p: Place) => void;
  /** A new member's delivery inside the door (the name on the shipping label), until it's unpacked. */
  delivery: string | null;
  /** Walked in: a new member's visit has its own greeting (true when it said something). */
  onEntered: () => boolean;
  signedIn: boolean;
  /** The storefront's Become a member: sign in (Discord or Twitch), then the counter. */
  onSignIn: () => void;
  /** The sign-in dialog is up: the controller leaves the store alone (B or Start closes it). */
  signInOpen: boolean;
  onSignInClose: () => void;
  muted: boolean;
  onMuted: (m: boolean) => void;
  /** The big TV fills the window: the store stops drawing behind it, and its music waits. */
  behindTv: boolean;
  onOptions: () => void;
  libraryStats: LibraryStats;
  /** The planetarium's constellations: the ones found so far, and how many there are. */
  skyFound: { found: FoundFigure[]; total: number };
  onClassic?: () => void;
  highScores: AttractTables;
  closed: boolean;
  inventory: Inventory;
  ready: boolean;
  startInside: boolean;
  phase: Phase | 'auto';
  onSay: (lines: string[]) => void;
  onHit: (hit: InteriorHit) => void;
  apiRef: React.MutableRefObject<InteriorStage | null>;
  inputBlocked: boolean;
  /** What's open over the store: the kiosk catalog, some other panel or held box, or nothing. */
  /** 'pizza' clears the bottom of the screen too: the slices' labels go down there. */
  overlay: 'none' | 'catalog' | 'pizza' | 'panel';
  onPanel: (p: Panel) => void;
  sales: StoreSales;
  wishlist: StoreWishlist;
  /** The member's card, for the stand on the counter. */
  membership: Membership | null;
  /** When the player's Steam account was made, if we know. */
  steamSince: string | null;
  status: string;
  retry: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<PixelRenderer | null>(null);
  const exteriorRef = useRef<ExteriorStage | null>(null);
  const [place, setPlace] = useState<Place>(startInside ? 'entering' : 'outside');
  useEffect(() => onPlace?.(place), [place, onPlace]);
  const [fade, setFade] = useState(false);
  const [blink, setBlink] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  // touch screens get no WASD line, so a short how-to shows for the first seconds inside
  const [touchHint, setTouchHint] = useState(false);
  useEffect(() => {
    if (place !== 'inside' || typeof matchMedia === 'undefined' || !matchMedia('(pointer: coarse)').matches) return;
    setTouchHint(true);
    const id = window.setTimeout(() => setTouchHint(false), 10_000);
    return () => window.clearTimeout(id);
  }, [place]);
  const [view, setView] = useState<string>('entrance');
  // where you are (the sales floor, the back hall, the Backlog): the jump bar shows that area's stops
  const [area, setArea] = useState<'floor' | BackArea>('floor');
  // arrange mode (Sam lays out the Backlog rooms; owner-only, the host turns it on): its session while it's open
  const arrangeRef = useRef<{ stop(): void } | null>(null);
  // mouse look (engine/mouseLook): moving the mouse turns the view, and a click uses what the dot's on. Anything over
  // the store gets the cursor back, and closing it takes the mouse again if that's how you were looking around
  const mouseRef = useRef<MouseLook | null>(null);
  const [hold, setHold] = useState<MouseHold>('free');
  // whether that's how they're getting around (they've clicked in, whatever has the cursor just now)
  const mouseLooking = useRef(false);
  const leanUntil = useRef(0);
  const turnView = useCallback(
    ([dx, dy]: [number, number]) => {
      if (performance.now() >= leanUntil.current) apiRef.current?.look(dx, dy);
    },
    [apiRef],
  );
  const [arrangeOn, setArrangeOn] = useState(false);
  const startArrangeMode = async () => {
    const target = apiRef.current?.arrangeTarget();
    const canvas = canvasRef.current;
    const r = rendererRef.current;
    if (!target || !canvas || !r || arrangeRef.current) return;
    mouseLooking.current = false;
    mouseRef.current?.drop(); // arranging needs the cursor
    const { startArrange } = await import('./scene/arrange/arrange');
    setHover(null);
    arrangeRef.current = startArrange({
      canvas,
      renderer: r.renderer,
      target,
      onExit: () => {
        arrangeRef.current = null;
        setArrangeOn(false);
      },
    });
    setArrangeOn(true);
  };
  useEffect(() => () => arrangeRef.current?.stop(), []);
  // layouts the host kept newer than the repo's (the hosted preview's saves): on the rooms as you walk in
  const layoutsFor = useRef(new WeakSet<object>());
  useEffect(() => {
    const host = arrangeHost();
    const target = area === 'backlog' ? apiRef.current?.arrangeTarget() : null;
    if (!target || !host.enabled || !host.load || layoutsFor.current.has(target.backlog)) return;
    layoutsFor.current.add(target.backlog);
    // (by name: asking the Backlog for its rooms would build all six on the spot)
    WHY_ROOMS.forEach(({ id }) =>
      host.load!(id).then((layout) => {
        if (layout) void target.backlog.applyLayout(id, layout);
      }),
    );
  }, [area, apiRef]);
  // keyboard aim: walking with the keys (or pressing E) shows the reticle and labels what's in the middle of the
  // screen, so E can use it; moving the mouse goes back to pointing with the cursor
  const [keyAim, setKeyAim] = useState(false);
  // the store PA: CC0 muzak through a ceiling-speaker filter (engine/storeRadio)
  const radioRef = useRef<StoreRadio | null>(null);
  const [track, setTrack] = useState<RadioTrack | null>(null);
  // the now-playing tag shows for a few seconds when a song starts, then folds into the ♪ button's tooltip
  const [trackFresh, setTrackFresh] = useState(false);
  useEffect(() => {
    if (!track) return;
    setTrackFresh(true);
    const id = window.setTimeout(() => setTrackFresh(false), 6000);
    return () => window.clearTimeout(id);
  }, [track]);
  useEffect(() => {
    const r = createStoreRadio(STORE_TRACKS, setTrack);
    radioRef.current = r;
    return () => r.dispose();
  }, []);
  useEffect(() => radioRef.current?.setInside(place === 'inside'), [place]);
  useEffect(() => radioRef.current?.setHushed(behindTv), [behindTv]);
  useEffect(() => {
    radioRef.current?.setMuted(muted);
    setSfxMuted(muted);
  }, [muted]);
  // the sign hums while you're outside; browsers hold sound until the first click or key, so it
  // comes in then if it couldn't start on arrival
  useEffect(() => {
    if (place !== 'outside') return setNeonHum(false);
    setNeonHum(true);
    const kick = () => setNeonHum(true);
    window.addEventListener('pointerdown', kick, { once: true });
    window.addEventListener('keydown', kick, { once: true });
    return () => {
      window.removeEventListener('pointerdown', kick);
      window.removeEventListener('keydown', kick);
      setNeonHum(false);
    };
  }, [place]);
  const deals = useMemo(() => sales.items.map((d) => ({ item: d.item, discountPercent: d.sale.discountPercent })), [sales]);
  // a visitor's own games, read when the library asks (a ref: a new map mustn't rebuild the store)
  const mineRef = useRef(visitorMine);
  mineRef.current = visitorMine;
  const latest = useRef({ onSay, onHit, inputBlocked, deals, wishlist, membership, steamSince, highScores, onEntered });
  latest.current = { onSay, onHit, inputBlocked, deals, wishlist, membership, steamSince, highScores, onEntered };
  const builtTotal = useRef<number | null>(null);
  useEffect(() => apiRef.current?.setHighScores(highScores), [highScores, apiRef]);
  useEffect(() => apiRef.current?.setStats(libraryStats), [libraryStats, apiRef]);
  // (again as you go into the Backlog: it's built then)
  useEffect(() => {
    if (area === 'backlog') apiRef.current?.setFound(skyFound.found, skyFound.total);
  }, [skyFound, area, apiRef]);

  // renderer + storefront
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const r = new PixelRenderer(canvas);
    rendererRef.current = r;
    let preloadTimer = 0;
    if (!startInside) {
      const ext = buildExterior({ phase, onEntered: () => setFade(true), placard });
      exteriorRef.current = ext;
      r.setStage(ext);
      // SAM's model is the biggest thing inside: start it while you're still on the sidewalk, once the
      // storefront has had a moment to load its own
      preloadTimer = window.setTimeout(() => preloadClerk(), 1500);
    }
    r.start();
    return () => {
      window.clearTimeout(preloadTimer);
      apiRef.current = null;
      exteriorRef.current = null;
      r.dispose();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // nothing of the store shows behind the big TV: leave the whole graphics card to the tube
  useEffect(() => {
    if (behindTv) rendererRef.current?.stop();
    else rendererRef.current?.start();
  }, [behindTv]);

  useEffect(() => {
    exteriorRef.current?.setPhase(phase);
  }, [phase]);
  const grade = useMemo(() => (inventory.total ? dustGrade(inventory) : undefined), [inventory]);
  useEffect(() => {
    exteriorRef.current?.setDustGrade(grade);
  }, [grade]);

  // after the fade to black, swap in the interior
  useEffect(() => {
    if (!fade) return;
    const id = window.setTimeout(() => setPlace('entering'), 250);
    return () => window.clearTimeout(id);
  }, [fade]);

  // build (or rebuild, when the library changes) the interior
  useEffect(() => {
    const r = rendererRef.current;
    if (!r || place === 'outside' || !ready) return;
    const firstTime = place === 'entering';
    const interior = buildInterior({
      inventory,
      phase,
      staffPicks: hiddenGems(inventory, 3),
      dustGrade: inventory.total ? dustGrade(inventory) : undefined,
      posters: posterPicks(inventory, 6),
      arrivals: newArrivals(inventory, 15),
      bargains: latest.current.deals,
      wishlist: latest.current.wishlist,
      overdue: overdue(inventory),
      openBox: openBox(inventory),
      delivery: delivery ? { shipTo: delivery } : undefined,
      visitor: visitorBacklog === undefined ? undefined : { backlog: visitorBacklog, gift: visitorGift, owns: (appId) => !!mineRef.current?.has(appId) },
      backlogOpen,
      onSay: (l) => latest.current.onSay(l),
      onView: (v) => setView(v),
      onArea: (a) => setArea(a),
      warm: (sc, cam) => {
        // shaders compiled and every texture uploaded while the blink covers it
        r.warm(sc, cam);
      },
      prepare: (roots, sc, cam) => r.prepare(roots, sc, cam),
      onBlink: () => {
        setBlink(true);
        window.setTimeout(() => setBlink(false), 260);
      },
    });
    exteriorRef.current = null;
    apiRef.current = interior;
    interior.setMembership(latest.current.membership);
    interior.setSteamSince(latest.current.steamSince);
    setArea('floor'); // a rebuilt store starts you on the sales floor
    interior.setHighScores(latest.current.highScores);
    r.setStage(interior);
    if (firstTime) {
      setPlace('inside');
      setFade(false);
      if (!latest.current.onEntered())
        onSay(
          inventory.total
            ? ['Welcome to Unplayed.', `${inventory.total.toLocaleString()} titles. All yours. Most of them still sealed.`]
            : ["Shelves are empty. Link Steam and I'll stock them.", 'Eventually.'],
        );
    } else if (builtTotal.current !== null && builtTotal.current !== inventory.owned && !prefersReducedMotion()) {
      // the shelves restocked while you were in here (a delivery unpacked, a sync): a blink covers the swap
      setBlink(true);
      window.setTimeout(() => setBlink(false), 260);
    }
    builtTotal.current = inventory.owned;
    setHover(null); // whatever was under the pointer may be gone (the pallet, unpacked)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inventory, place === 'outside', ready, delivery]);

  // sales arrive after the store is built: restock the bin in place (no rebuild, no camera reset)
  useEffect(() => {
    apiRef.current?.setBargains(deals);
  }, [deals, apiRef]);

  // the wishlist arrives after the store is built too: restock the rack and the wall in place
  useEffect(() => {
    apiRef.current?.setWishlist(wishlist);
  }, [wishlist, apiRef]);

  // the member's card on the counter: their own, drawn in place (no rebuild)
  useEffect(() => {
    apiRef.current?.setMembership(membership);
  }, [membership, apiRef]);

  useEffect(() => {
    apiRef.current?.setSteamSince(steamSince);
  }, [steamSince, apiRef]);

  // walking: keys go to the interior when nothing is typing
  useEffect(() => {
    if (place !== 'inside') return;
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return latest.current.inputBlocked || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
    };
    const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    const JOG = ['ShiftLeft', 'ShiftRight'];
    const down = (e: KeyboardEvent) => {
      if (typing(e) || arranging()) return;
      // E uses whatever's in the middle of the screen (the reticle), like the controller's A
      if (e.code === 'KeyE') {
        e.preventDefault();
        if (e.repeat) return;
        setKeyAim(true);
        const api = apiRef.current;
        if (api) latest.current.onHit(hitNear(api, CENTER));
        return;
      }
      if (e.code === 'Space' && !(e.target as HTMLElement | null)?.closest?.('button, a')) {
        e.preventDefault();
        if (!e.repeat) apiRef.current?.hop();
        return;
      }
      if (JOG.includes(e.code)) return apiRef.current?.key(e.code, true);
      if (!MOVE.includes(e.code)) return;
      e.preventDefault();
      setKeyAim(true);
      apiRef.current?.key(e.code, true);
    };
    const up = (e: KeyboardEvent) => apiRef.current?.key(e.code, false);
    const blur = () => [...MOVE, ...JOG].forEach((k) => apiRef.current?.key(k, false));
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [place, apiRef]);

  // zoom: mouse wheel, trackpad pinch (arrives as a ctrl+wheel), or + / - keys
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || place !== 'inside') return;
    const wheel = (e: WheelEvent) => {
      if (latest.current.inputBlocked || arranging()) return;
      e.preventDefault(); // keep a pinch from zooming the page
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      apiRef.current?.zoom(-px * (e.ctrlKey ? 0.01 : 0.0015));
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (latest.current.inputBlocked || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) return;
      if (e.key === '+' || e.key === '=') apiRef.current?.zoom(0.25);
      else if (e.key === '-' || e.key === '_') apiRef.current?.zoom(-0.25);
    };
    c.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      c.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
    };
  }, [place, apiRef]);

  // pointer: drag to look, click to pick up
  const drag = useRef<{ x: number; y: number; lx: number; ly: number; moved: number } | null>(null);
  const ndc = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  };
  const hoverTick = useRef(0);
  // a little forgiveness for small things (the shop bell, the box cutter, a snack in a tray): when there's
  // nothing right under the pointer, try a ring of points round it and take the first thing there
  const hitNear = (api: InteriorStage, at: THREE.Vector2): InteriorHit => {
    const h = api.hit(at);
    const c = canvasRef.current;
    if (h || !c) return h;
    const r = c.getBoundingClientRect();
    if (!r.width || !r.height) return h;
    for (let i = 0; i < NEAR_RING; i++) {
      const a = (i / NEAR_RING) * Math.PI * 2;
      const hit = api.hit(new THREE.Vector2(at.x + (Math.cos(a) * NEAR_PX * 2) / r.width, at.y + (Math.sin(a) * NEAR_PX * 2) / r.height));
      if (hit) return hit;
    }
    return null;
  };
  // leaning over the pizza: its slices have labels of their own
  useEffect(() => {
    if (overlay === 'pizza') setHover(null);
  }, [overlay]);
  // keyboard aim, or looking with the mouse: the label follows whatever the middle of the screen is on
  const aimed = keyAim || hold !== 'free';
  useEffect(() => {
    if (!aimed || place !== 'inside') return;
    const id = window.setInterval(() => {
      const api = apiRef.current;
      if (api) setHover(hitLabel(hitNear(api, CENTER), visitName));
    }, 120);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aimed, place]);

  // ---- mouse look
  const lookHint = mouseLookOn() && typeof matchMedia !== 'undefined' && matchMedia('(any-pointer: fine)').matches && !touchHint;
  const covered = overlay !== 'none' || signInOpen;
  const lookCtx = useRef({ covered, closed });
  lookCtx.current = { covered, closed };
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const m = createMouseLook({
      canvas,
      onChange: (h) => {
        setHold(h);
        setHover(null);
      },
      // closing time says Esc reopens the store: the Esc that let go of the mouse counts
      onEsc: () => {
        if (lookCtx.current.closed) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      },
    });
    mouseRef.current = m;
    return () => {
      m.dispose();
      mouseRef.current = null;
    };
  }, []);
  useEffect(() => {
    const m = mouseRef.current;
    if (!m) return;
    if (covered) m.drop();
    else if (mouseLooking.current && mouseLookOn()) m.take();
  }, [covered]);
  // a frame that can't hold the mouse: resting it at the edge of the window keeps you turning
  useEffect(() => {
    if (hold !== 'loose' || place !== 'inside') return;
    let last = performance.now();
    let raf = requestAnimationFrame(function turn(now) {
      raf = requestAnimationFrame(turn);
      const by = mouseRef.current?.edge(Math.min(0.05, Math.max(0, now - last) / 1000));
      last = now;
      if (by) turnView(by);
    });
    return () => cancelAnimationFrame(raf);
  }, [hold, place, turnView]);
  /** After a click with a mouse: hold it, unless the click opened something (then when that closes). */
  const takeMouse = (e: { pointerType?: string }) => {
    if (e.pointerType !== 'mouse' || !mouseLookOn()) return;
    window.setTimeout(() => {
      if (arranging()) return;
      mouseLooking.current = true;
      if (!lookCtx.current.covered) mouseRef.current?.take();
    }, 0);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (arranging()) return;
    const turn = e.pointerType === 'mouse' ? mouseRef.current?.moved(e) : null;
    if (turn) {
      if (place === 'inside') turnView(turn);
      return;
    }
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.lx;
      const dy = e.clientY - d.ly;
      d.lx = e.clientX;
      d.ly = e.clientY;
      d.moved += Math.abs(dx) + Math.abs(dy);
      if (place === 'inside') apiRef.current?.look(dx, dy);
      return;
    }
    if (keyAim) setKeyAim(false); // the mouse is pointing again
    const now = performance.now();
    if (now - hoverTick.current < 60) return;
    hoverTick.current = now;
    let label: string | null = null;
    if (place === 'inside' && apiRef.current) {
      const h = hitNear(apiRef.current, ndc(e));
      label = hitLabel(h, visitName);
      if (overlay === 'pizza') apiRef.current.pointSlice(h?.kind === 'pizza-slice' ? h.slice : null);
    } else if (place === 'outside') {
      const h = exteriorRef.current?.hit(ndc(e));
      label = h === 'placard' && visitName ? `${possessive(visitName)} card` : h === 'cat' ? 'Miles' : h === 'birds' ? 'Birds' : h === 'pizza' ? 'Pizza by the slice' : h === 'pawn' ? 'Pawn shop' : h ? 'Go inside' : null;
    }
    setHover(label);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (arranging()) return;
    radioRef.current?.start(); // the first click is the browser's permission to play sound
    // (a held mouse can't be captured as well: the browser throws)
    if (hold === 'free') (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: 0 };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (arranging()) return;
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    // a right click puts down what's in your hand: held low in the corner, the dot can't reach it
    if (e.button === 2 && place === 'inside') {
      if (d.moved <= 6) apiRef.current?.putDown();
      return;
    }
    if (e.pointerType === 'mouse' && hold !== 'free') {
      if (e.button !== 0 || place !== 'inside' || !apiRef.current) return;
      const h = hitNear(apiRef.current, CENTER);
      // you're leaning in to a screen: a hand still moving on the mouse shouldn't pull you off it
      if (h?.kind === 'kiosk' || h?.kind === 'arcade') leanUntil.current = performance.now() + 800;
      latest.current.onHit(h);
      return;
    }
    if (d.moved > 6) return;
    if (place === 'outside') {
      const h = exteriorRef.current?.hit(ndc(e));
      if (h === 'placard') onPlacard?.();
      else if (h && h !== 'door') exteriorRef.current?.greet(h);
      else if (h) goIn(e);
    } else if (place === 'inside' && apiRef.current) {
      latest.current.onHit(hitNear(apiRef.current, ndc(e)));
      if (e.button === 0) takeMouse(e);
    }
  };

  const enter = () => {
    radioRef.current?.start();
    if (!ready) return;
    exteriorRef.current?.enter();
  };
  /** In by the door or its button: with a mouse, you're looking around by the time you're inside. */
  const goIn = (e: { pointerType?: string }) => {
    enter();
    if (ready) takeMouse(e);
  };

  // controller: left stick walks, right stick looks, A uses what's under the reticle, B backs out,
  // triggers zoom, X / Y are Ask SAM / Pick for me, LB / RB step through the jump-to views. With a
  // panel open, the d-pad moves between its buttons and A presses one (the kiosk gets arrow keys).
  // On the storefront A goes in and Y signs up. The loop only runs while a pad is plugged in.
  const [padOn, setPadOn] = useState(false);
  const padCtx = useRef({ place, overlay, closed, view, area, padOn, signedIn, signInOpen, visitName, enter: () => {}, signIn: () => {}, closeSignIn: () => {} });
  padCtx.current = { place, overlay, closed, view, area, padOn, signedIn, signInOpen, visitName, enter: () => enter(), signIn: onSignIn, closeSignIn: onSignInClose };
  // LB / RB through the back-of-house stops (not the doors out: a shoulder button shouldn't take you to another area).
  // Back to the first stop (where you come in) whenever you change area, so the next press is the next room along
  const backStop = useRef(0);
  const backArea = useRef<'floor' | BackArea>('floor');
  useEffect(() => {
    const reader = createPadReader();
    const center = new THREE.Vector2(0, 0);
    const key = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true }));
    const curve = (v: number) => Math.sign(v) * v * v; // fine aim near the center, quick at full tilt
    let raf = 0;
    let last = performance.now();
    let hoverAt = 0;
    let jog: 'off' | 'armed' | 'on' = 'off';
    const panelFocus = (step: number) => {
      const root = document.querySelector('[data-store-panels]');
      if (!root) return;
      const all = Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input, [tabindex]:not([tabindex="-1"])')).filter(
        (el) => el.offsetParent !== null,
      );
      if (!all.length) return;
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length;
      all[next].focus();
      all[next].scrollIntoView({ block: 'nearest' });
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const f = reader.read();
      const c = padCtx.current;
      const api = apiRef.current;
      if (!f) {
        // last pad unplugged: stop polling until another one shows up (and don't leave it jogging)
        raf = 0;
        jog = 'off';
        api?.key(PAD_JOG, false);
        return api?.stick(0, 0);
      }
      raf = requestAnimationFrame(tick);
      if (f.active && !c.padOn) setPadOn(true);
      if (c.signInOpen) {
        // the sign-in dialog is on top: nothing goes through to the store behind it
        api?.stick(0, 0);
        if (f.pressed(PAD.B) || f.pressed(PAD.START)) c.closeSignIn();
        return;
      }
      if (f.pressed(PAD.A)) radioRef.current?.start();
      if (f.pressed(PAD.START)) key('Escape'); // Options, or close whatever's open
      if (c.overlay !== 'none') {
        api?.stick(0, 0);
        // a panel that drives itself (the coin-op viewer) gets the whole frame, B included
        const own = padTarget();
        if (own) return own(f, dt);
        if (c.overlay === 'catalog') {
          if (f.pressed(PAD.UP)) key('ArrowUp');
          if (f.pressed(PAD.DOWN)) key('ArrowDown');
          if (f.pressed(PAD.A)) key('Enter');
        } else {
          // on a slider, left and right move it; up and down go on to the next thing
          const slider = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range' ? document.activeElement : null;
          const side = (f.pressed(PAD.RIGHT) ? 1 : 0) - (f.pressed(PAD.LEFT) ? 1 : 0);
          if (slider && side) {
            if (side > 0) slider.stepUp();
            else slider.stepDown();
            slider.dispatchEvent(new Event('input', { bubbles: true }));
          }
          if (f.pressed(PAD.UP) || (!slider && side < 0)) panelFocus(-1);
          if (f.pressed(PAD.DOWN) || (!slider && side > 0)) panelFocus(1);
          if (f.pressed(PAD.A)) {
            const el = document.activeElement as HTMLElement | null;
            if (el && el.closest('[data-store-panels]')) el.click();
            else panelFocus(1);
          }
        }
        if (f.pressed(PAD.B)) key('Escape');
        return;
      }
      if (c.place === 'outside') {
        if (f.pressed(PAD.A)) c.enter();
        else if (f.pressed(PAD.X)) exteriorRef.current?.greet('cat');
        else if (f.pressed(PAD.LEFT)) exteriorRef.current?.greet('pizza');
        else if (f.pressed(PAD.RIGHT)) exteriorRef.current?.greet('pawn');
        else if (f.pressed(PAD.Y) && !c.signedIn) c.signIn();
        return;
      }
      if (c.place !== 'inside' || !api) return;
      api.stick(f.move.x, f.move.y);
      // jog: click the left stick in (moving or not), and it lasts until you've walked and let go of the stick
      const moving = Math.hypot(f.move.x, f.move.y) >= 0.2;
      if (f.pressed(PAD.LS)) {
        jog = 'armed';
        api.key(PAD_JOG, true);
      } else if (jog === 'armed' && moving) jog = 'on';
      else if (jog === 'on' && !moving) {
        jog = 'off';
        api.key(PAD_JOG, false);
      }
      if (c.area !== backArea.current) {
        backArea.current = c.area;
        backStop.current = 0;
      }
      if (f.look.x || f.look.y) api.look(curve(f.look.x) * 600 * dt, curve(f.look.y) * 480 * dt);
      if (f.rt || f.lt) api.zoom((f.rt - f.lt) * 1.6 * dt);
      if (f.pressed(PAD.A)) {
        // bouncing, it's always the jump: the way out (what you're aimed at in there) is on foot
        const aimed = api.bouncing() ? null : hitNear(api, center);
        latest.current.onHit(aimed);
        if (!aimed) api.hop();
      }
      if (f.pressed(PAD.B)) key('Escape');
      if (!c.closed) {
        if (f.pressed(PAD.X)) onPanel('ask');
        if (f.pressed(PAD.Y)) onPanel('terminal');
      }
      if (f.pressed(PAD.LB) || f.pressed(PAD.RB)) {
        if (c.area === 'floor') {
          const at = VIEWS.findIndex(([k]) => k === c.view);
          const next = VIEWS[(at + (f.pressed(PAD.RB) ? 1 : VIEWS.length - 1)) % VIEWS.length][0];
          api.setView(next);
        } else {
          const stops = BACK_STOPS[c.area].filter(([k]) => k !== 'floor' && !(c.area === 'backlog' && k === 'hall'));
          backStop.current = (backStop.current + (f.pressed(PAD.RB) ? 1 : stops.length - 1)) % stops.length;
          api.jumpBack(stops[backStop.current][0]);
        }
      }
      // the label for whatever the reticle is on
      if (c.padOn && now - hoverAt > 100) {
        hoverAt = now;
        setHover(api.bouncing() ? 'A as you land: higher. Walk out the front to leave' : hitLabel(hitNear(api, center), padCtx.current.visitName));
      }
    };
    const wake = () => {
      setPadOn(true);
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const unplugged = () => {
      // the loop stops itself on its next frame; hand the hints back to mouse and keys
      if (!connectedPads().length) setPadOn(false);
    };
    window.addEventListener('gamepadconnected', wake);
    window.addEventListener('gamepaddisconnected', unplugged);
    // a pad already woken on an earlier page (browsers only list pads after a button press)
    if (connectedPads().length) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
    return () => {
      window.removeEventListener('gamepadconnected', wake);
      window.removeEventListener('gamepaddisconnected', unplugged);
      cancelAnimationFrame(raf);
      reader.dispose();
      apiRef.current?.stick(0, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the mouse moving again hands the screen back to it
  useEffect(() => {
    if (!padOn) return;
    let travel = 0;
    const move = (e: MouseEvent) => {
      travel += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (travel > 12) setPadOn(false);
    };
    window.addEventListener('mousemove', move);
    return () => window.removeEventListener('mousemove', move);
  }, [padOn]);

  return (
    <>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        aria-label="Unplayed store, first person. Click, then move the mouse to look (or drag), W A S D to walk, scroll to zoom, click a game box to pick it up. Esc brings the cursor back."
        className={`block h-full w-full touch-none outline-none [image-rendering:pixelated] ${hold !== 'free' && place === 'inside' ? 'cursor-none' : hover ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={(e) => {
          if (place === 'inside') e.preventDefault(); // the right button's for putting things down
        }}
        onPointerLeave={() => {
          mouseRef.current?.left();
          setHover(null);
        }}
      />
      <div className={`pointer-events-none absolute inset-0 bg-black transition-opacity duration-200 ${fade || blink ? 'opacity-100' : 'opacity-0'}`} />
      {area === 'backlog' && !arrangeOn && arrangeHost().enabled && (
        <button
          type="button"
          onClick={() => void startArrangeMode()}
          title="Lay out the Backlog rooms (only you see this)"
          className="absolute left-1/2 top-3 z-30 -translate-x-1/2 border-2 border-black bg-unplayed-mint px-2 py-1 font-mono text-[11px] font-semibold uppercase text-black shadow-[2px_2px_0_#000]"
        >
          Arrange
        </button>
      )}
      {hold !== 'free' && !padOn && place === 'inside' && overlay === 'none' && (
        <div
          aria-hidden
          data-look-dot
          className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border-black ${hover ? 'h-3 w-3 border-2 bg-unplayed-amber shadow-[2px_2px_0_#000]' : 'h-2 w-2 border bg-unplayed-mint'}`}
        />
      )}
      {(padOn || (keyAim && hold === 'free')) && place === 'inside' && overlay === 'none' && (
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 border-2 border-black bg-unplayed-mint shadow-[2px_2px_0_#000]" />
      )}
      {padOn && <style>{'[data-store-panels] :is(button, a, input, [tabindex]):focus { outline: 3px solid #ffd866; outline-offset: 2px; }'}</style>}

      {/* the top row's right end: lines up with ◀ Back / ◀ Leave on the left; inside, Ask SAM and Pick for me
          sit under it (the jump-to stops and the controls keep the bottom of the screen) */}
      <div data-hud className="pointer-events-none absolute right-3 top-3 flex max-w-[60vw] flex-col items-end gap-2">
      <div className="pointer-events-auto flex items-center gap-2">
        {track && !muted && trackFresh && (
          <span className="hidden truncate border-2 border-black bg-[#1b1c22] px-2 py-0.5 font-mono text-[10px] uppercase text-[#f6f3ea] sm:block" title={`${track.title} by ${track.artist}. ${track.license}.`}>
            ♪ {track.title} · {track.artist}
          </span>
        )}
        <button
          onClick={onOptions}
          aria-label="Options"
          className="border-2 border-black bg-unplayed-amber px-2 py-0.5 font-vt text-lg uppercase leading-none text-black shadow-[3px_3px_0_#000] hover:bg-[#f6f3ea]"
        >
          ☰ Options
        </button>
        <button
          onClick={() => {
            radioRef.current?.start();
            onMuted(!muted);
          }}
          aria-pressed={!muted}
          aria-label={muted ? 'Turn store sound on' : 'Turn store sound off'}
          title={track && !muted ? `Now playing: ${track.title} by ${track.artist}` : muted ? 'Sound off' : 'Sound on'}
          className={`border-2 border-black px-2 py-0.5 font-vt text-lg uppercase leading-none shadow-[3px_3px_0_#000] hover:bg-unplayed-amber ${muted ? 'bg-[#8a8794] text-black/70 line-through' : 'bg-[#f6f3ea] text-black'}`}
        >
          ♪ Sound
        </button>
      </div>
      {place === 'inside' && !closed && (
        <div className="pointer-events-auto flex gap-2 whitespace-nowrap">
          <button onClick={() => onPanel('ask')} className="border-2 border-black bg-unplayed-pink px-2 py-0.5 font-vt text-lg uppercase leading-none text-black shadow-[3px_3px_0_#000] hover:bg-unplayed-amber">
            Ask SAM
          </button>
          <button onClick={() => (onPickForThem ? onPickForThem() : onPanel('terminal'))} className="border-2 border-black bg-unplayed-mint px-2 py-0.5 font-vt text-lg uppercase leading-none text-black shadow-[3px_3px_0_#000] hover:bg-unplayed-amber">
            {onPickForThem ? 'Pick one for them' : 'Pick for me'}
          </button>
        </div>
      )}
      </div>

      {place === 'inside' && hold === 'free' && lookHint && !hover && !padOn && !arrangeOn && !covered && (
        <div className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 whitespace-nowrap border-2 border-black bg-[#1b1c22] px-2 py-0.5 font-mono text-xs uppercase text-[#f6f3ea] shadow-[3px_3px_0_#000]">
          Click to look around with the mouse
        </div>
      )}
      {touchHint && !hover && overlay === 'none' && (
        <div className="pointer-events-none absolute left-1/2 top-16 -translate-x-1/2 whitespace-nowrap border-2 border-black bg-[#1b1c22] px-2 py-0.5 font-mono text-[11px] uppercase text-[#f6f3ea] shadow-[3px_3px_0_#000]">
          Drag to look · tap a box
        </div>
      )}
      {hover && (
        <div className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 border-2 border-black bg-[#f6f3ea] px-2 py-0.5 font-mono text-xs uppercase text-black shadow-[3px_3px_0_#000]">
          {hover}
        </div>
      )}

      {place === 'outside' && (
        <div className="absolute inset-x-0 bottom-8 flex flex-col items-center gap-2 px-4">
          {status === 'error' ? (
            <>
              <p className="border-2 border-black bg-[#f6f3ea] px-2 py-1 font-mono text-xs text-black">Couldn't load your library.</p>
              <button onClick={retry} className="border-2 border-black bg-unplayed-amber px-3 py-1 font-vt text-2xl uppercase leading-none text-black shadow-[3px_3px_0_#000]">
                Try again
              </button>
            </>
          ) : signedIn || visitName ? (
            <>
            {visitName && !signedIn && (
              <button onClick={onSignIn} className="border-2 border-black bg-unplayed-amber px-4 py-1 font-vt text-2xl uppercase leading-none text-black shadow-[4px_4px_0_#000] hover:bg-[#f6f3ea]">
                ★ Become a member
              </button>
            )}
            <button
              onClick={(e) => goIn(e.nativeEvent as PointerEvent)}
              disabled={!ready}
              className="border-2 border-black bg-unplayed-mint px-4 py-1 font-vt text-3xl uppercase leading-none text-black shadow-[4px_4px_0_#000] hover:bg-unplayed-amber disabled:cursor-wait disabled:bg-[#f6f3ea]"
            >
              {ready ? '▶ Go inside' : 'Stocking shelves…'}
            </button>
            {visitName && (
              <p className="border-2 border-black bg-[#1b1c22] px-2 py-0.5 text-center font-mono text-[11px] uppercase text-[#f6f3ea]">{possessive(visitName)} store · click their name in the window for their card · nothing you do in here changes it</p>
            )}
            </>
          ) : (
            // the front door for visitors: sign up, or look around with sample stock first
            <>
              <div className="flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row">
                <button onClick={onSignIn} className="border-2 border-black bg-unplayed-amber px-4 py-1 font-vt text-2xl sm:text-3xl uppercase leading-none text-black shadow-[4px_4px_0_#000] hover:bg-[#f6f3ea]">
                  ★ Become a member
                </button>
                <button
                  onClick={(e) => goIn(e.nativeEvent as PointerEvent)}
                  disabled={!ready}
                  className="border-2 border-black bg-unplayed-mint px-4 py-1 font-vt text-2xl sm:text-3xl uppercase leading-none text-black shadow-[4px_4px_0_#000] hover:bg-unplayed-amber disabled:cursor-wait disabled:bg-[#f6f3ea]"
                >
                  {ready ? '▶ Look around' : 'Stocking shelves…'}
                </button>
              </div>
              <p className="border-2 border-black bg-[#1b1c22] px-2 py-0.5 text-center font-mono text-[11px] text-[#f6f3ea]">Sign in with Discord or Twitch · or look around first with sample stock</p>
            </>
          )}
          {padOn && status !== 'error' && (
            <p className="border-2 border-black bg-[#1b1c22] px-2 py-0.5 font-mono text-[11px] uppercase text-[#f6f3ea]">
              Controller ready · A {signedIn || visitName ? 'go inside' : 'look around'}
              {!signedIn && ' · Y become a member'} · Start options
            </p>
          )}
          {onClassic && signedIn && !visitName && (
            <button onClick={onClassic} className="pointer-events-auto font-mono text-xs uppercase text-white/80 underline decoration-dotted underline-offset-4 hover:text-unplayed-mint">
              or use the classic site
            </button>
          )}
        </div>
      )}

      {place === 'inside' && overlay !== 'pizza' && (
        <div data-hud className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-3">
          <div role="group" aria-label="Jump to" onClick={(e) => takeMouse(e.nativeEvent as PointerEvent)} className="pointer-events-auto flex border-2 border-black font-vt text-lg uppercase leading-none shadow-[3px_3px_0_#000]">
            {area === 'floor'
              ? VIEWS.map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => apiRef.current?.setView(k)}
                    aria-pressed={view === k}
                    className={`px-2 py-0.5 ${view === k ? 'bg-unplayed-amber text-black' : 'bg-[#1b1c22] text-[#f6f3ea] hover:bg-black'}`}
                  >
                    {label}
                  </button>
                ))
              : // back of house: that area's stops (a blink), and the way back out
                BACK_STOPS[area].map(([k, label]) => (
                  <button key={k} onClick={() => apiRef.current?.jumpBack(k)} className="bg-[#1b1c22] px-2 py-0.5 text-[#f6f3ea] hover:bg-black">
                    {label}
                  </button>
                ))}
          </div>
          <p className="hidden border border-black/60 bg-[#1b1c22]/80 px-2 py-0.5 font-mono text-[11px] uppercase text-[#f6f3ea] md:block">
            {closed
              ? `Closed · walk around · flip the switch by the door or press ${padOn ? 'B' : 'Esc'} to reopen`
              : padOn
                ? 'L stick walk · R stick look · A use · B back · triggers zoom · LB / RB jump'
                : hold !== 'free'
                  ? 'W A S D to walk · Shift to jog · click or E to use · scroll to zoom · Esc for the cursor'
                  : 'Drag to look · W A S D to walk · Shift to jog · E or click to use · scroll to zoom'}
          </p>
        </div>
      )}
    </>
  );
}
