import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OTHER_AISLE, type Inventory, type StoreItem } from '@/store/data/inventory';
import { bcp47, canTranslate, fetchReasons, languageName, steamLanguage, translateText, type Reason } from '@/lib/steam-reasons';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { safeStorage } from '@/lib/safe-storage';
import { readPile, shortlist } from '@/lib/pile';
import { Art } from './TodayPanels';
import { PlayOrTonight } from '../PlayOrTonight';
import { SteamRatingLine, SteamRatingStamp } from '../SteamRatingStamp';
import { useSteamRating } from '@/hooks/use-steam-rating';
import { savePick } from '@/hooks/use-pick-history';
import { useClaimMusicKeys } from '@/context/AudioPlayerContext';
import {
  FILTER_GROUPS,
  MOODS,
  dealCases,
  firstLine,
  optionCounts,
  pickPool,
  SHUFFLE_QUIPS,
  rarityOf,
  readPicks,
  releaseYear,
  recordPick,
  saveReview,
  sincePick,
  type FilterGroupId,
  type FilterSel,
  type PickRecord,
} from '@/lib/today-picker';

const REROLLS = 3;
/** how long the cases shuffle before the player picks one (the shell game in index.css runs this long) */
const SHUFFLE_MS = 1300;
const RULES_KEY = 'unplayed:house-rules';
type Phase = 'sealed' | 'shuffling' | 'choosing' | 'open';
interface ReasonState {
  appId: number | null;
  status: 'idle' | 'loading' | 'ok' | 'none' | 'error';
  list: Reason[];
  idx: number;
  /** the language the reasons came back in (Steam's code) */
  language: string;
}

function readRules(): { whole: boolean; noRepeats: boolean } {
  try {
    const r = JSON.parse(safeStorage.get(RULES_KEY) || '{}');
    return { whole: r.whole === true, noRepeats: r.noRepeats !== false };
  } catch {
    return { whole: false, noRepeats: true };
  }
}

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const steamPage = (appId: number) => `https://store.steampowered.com/app/${appId}`;
const year = releaseYear;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase();

const hoursOrMinutes = (min: number) => (min < 60 ? `${Math.max(1, Math.round(min))} MIN` : `${Math.round(min / 60)} H`);

/** A true line about the pick, under its title. */
function pickLine(i: StoreItem): string {
  const y = year(i.releaseDate);
  if (i.played) return `${Math.round(i.playtimeMinutes / 60)} hours on record${i.lastPlayed ? `, last played ${shortDate(i.lastPlayed)}` : ''}. Worth another go.`;
  if (y) return `Out since ${y} and still in the wrap. Tonight's the night.`;
  return 'Still in the wrap. Tonight\'s the night.';
}

/**
 * A visitor's picker (the signed-out front page, on the floor's shelf): nothing is saved, no Pile, no
 * house rules, no keyboard shortcuts (the page scrolls with SPACE), no LAST PICK; USE MY SHELF where PLAY is.
 */
export interface PickVisitor {
  /** the panel's tab */
  tab: string;
  /** what shelf this is, shown where the house rules go */
  shelf: string;
  /** a true line about the pick, under its title */
  line: (i: StoreItem) => string;
  /** the line before a shuffle (desktop) */
  pulled: (games: number, inMood: boolean) => string;
  /** where USE MY SHELF goes */
  join: string;
}

/**
 * Tonight's pick: three sealed cases, a different game in each, and the player opens one. Desktop sets the roll on one line across the top (MOOD
 * menu, pick any; HOUSE RULES; how many fit); phones get the filter grid. HOUSE RULES (whole library, no
 * repeats) are remembered in this browser. Three rerolls, and the LAST PICK strip with a line from a Steam review.
 */
export default function TonightsPick({ inv, userId, visitor }: { inv: Inventory; userId?: string; visitor?: PickVisitor }) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>('sealed');
  const [dealt, setDealt] = useState<StoreItem[]>([]);
  /** the case the player opened (its place on the table) */
  const [chosen, setChosen] = useState<number | null>(null);
  const pick = chosen === null ? null : (dealt[chosen] ?? null);
  const [moods, setMoods] = useState<string[]>([]);
  const [filters, setFilters] = useState<FilterSel>({});
  const [rules, setRules] = useState(() => (visitor ? { whole: false, noRepeats: true } : readRules()));
  const [rerolls, setRerolls] = useState(REROLLS);
  const [history, setHistory] = useState<PickRecord[]>(() => (visitor || !userId ? [] : readPicks(userId)));
  const [menu, setMenu] = useState<FilterGroupId | 'mood' | 'rules' | null>(null);
  const [lastOpen, setLastOpen] = useState(false);
  const [quip, setQuip] = useState<string>(SHUFFLE_QUIPS[0]);
  const [translations, setTranslations] = useState<Record<string, { status: 'working' | 'done' | 'failed'; text: string; showing: boolean }>>({});
  const [translatable, setTranslatable] = useState(false);
  const [reason, setReason] = useState<ReasonState>({ appId: null, status: 'idle', list: [], idx: 0, language: 'english' });
  const timer = useRef<number>();
  const playRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!visitor && userId) setHistory(readPicks(userId));
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
  // a menu closes on Escape or a click outside it
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    const down = (e: MouseEvent) => !(e.target as Element | null)?.closest?.('[data-pick-menu]') && setMenu(null);
    window.addEventListener('keydown', key);
    window.addEventListener('mousedown', down);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('mousedown', down);
    };
  }, [menu]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (visitor) return;
    try {
      safeStorage.set(RULES_KEY, JSON.stringify(rules));
    } catch {
      /* this page only */
    }
  }, [rules]); // eslint-disable-line react-hooks/exhaustive-deps

  // PICK FROM THESE on the Pile: draw only from tonight's shortlist (?from=pile)
  const [params, setParams] = useSearchParams();
  const fromPile = !visitor && !!userId && params.get('from') === 'pile';
  const pileList = useMemo(() => (fromPile && userId ? shortlist(inv, readPile(userId)) : []), [fromPile, inv, userId]);
  const only = useMemo(() => (pileList.length ? new Set(pileList.map((i) => i.appId)) : null), [pileList]);
  const leavePile = () => {
    const next = new URLSearchParams(params);
    next.delete('from');
    setParams(next, { replace: true });
    unsettle();
  };

  const poolRules = { whole: rules.whole, mood: moods, filters, only };
  const pool = useMemo(() => pickPool(inv, poolRules), [inv, rules.whole, moods, filters, only]); // eslint-disable-line react-hooks/exhaustive-deps
  const anyFilter = Object.values(filters).some((v) => v && v.length);

  const unsettle = () => {
    window.clearTimeout(timer.current);
    setPhase('sealed');
    setChosen(null);
  };

  const shuffle = useCallback(
    (not: number | null = null) => {
      const next = dealCases(pool, { noRepeats: rules.noRepeats, recent: history.map((h) => h.appId), not });
      if (!next.length) return;
      setMenu(null);
      setQuip(SHUFFLE_QUIPS[Math.floor(Math.random() * SHUFFLE_QUIPS.length)]);
      setPhase('shuffling');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(
        () => {
          setDealt(next);
          setChosen(null);
          setPhase('choosing');
        },
        reducedMotion() ? 0 : SHUFFLE_MS,
      );
    },
    [pool, rules.noRepeats, history],
  );

  // the player's choice: only the opened game counts as a pick
  const openCase = useCallback(
    (n: number) => {
      const it = dealt[n];
      if (phase !== 'choosing' || !it) return;
      setChosen(n);
      setPhase('open');
      if (visitor || !userId) {
        setHistory((h) => [{ appId: it.appId, at: new Date().toISOString() }, ...h].slice(0, 20));
      } else {
        setHistory(recordPick(userId, it.appId, new Date(), it.playtimeMinutes));
        void savePick(it.appId, queryClient, userId);
      }
    },
    [dealt, phase, userId, queryClient, visitor],
  );

  const again = useCallback(() => {
    if (rerolls <= 0 || !pick) return;
    setRerolls((r) => r - 1);
    shuffle(pick.appId);
  }, [rerolls, pick, shuffle]);

  // SPACE shuffles, 1 to 3 open a case, ENTER plays, R rerolls (not while typing or on a focused control)
  // the header music leaves Space alone here (it used to start the music as well as the shuffle)
  useClaimMusicKeys([' '], !visitor);
  useEffect(() => {
    if (visitor) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (t && t.closest('input, textarea, select, button, a, [contenteditable="true"]'))) return;
      if (e.key === ' ' && phase === 'sealed' && pool.length) {
        e.preventDefault();
        shuffle();
      } else if (phase === 'choosing' && ['1', '2', '3'].includes(e.key)) {
        openCase(Number(e.key) - 1);
      } else if (e.key === 'Enter' && phase === 'open') {
        playRef.current?.click();
      } else if ((e.key === 'r' || e.key === 'R') && phase === 'open') {
        again();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, pool.length, shuffle, openCase, again, visitor]);

  // the last pick that isn't the one on the table, and its review line (fetched once, then remembered)
  const last = visitor ? null : (history.find((h) => h.appId !== pick?.appId) ?? null);
  const lastItem = last ? inv.shelved.find((i) => i.appId === last.appId) ?? null : null;
  useEffect(() => {
    if (!last || last.review !== undefined || !userId) return;
    let gone = false;
    fetchReasons(last.appId)
      .then(({ reasons, scoreDesc }) => {
        if (gone) return;
        const top = reasons[0];
        setHistory(saveReview(userId, last.appId, top ? { line: firstLine(top.text), score: (scoreDesc ?? '').toUpperCase() } : null));
      })
      .catch(() => {
        // Steam couldn't be reached: nothing saved, so the next visit asks again
      });
    return () => {
      gone = true;
    };
  }, [last?.appId, last?.review, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const reasonLang = pick && reason.appId === pick.appId && reason.status === 'ok' ? reason.list[reason.idx]?.language : null;
  useEffect(() => {
    let gone = false;
    setTranslatable(false);
    if (reasonLang && reasonLang !== steamLanguage()) void canTranslate(reasonLang, steamLanguage()).then((ok) => !gone && setTranslatable(ok));
    return () => {
      gone = true;
    };
  }, [reasonLang]);

  const none = pool.length === 0;
  const rarity = pick ? rarityOf(pick) : null;
  useSteamRating(pick && pick.steamRating === undefined ? pick.appId : null);
  const open = phase === 'open' && pick && rarity;

  const shuffling = phase === 'shuffling' && !reducedMotion();
  const cases = (size: 'lg' | 'sm') => (
    <div
      aria-live="polite"
      className={`flex justify-center gap-[var(--case-gap)] ${size === 'lg' ? '[--case-gap:14px] xl:[--case-gap:18px]' : '[--case-gap:12px]'}`}
    >
      {[0, 1, 2].map((n) => {
        const winner = open && n === chosen;
        return (
          <div
            key={n}
            className={`classic-case ${size === 'lg' ? 'h-[188px] w-[132px] xl:h-[228px] xl:w-[160px]' : 'h-[110px] w-[78px]'} ${phase === 'choosing' ? 'classic-case-ready' : ''} transition-opacity duration-300`}
            style={{
              opacity: open && !winner ? 0.35 : 1,
              animation: shuffling ? `classic-shell-${n} ${SHUFFLE_MS}ms ease-in-out both` : undefined,
              zIndex: winner || (!open && n === 1) ? 2 : 1,
            }}
          >
            <div className="classic-case-flip" style={{ transform: winner ? 'scale(1.1) rotateY(180deg)' : undefined }}>
              <div className="classic-case-face flex flex-col items-center justify-center gap-2.5 bg-[repeating-linear-gradient(0deg,#1C1F1C_0_7px,#222622_7px_14px)]">
                <span className={`font-pixel text-unplayed-pink [text-shadow:3px_3px_0_#000] ${size === 'lg' ? 'text-4xl xl:text-5xl' : 'text-2xl'}`}>?</span>
                <span className={`font-pixel text-[#A8B2A8] ${size === 'lg' ? 'text-[8px]' : 'text-[7px]'}`}>SEALED</span>
              </div>
              <div className="classic-case-face overflow-hidden [transform:rotateY(180deg)]" style={{ background: rarity?.color ?? '#A3F7BF' }}>
                {winner && (
                  <>
                    {/* the title sits under the cover: it only shows if the art doesn't load (the name is right beside it) */}
                    <span
                      aria-hidden="true"
                      className={`absolute inset-0 flex items-center justify-center p-2 text-center font-vt leading-none text-[#0B0C0B] ${size === 'lg' ? 'text-2xl xl:text-3xl' : 'text-base'}`}
                    >
                      {pick!.title.toUpperCase()}
                    </span>
                    <Art key={pick!.appId} item={pick!} className="absolute inset-0 h-full w-full object-cover" />
                  </>
                )}
              </div>
            </div>
            {phase === 'choosing' && <button onClick={() => openCase(n)} aria-label={`Open case ${n + 1}`} className="absolute inset-0 z-10 cursor-pointer bg-transparent" />}
          </div>
        );
      })}
    </div>
  );
  const quipLine = (
    <p aria-live="polite" className="m-0 min-h-[40px] text-center text-sm font-bold italic text-unplayed-amber">
      {quip}
    </p>
  );

  // how many games each mood has on its own, given the house rules and filters (the menus show it)
  const moodCounts = useMemo(
    () => MOODS.map((m) => pickPool(inv, { whole: rules.whole, mood: m.id, filters }).length),
    [inv, rules.whole, filters],
  );
  const toggleMood = (id: string | null) => {
    setMoods((ms) => (id === null ? [] : ms.includes(id) ? ms.filter((x) => x !== id) : [...ms, id]));
    unsettle();
  };
  const moodLabel = (id: string) => MOODS.find((m) => m.id === id)?.label ?? id;
  const moodValue = !moods.length ? 'ANY' : moods.length === 1 ? moodLabel(moods[0]) : `${moodLabel(moods[0])} +${moods.length - 1}`;
  const ruleButton = (label: string, on: boolean, toggle: () => void) => (
    <button
      onClick={toggle}
      aria-pressed={on}
      className={`min-h-[36px] border-2 px-2.5 text-xs font-bold ${on ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] bg-[#0B0C0B] text-[#C9D1C9]'}`}
    >
      {on ? '■' : '□'} {label}
    </button>
  );
  const toggleWhole = () => {
    setRules((r) => ({ ...r, whole: !r.whole }));
    unsettle();
  };
  const toggleRepeats = () => setRules((r) => ({ ...r, noRepeats: !r.noRepeats }));

  // "GIVE ME A REASON": the newest positive Steam reviews in the reader's language (English if none)
  const myReason = pick && reason.appId === pick.appId ? reason : null;
  const askReason = async () => {
    if (!pick) return;
    const appId = pick.appId;
    if (myReason?.status === 'ok' && myReason.list.length > 1) {
      setReason({ ...myReason, idx: (myReason.idx + 1) % myReason.list.length });
      return;
    }
    setReason({ appId, status: 'loading', list: [], idx: 0, language: steamLanguage() });
    try {
      const { reasons, language } = await fetchReasons(appId);
      setReason((r) => (r.appId === appId ? { appId, status: reasons.length ? 'ok' : 'none', list: reasons, idx: 0, language } : r));
    } catch {
      setReason((r) => (r.appId === appId ? { ...r, status: 'error' } : r));
    }
  };
  const shown = myReason?.status === 'ok' ? myReason.list[myReason.idx] : null;
  const wanted = steamLanguage();
  const foreign = !!shown && shown.language !== wanted;
  const translated = shown ? translations[shown.text] : undefined;
  const translate = async () => {
    if (!shown) return;
    const key = shown.text;
    setTranslations((t) => ({ ...t, [key]: { status: 'working', text: '', showing: true } }));
    try {
      const text = await translateText(shown.text, shown.language, wanted);
      setTranslations((t) => ({ ...t, [key]: { status: 'done', text, showing: true } }));
    } catch {
      setTranslations((t) => ({ ...t, [key]: { status: 'failed', text: '', showing: false } }));
    }
  };
  // the reason sits under the cases on desktop, under the pick on phones; there the button stays put over the review
  const askable = !myReason || myReason.status === 'error' || (myReason.status === 'ok' && myReason.list.length > 1) || myReason.status === 'loading';
  const reasonButton = (
    <button
      onClick={askReason}
      disabled={myReason?.status === 'loading'}
      className="min-h-[44px] flex-none self-start whitespace-nowrap border-[3px] md:order-first md:self-center border-unplayed-amber bg-transparent px-3.5 text-sm font-bold tracking-wide text-unplayed-amber hover:bg-unplayed-amber hover:text-[#0B0C0B] disabled:cursor-wait disabled:opacity-60"
    >
      {myReason?.status === 'loading' ? 'ASKING THE REVIEWERS…' : shown ? 'ANOTHER REASON ▸' : 'GIVE ME A REASON'}
    </button>
  );
  const reasonBlock = open && (
    <div className="flex flex-col gap-2 pt-1 md:gap-3">
      {shown && (
        <figure className="m-0 flex flex-col gap-3 border-l-4 border-unplayed-amber bg-[#0B0C0B] px-3.5 py-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <blockquote className="m-0 text-[15px] leading-snug text-[#E8EDE8]" lang={translated?.showing && translated.status === 'done' ? undefined : bcp47(shown.language)}>
              “{translated?.showing && translated.status === 'done' ? translated.text : shown.text}”
            </blockquote>
            <figcaption className="text-xs font-bold text-[#A8B2A8]">
              A STEAM REVIEWER{shown.hours != null ? ` · ${shown.hours.toLocaleString()} H ON RECORD` : ''} · {shortDate(new Date(shown.at).toISOString())}
              {foreign && !(translated?.showing && translated.status === 'done') && (
                <span className="font-normal"> · in {languageName(shown.language)}: none in {languageName(wanted)} yet</span>
              )}
              {translated?.showing && translated.status === 'done' && <span className="font-normal"> · translated by your browser</span>}
            </figcaption>
            {foreign && translatable && (
              <div className="flex gap-3 text-xs font-bold">
                {translated?.status === 'done' ? (
                  <button
                    onClick={() => setTranslations((t) => ({ ...t, [shown.text]: { ...translated, showing: !translated.showing } }))}
                    className="min-h-[32px] bg-transparent p-0 text-unplayed-mint hover:text-unplayed-amber"
                  >
                    {translated.showing ? 'SHOW ORIGINAL' : `SHOW IN ${languageName(wanted).toUpperCase()}`}
                  </button>
                ) : (
                  <button onClick={translate} disabled={translated?.status === 'working'} className="min-h-[32px] bg-transparent p-0 text-unplayed-mint hover:text-unplayed-amber disabled:opacity-60">
                    {translated?.status === 'working' ? 'TRANSLATING…' : translated?.status === 'failed' ? "COULDN'T TRANSLATE. TRY AGAIN" : `TRANSLATE TO ${languageName(wanted).toUpperCase()}`}
                  </button>
                )}
              </div>
            )}
          </div>
        </figure>
      )}
      {myReason?.status === 'none' && <p className="m-0 text-sm text-[#A8B2A8] md:text-center">The reviewers are quiet on this one. You'll have to be the first.</p>}
      {myReason?.status === 'error' && <p className="m-0 text-sm text-[#A8B2A8] md:text-center">Couldn't reach Steam's reviews. Try again in a moment.</p>}
      {askable && reasonButton}
    </div>
  );

  const revealed = open && (
    <div className="flex flex-col gap-2.5 md:gap-3.5">
      <span className="self-start px-2.5 py-2 font-pixel text-[9px] leading-[1.5] text-[#0B0C0B] shadow-[3px_3px_0_#000] md:text-[11px] md:leading-none" style={{ background: rarity.color }}>
        {rarity.label}
        {pick.genre !== OTHER_AISLE ? ` · ${pick.genre.toUpperCase()}` : ''}
        {year(pick.releaseDate) ? ` · ${year(pick.releaseDate)}` : ''}
      </span>
      <h2 className="m-0 font-vt text-[42px] font-normal leading-[0.9] text-white [text-shadow:4px_4px_0_#000] md:text-[64px]">{pick.title}</h2>
      <p className="m-0 max-w-[46ch] text-[#E8EDE8]">{visitor ? visitor.line(pick) : pickLine(pick)}</p>
      <div className="flex flex-wrap items-stretch gap-x-2.5 gap-y-2.5 md:gap-x-4">
        <SteamRatingStamp appId={pick.appId} rating={pick.steamRating} />
        {!pick.played && (pick.dustScore ?? 0) > 0 && (
          <span
            className="flex rotate-[1.5deg] items-center gap-2 border-[3px] border-unplayed-amber bg-[#0B0C0B] px-2.5 py-2 text-unplayed-amber shadow-[4px_4px_0_#000]"
            title="Dust this game stops gathering once you play it"
          >
            <b className="font-vt text-[36px] font-normal leading-[0.85] md:text-[46px]">-{Math.round(pick.dustScore!)}</b>
            <i className="font-pixel text-[8px] not-italic md:text-[10px]">DUST</i>
          </span>
        )}
      </div>
      {pick.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pick.tags.slice(0, 5).map((t) => (
            <span key={t} className="border-2 border-[#2E352F] px-1.5 py-0.5 text-[11px] font-bold text-[#C9D1C9]">
              {t.toUpperCase()}
            </span>
          ))}
        </div>
      )}
      <div className="grid grid-cols-[2fr_1fr_1fr] gap-2 pt-1.5 md:flex md:flex-wrap md:gap-3.5">
        {visitor ? (
          <Link to={visitor.join} className="classic-btn justify-center bg-unplayed-mint px-2 text-sm md:px-5 md:text-[17px]">
            USE MY SHELF ▸
          </Link>
        ) : (
          <PlayOrTonight
            item={pick}
            playRef={playRef}
            play="classic-btn bg-unplayed-mint px-2 text-sm md:px-5 md:text-[17px]"
            tonight="classic-btn bg-unplayed-mint px-2 text-sm aria-pressed:!bg-unplayed-amber"
          >
            ▶ PLAY <span className="classic-key hidden md:inline-block">ENTER</span>
          </PlayOrTonight>
        )}
        <button onClick={again} disabled={rerolls <= 0} aria-label={`Again, ${rerolls} left`} className="classic-btn bg-[#2E352F] px-0 text-sm !text-[#E8EDE8] md:px-5 md:text-[17px]">
          ↻ <span className="hidden md:inline">AGAIN</span> <span className="text-unplayed-amber">×{rerolls}</span>
          {!visitor && <span className="classic-key hidden md:inline-block">R</span>}
        </button>
        <button onClick={unsettle} className="min-h-[52px] border-[3px] border-[#2E352F] bg-transparent px-2.5 text-xs font-bold text-[#A8B2A8] md:border-0 md:text-[15px]">
          <span className="md:hidden">NOPE</span>
          <span className="hidden md:inline">not tonight</span>
        </button>
      </div>
    </div>
  );

  // LAST PICK: did you play it since? (playtime when picked vs now)
  const since = last && lastItem ? sincePick(last, lastItem.playtimeMinutes) : null;
  const sinceText = !since
    ? ''
    : since.known
      ? since.played
        ? `PLAYED ${hoursOrMinutes(since.minutes)} SINCE. NICE.`
        : 'STILL SEALED. REMATCH?'
      : since.played
        ? `${hoursOrMinutes(since.minutes)} ON RECORD`
        : 'STILL SEALED. REMATCH?';
  const sinceColor = since && !since.played ? 'text-unplayed-amber' : 'text-unplayed-mint';
  const lastPlay = last && lastItem && (
    <PlayOrTonight item={lastItem} play={`classic-btn min-h-[40px] px-3 text-[13px] ${since && !since.played ? 'bg-unplayed-pink' : 'bg-unplayed-mint'}`} />
  );
  const lastStrip = last && lastItem && (
    <div aria-label="Last pick" className="hidden flex-wrap items-center gap-x-4 gap-y-2 border-2 border-dashed border-[#2E352F] bg-[#0B0C0B] px-3.5 py-2.5 text-[13px] md:col-span-2 md:flex">
      <span className="font-pixel text-[8px] text-[#A8B2A8]">LAST PICK</span>
      <span aria-hidden="true" className="block h-[66px] w-[46px] flex-none overflow-hidden border-2 border-black bg-[#1C211D] shadow-[3px_3px_0_#000]">
        <Art item={lastItem} className="h-full w-full object-cover" />
      </span>
      <span className="flex min-w-0 flex-col leading-snug">
        <span className="font-bold text-[#E8EDE8]">
          {lastItem.title.toUpperCase()} <span className="font-normal text-[#A8B2A8]">· picked {shortDate(last.at)}</span>
        </span>
        <span className={`font-bold ${sinceColor}`}>{sinceText}</span>
      </span>
      <span className="min-w-[200px] flex-1 italic text-[#C9D1C9]">
        {last.review ? <>“{last.review.line}” </> : null}
        <SteamRatingLine appId={last.appId} rating={lastItem?.steamRating} className="not-italic" />
      </span>
      {lastPlay}
      <a href={steamPage(last.appId)} target="_blank" rel="noopener noreferrer" className="text-[13px] font-bold text-unplayed-mint hover:text-unplayed-amber">
        STEAM PAGE ▸
      </a>
    </div>
  );

  // ---- phone: the filter grid and its menus
  const groupValue = (id: FilterGroupId) => {
    const g = FILTER_GROUPS.find((x) => x.id === id)!;
    const v = filters[id] ?? [];
    const lab = (x: string) => {
      const o = g.opts.find((o) => o[0] === x);
      return o ? o[2] ?? o[1] : x;
    };
    return !v.length ? 'ANY' : v.length === 1 ? lab(v[0]) : `${lab(v[0])} +${v.length - 1}`;
  };
  const gridButton = (id: FilterGroupId | 'mood' | 'rules', cap: string, value: string, on: boolean, wide = false) => {
    const isOpen = menu === id;
    return (
      <button
        key={id}
        onClick={() => setMenu(isOpen ? null : id)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={`flex min-h-[52px] min-w-0 flex-col items-start justify-center gap-[3px] border-2 px-2 py-1.5 text-left text-xs font-bold text-[#E8EDE8] ${wide ? 'col-span-3 min-h-[44px]' : ''} ${
          isOpen ? 'border-unplayed-mint shadow-[3px_3px_0_#000]' : on ? 'border-unplayed-pink bg-[#24162A] shadow-[3px_3px_0_#000]' : 'border-[#2E352F] bg-[#0B0C0B]'
        }`}
      >
        <span className={`font-pixel text-[9px] ${on ? 'text-unplayed-pink' : 'text-[#A8B2A8]'}`}>{cap}</span>
        <span className="flex w-full justify-between gap-1">
          <span className="truncate">{value}</span>
          <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
        </span>
      </button>
    );
  };
  const menuOption = (label: string, on: boolean, count: number | null, onClick: () => void) => (
    <button
      key={label}
      onClick={onClick}
      role="menuitemcheckbox"
      aria-checked={on}
      className={`flex min-h-[44px] items-center justify-between gap-1 border-2 px-2 text-left text-xs font-bold ${
        on ? 'border-unplayed-pink bg-unplayed-pink text-[#0B0C0B]' : count === 0 ? 'border-[#2E352F] bg-[#141614] text-[#7A837A]' : 'border-[#2E352F] bg-[#141614] text-[#E8EDE8]'
      }`}
    >
      <span>
        {on ? '■' : '□'} {label}
      </span>
      {count !== null && <span className={on ? 'text-[#0B0C0B]' : 'text-unplayed-amber'}>{count}</span>}
    </button>
  );
  let menuBody: { title: string; hint: string; options: JSX.Element[]; clear: () => void } | null = null;
  if (menu === 'mood') {
    menuBody = {
      title: 'MOOD',
      hint: 'pick any · same moods as the store',
      clear: () => toggleMood(null),
      options: MOODS.flatMap((m, k) => (m.id === null ? [] : [menuOption(m.label, moods.includes(m.id), moodCounts[k], () => toggleMood(m.id))])),
    };
  } else if (menu === 'rules') {
    menuBody = {
      title: 'RULES',
      hint: 'house rules',
      clear: () => {
        setRules({ whole: false, noRepeats: true });
        unsettle();
      },
      options: [menuOption('WHOLE LIBRARY', rules.whole, inv.counted.length, toggleWhole), menuOption('NO REPEATS', rules.noRepeats, null, toggleRepeats)],
    };
  } else if (menu) {
    const g = FILTER_GROUPS.find((x) => x.id === menu)!;
    const v = filters[g.id] ?? [];
    const counts = optionCounts(inv, poolRules, g);
    const set = (vals: string[]) => {
      setFilters((f) => ({ ...f, [g.id]: vals }));
      unsettle();
    };
    menuBody = {
      title: g.cap,
      hint: g.single ? 'pick one' : 'pick any',
      clear: () => set([]),
      options: g.opts.map(([val, label], k) => {
        const on = v.includes(val);
        return menuOption(label, on, counts[k], () => set(g.single ? (on ? [] : [val]) : on ? v.filter((x) => x !== val) : [...v, val]));
      }),
    };
  }

  const fitText = none
    ? rules.whole || anyFilter || moods.length
      ? 'NOTHING FITS ALL THAT'
      : 'NOTHING SEALED. RESPECT.'
    : `${pool.length.toLocaleString()} ${rules.whole ? 'GAME' : 'SEALED GAME'}${pool.length === 1 ? '' : 'S'}${anyFilter || moods.length ? ' FIT' : ' ON THE TABLE'}`;

  return (
    <section
      aria-labelledby="pick-h"
      className="classic-panel flex min-w-0 flex-col gap-3 px-3 pb-4 pt-[26px] md:grid md:grid-cols-[440px_minmax(0,1fr)] md:items-start xl:grid-cols-[524px_minmax(0,1fr)] md:gap-x-10 md:gap-y-6 md:px-8 md:pb-7 md:pt-10"
    >
      {visitor ? (
        <h2 id="pick-h" className="classic-tab bg-unplayed-mint text-[10px] md:text-xs">
          {visitor.tab}
        </h2>
      ) : (
        <h1 id="pick-h" className="classic-tab bg-unplayed-mint text-[10px] md:text-xs">
          TONIGHT'S PICK
        </h1>
      )}
      {visitor && (
        <span className="self-start bg-[#2E352F] px-2 py-1.5 font-pixel text-[8px] leading-none text-[#C9D1C9] md:hidden">{visitor.shelf}</span>
      )}
      {only && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-2 border-dashed border-unplayed-mint px-3 py-2 text-xs font-bold md:col-span-2">
          <span className="text-unplayed-mint">
            FROM YOUR PILE: {pileList.length} {pileList.length === 1 ? 'GAME' : 'GAMES'} FOR TONIGHT
          </span>
          <button onClick={leavePile} className="min-h-[32px] text-[#A8B2A8] hover:text-unplayed-amber">
            ALL GAMES ✕
          </button>
        </div>
      )}

      {/* phone: filters */}
      <div data-pick-menu className="relative md:hidden">
        <div role="group" aria-label="Filters" className="grid grid-cols-3 gap-1.5">
          {gridButton('mood', 'MOOD', moodValue, moods.length > 0)}
          {FILTER_GROUPS.map((g) => gridButton(g.id, g.cap, groupValue(g.id), (filters[g.id] ?? []).length > 0))}
          {!visitor && gridButton('rules', 'RULES', `${rules.whole ? 'WHOLE LIBRARY' : 'SEALED ONLY'} · ${rules.noRepeats ? 'NO REPEATS' : 'REPEATS OK'}`, rules.whole || !rules.noRepeats, true)}
        </div>
        {menuBody && (
          <div role="dialog" aria-label={menuBody.title} className="absolute -left-1 -right-1 top-[calc(100%+6px)] z-10 flex flex-col gap-2.5 border-[3px] border-unplayed-mint bg-[#0B0C0B] p-3 shadow-[6px_6px_0_#000]">
            <div className="flex items-baseline justify-between">
              <span className="font-pixel text-[9px] text-unplayed-mint">{menuBody.title}</span>
              <span className="text-[11px] text-[#A8B2A8]">{menuBody.hint}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5" role="menu">
              {menuBody.options}
            </div>
            <div className="grid grid-cols-[1fr_2fr] gap-2">
              <button onClick={menuBody.clear} className="min-h-[44px] border-2 border-[#2E352F] bg-transparent text-[13px] font-bold text-[#C9D1C9]">
                CLEAR
              </button>
              <button onClick={() => setMenu(null)} className="min-h-[44px] border-[3px] border-black bg-unplayed-mint text-[13px] font-bold text-[#0B0C0B]">
                SHOW {pool.length}
              </button>
            </div>
          </div>
        )}
      </div>
      <div
        aria-live="polite"
        className={`flex min-h-[34px] items-center justify-center gap-3 border-2 border-dashed text-[13px] font-bold md:hidden ${none ? 'border-[#FF3C38] text-[#FF3C38]' : 'border-[#2E352F] text-unplayed-amber'}`}
      >
        <span>{fitText}</span>
        {(anyFilter || moods.length > 0) && (
          <button
            onClick={() => {
              setFilters({});
              setMoods([]);
              unsettle();
            }}
            className="min-h-[32px] bg-transparent p-0 text-xs font-bold text-unplayed-mint"
          >
            RESET
          </button>
        )}
      </div>

      {/* desktop: set the roll, one line across the top (mood menu, house rules, how many fit) */}
      <div
        role="group"
        aria-label="Set the roll"
        className="hidden items-center gap-x-3.5 gap-y-2 border-b-2 border-dotted border-[#2E352F] pb-4 text-xs font-bold md:col-span-2 md:flex md:flex-wrap xl:flex-nowrap"
      >
        <div data-pick-menu className="relative">
          <button
            onClick={() => setMenu(menu === 'mood' ? null : 'mood')}
            aria-expanded={menu === 'mood'}
            aria-haspopup="true"
            className={`flex min-h-[44px] items-center gap-2.5 border-[3px] px-3 text-[13px] font-bold text-[#E8EDE8] ${
              menu === 'mood' ? 'border-unplayed-mint bg-[#0B0C0B] shadow-[3px_3px_0_#000]' : moods.length ? 'border-unplayed-pink bg-[#24162A]' : 'border-[#2E352F] bg-[#0B0C0B]'
            }`}
          >
            <span className={`font-pixel text-[8px] ${moods.length ? 'text-unplayed-pink' : 'text-[#A8B2A8]'}`}>MOOD</span>
            {moodValue}
            <span aria-hidden="true">{menu === 'mood' ? '▴' : '▾'}</span>
          </button>
          {menu === 'mood' && menuBody && (
            <div role="dialog" aria-label="Mood" className="absolute left-0 top-[calc(100%+6px)] z-20 flex w-[500px] flex-col gap-2.5 border-[3px] border-unplayed-pink bg-[#0B0C0B] p-3.5 shadow-[6px_6px_0_#000]">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-pixel text-[8px] text-unplayed-pink">MOOD · PICK ANY</span>
                <span className="text-[11px] font-normal text-[#A8B2A8]">{rules.whole ? 'games' : 'sealed games'} in each</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5" role="menu">
                {menuBody.options}
              </div>
              <div className="grid grid-cols-[1fr_2fr] gap-2">
                <button onClick={menuBody.clear} className="min-h-[40px] border-2 border-[#2E352F] bg-transparent text-[13px] font-bold text-[#C9D1C9]">
                  ANY MOOD
                </button>
                <button onClick={() => setMenu(null)} className="min-h-[40px] border-[3px] border-black bg-unplayed-mint text-[13px] font-bold text-[#0B0C0B]">
                  DONE · {pool.length.toLocaleString()} FIT
                </button>
              </div>
            </div>
          )}
        </div>
        <span aria-hidden="true" className="h-7 w-0.5 bg-[#2E352F]" />
        {visitor ? (
          <span className="bg-[#2E352F] px-2 py-1.5 font-pixel text-[8px] font-normal leading-none text-[#C9D1C9]">{visitor.shelf}</span>
        ) : (
          <>
            <span className="font-pixel text-[8px] font-normal text-[#A8B2A8]">HOUSE RULES</span>
            {ruleButton('WHOLE LIBRARY', rules.whole, toggleWhole)}
            {ruleButton('NO REPEATS', rules.noRepeats, toggleRepeats)}
          </>
        )}
        <span aria-live="polite" className={`ml-auto text-[13px] ${none ? 'text-[#FF3C38]' : 'text-unplayed-amber'}`}>
          {fitText}
        </span>
      </div>

      {/* the cases, and on desktop the reason under them */}
      <div className="flex flex-none flex-col items-center gap-4 md:pt-2">
        <div className="md:hidden">{cases('sm')}</div>
        <div className="hidden md:block">{cases('lg')}</div>
        {phase === 'shuffling' && <div className="md:hidden">{quipLine}</div>}
        <div className="hidden min-h-[40px] w-full md:block">{phase === 'shuffling' ? quipLine : reasonBlock}</div>
      </div>

      {/* phone: shuffle + last line, or the pick */}
      <div className="flex flex-col gap-3 md:hidden">
        {phase !== 'open' ? (
          <>
            {phase === 'choosing' ? (
              <p role="status" className="m-0 flex min-h-[52px] items-center justify-center text-base font-bold text-unplayed-amber">
                YOUR MOVE. TAP A CASE.
              </p>
            ) : (
              <button onClick={() => shuffle()} disabled={none || phase === 'shuffling'} className="classic-btn w-full bg-unplayed-pink text-base">
                SHUFFLE THE CASES
              </button>
            )}
            {last && lastItem && (
              <>
                <button
                  onClick={() => setLastOpen((o) => !o)}
                  aria-expanded={lastOpen}
                  className="flex min-h-[40px] items-center justify-center gap-2 bg-transparent text-xs font-bold text-[#A8B2A8]"
                >
                  <span className="font-pixel text-[7px]">LAST</span>
                  <span className="text-[#E8EDE8]">
                    {lastItem.title.toUpperCase()} · {shortDate(last.at)}
                  </span>
                  <span aria-hidden="true" className="text-unplayed-mint">
                    {lastOpen ? '▴' : '▸'}
                  </span>
                </button>
                {lastOpen && (
                  <div className="-mt-1.5 flex flex-col gap-1.5 border-2 border-dashed border-[#2E352F] bg-[#0B0C0B] px-3 py-2.5 text-xs">
                    <span className="flex items-center gap-3">
                      <span aria-hidden="true" className="block h-[56px] w-[39px] flex-none overflow-hidden border-2 border-black bg-[#1C211D]">
                        <Art item={lastItem} className="h-full w-full object-cover" />
                      </span>
                      <span className={`flex-1 font-bold ${sinceColor}`}>{sinceText}</span>
                      {lastPlay}
                    </span>
                    {last.review && <span className="italic text-[#C9D1C9]">“{last.review.line}”</span>}
                    <SteamRatingLine appId={last.appId} rating={lastItem?.steamRating} className="text-[13px]" />
                    <a href={steamPage(last.appId)} target="_blank" rel="noopener noreferrer" className="flex min-h-[32px] items-center font-bold text-unplayed-mint">
                      STEAM PAGE ▸
                    </a>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          revealed
        )}
      </div>

      {/* desktop: the copy + shuffle + house rules, or the pick */}
      <div className="hidden min-w-0 flex-col gap-3.5 md:flex">
        {phase === 'choosing' ? (
          <div role="status" className="flex flex-col gap-3.5">
            <h2 className="m-0 font-vt text-[56px] font-normal leading-[0.9] text-white [text-shadow:4px_4px_0_#000]">Your move. Open one.</h2>
            <p className="m-0 text-[#C9D1C9]">One of these is tonight. The other two never happened.</p>
            {!visitor && (
              <p className="m-0 flex items-center gap-2 text-sm font-bold text-unplayed-amber">
                CLICK A CASE, OR PRESS <span className="classic-key">1</span>
                <span className="classic-key">2</span>
                <span className="classic-key">3</span>
              </p>
            )}
          </div>
        ) : phase !== 'open' ? (
          <>
            <h2 className="m-0 font-vt text-[56px] font-normal leading-[0.9] text-white [text-shadow:4px_4px_0_#000]">Three cases. One tonight.</h2>
            <p className="m-0 text-[#C9D1C9]">
              {none
                ? rules.whole || moods.length || visitor
                  ? 'Nothing fits that mood. Try another, or ANY MOOD.'
                  : 'Nothing sealed on your shelves. Turn on WHOLE LIBRARY for a rematch.'
                : visitor
                  ? visitor.pulled(pool.length, moods.length > 0)
                  : `Pulled from your ${rules.whole ? 'whole library' : 'unplayed shelf'}: ${pool.length.toLocaleString()} ${pool.length === 1 ? 'game' : 'games'}${moods.length ? ' in the mood' : ''}. The covers stay sealed until you open one.`}
            </p>
            <button onClick={() => shuffle()} disabled={none || phase === 'shuffling'} className="classic-btn self-start bg-unplayed-pink">
              SHUFFLE THE CASES {!visitor && <span className="classic-key">SPACE</span>}
            </button>
          </>
        ) : (
          revealed
        )}
      </div>

      {reasonBlock && <div className="md:hidden">{reasonBlock}</div>}
      {lastStrip}
    </section>
  );
}
