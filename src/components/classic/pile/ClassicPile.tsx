import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useUserGames } from '@/hooks/use-user-games';
import { useDustBreakdowns } from '@/hooks/use-dust-breakdowns';
import { useUserGameActions } from '@/hooks/use-user-game-actions';
import { buildInventory, type StoreItem } from '@/store/data/inventory';
import { usd } from '@/lib/damage';
import { safeStorage } from '@/lib/safe-storage';
import { deck, factorBars, pileGames, readPile, savePile, shortlist, swipe, yearsOld, type PileDay, type PileSort } from '@/lib/pile';
import SteamLoader from '@/components/SteamLoader';
import { hours, steamPage } from '../parts';
import { TONE_COLOR, ratingView } from '@/lib/steam-rating';
import { releaseYear } from '@/utils/date-only';
import { useClaimMusicKeys } from '@/context/AudioPlayerContext';

/**
 * The Pile (board PhonePile): your sealed games as a deck of cards. Swipe right for TONIGHT, left
 * for LATER (back of the deck until tomorrow); tap to flip it for why it's dusty. Tonight's shortlist
 * sits above the tabs, and PICK FROM THESE opens Tonight's pick drawing from just those.
 * Works on desktop too (buttons and the arrow keys), at phone width.
 */

const SWIPE_AT = 90;
// the Pile's own keys: the header music leaves them alone here
const PILE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', ' '];
const TINTS = ['#3A2E1C', '#1E3236', '#3B2433', '#2A2A3E', '#2E3A2A'];
const SORT_KEY = 'unplayed:pile:sort';

export default function ClassicPile() {
  const { user } = useAuth();
  const { data: rows, isLoading } = useUserGames();
  const { data: breakdowns } = useDustBreakdowns();
  const { setHidden } = useUserGameActions();
  const inv = useMemo(() => buildInventory(rows ?? []), [rows]);
  const [sort, setSort] = useState<PileSort>(() => (safeStorage.get(SORT_KEY) === 'dustiest' ? 'dustiest' : 'oldest'));
  const [pile, setPile] = useState<PileDay>(() => readPile(user?.id ?? ''));
  const [flipped, setFlipped] = useState(false);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const start = useRef<{ x: number; moved: boolean } | null>(null);

  useEffect(() => {
    if (user) setPile(readPile(user.id));
  }, [user]);
  useEffect(() => {
    safeStorage.set(SORT_KEY, sort);
  }, [sort]);

  const cards = useMemo(() => deck(inv, sort, pile), [inv, sort, pile]);
  const total = useMemo(() => pileGames(inv).length, [inv]);
  const tonight = useMemo(() => shortlist(inv, pile), [inv, pile]);
  const card = cards[0] ?? null;
  const cardRating = ratingView(card?.steamRating);
  const byApp = useMemo(() => new Map((breakdowns ?? []).map((b) => [b.gameId, b])), [breakdowns]);
  const sorted = total - cards.length;

  const decide = (right: boolean) => {
    if (!card || !user || leaving) return;
    setLeaving(true);
    setDx(right ? 460 : -460);
    window.setTimeout(() => {
      const next = swipe(pile, card.key, right);
      savePile(user.id, next);
      setPile(next);
      setDx(0);
      setFlipped(false);
      setLeaving(false);
    }, reduced() ? 0 : 220);
  };

  const ignore = async () => {
    if (!card) return;
    try {
      await setHidden(card.key, true);
      toast('Ignored', { description: `${card.title} is out of the pile, the picker and the counts. The Library can bring it back.` });
      setFlipped(false);
    } catch {
      toast.error("Couldn't ignore that", { description: 'Try again in a moment.' });
    }
  };

  const restart = () => {
    if (!user) return;
    const next = { ...pile, later: [] };
    savePile(user.id, next);
    setPile(next);
  };

  // arrow keys on a keyboard: ← later, → tonight, ↑/space flip
  // the header music leaves these keys alone here (they also played/paused, seeked and turned it up)
  useClaimMusicKeys(PILE_KEYS);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'ArrowRight') decide(true);
      else if (e.key === 'ArrowLeft') decide(false);
      else if (e.key === 'ArrowUp' || e.key === ' ') {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  if (isLoading) {
    return (
      <div className="classic-page flex-grow py-24">
        <SteamLoader message="Stacking the pile…" />
      </div>
    );
  }

  const stamp = dx > 40 ? 'TONIGHT' : dx < -40 ? 'LATER' : '';
  const b = card ? factorBars(byApp.get(card.appId)) : null;
  const age = card ? yearsOld(card) : null;
  const sortBtn = (on: boolean) => `min-h-[36px] px-2.5 text-[11px] font-bold ${on ? 'bg-unplayed-amber text-[#0B0C0B]' : 'text-[#A8B2A8]'}`;

  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex w-full max-w-[440px] flex-col gap-3 px-4 pb-24 pt-4 md:gap-3.5 md:pb-28 md:pt-10">
        <header className="flex items-center justify-between">
          <h1 className="m-0 font-pixel text-[13px] text-[#FF3C38] md:text-base">THE PILE</h1>
          <div role="group" aria-label="Order" className="flex border-2 border-[#2E352F]">
            <button className={sortBtn(sort === 'oldest')} aria-pressed={sort === 'oldest'} onClick={() => setSort('oldest')}>
              OLDEST
            </button>
            <button className={sortBtn(sort === 'dustiest')} aria-pressed={sort === 'dustiest'} onClick={() => setSort('dustiest')}>
              DUSTIEST
            </button>
          </div>
        </header>
        <p className="m-0 text-xs text-[#A8B2A8]">
          <span className="font-bold text-[#C9D1C9]">
            {total ? `${Math.min(sorted + 1, total)} / ${total} ${sort === 'dustiest' ? 'DUSTIEST' : 'OLDEST'}` : 'NOTHING SEALED'}
          </span>{' '}
          · Swipe right for tonight, left for later (back of the deck till tomorrow). Tap the card to flip it.
        </p>

        {card ? (
          <>
            <div className="relative h-[clamp(360px,calc(100dvh-330px),500px)] md:h-[clamp(360px,calc(100dvh-440px),500px)] touch-none select-none">
              <div aria-hidden="true" className="absolute inset-0 translate-x-2 translate-y-2.5 rotate-3 border-[3px] border-black bg-[#1A1D1A] shadow-[6px_6px_0_#000]" />
              <div aria-hidden="true" className="absolute inset-0 translate-x-1 translate-y-[5px] -rotate-[1.5deg] border-[3px] border-black bg-[#171A17] shadow-[6px_6px_0_#000]" />
              <div
                role="group"
                aria-label={`${card.title}. Swipe right for tonight, left for later.`}
                className="absolute inset-0 cursor-grab overflow-hidden border-[3px] border-black bg-[#141614] shadow-[6px_6px_0_#000]"
                style={{ transform: `translateX(${dx}px) rotate(${dx / 18}deg)`, transition: dragging ? 'none' : 'transform .22s ease-out' }}
                onPointerDown={(e) => {
                  if ((e.target as Element).closest('button,a')) return;
                  start.current = { x: e.clientX, moved: false };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDragging(true);
                }}
                onPointerMove={(e) => {
                  if (!start.current) return;
                  const d = e.clientX - start.current.x;
                  if (Math.abs(d) > 6) start.current.moved = true;
                  setDx(d);
                }}
                onPointerUp={() => {
                  const s = start.current;
                  start.current = null;
                  setDragging(false);
                  if (!s) return;
                  if (dx > SWIPE_AT) return decide(true);
                  if (dx < -SWIPE_AT) return decide(false);
                  setDx(0);
                  if (!s.moved) setFlipped((f) => !f);
                }}
                onPointerCancel={() => {
                  start.current = null;
                  setDragging(false);
                  setDx(0);
                }}
              >
                {!flipped ? (
                  <>
                    <div className="relative flex h-[52%] items-center justify-center border-b-[3px] border-black" style={{ background: `repeating-linear-gradient(135deg, ${TINTS[sorted % TINTS.length]} 0 14px, #222622 14px 28px)` }}>
                      {(card.capsuleUrl || card.headerUrl || card.coverUrl) && (
                        <img src={card.capsuleUrl || card.headerUrl || card.coverUrl} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
                      )}
                      {age !== null && (
                        <span className="absolute left-2.5 top-2.5 bg-[#FF3C38] px-[7px] py-1.5 font-pixel text-[9px] text-[#0B0C0B] shadow-[3px_3px_0_#000]">{age} YRS</span>
                      )}
                      {cardRating && cardRating.tone !== 'few' ? (
                        <span
                          className="absolute right-2.5 top-2.5 px-[7px] py-[3px] text-[13px] font-bold text-[#0B0C0B] shadow-[3px_3px_0_#000]"
                          style={{ background: TONE_COLOR[cardRating.tone] }}
                          title={cardRating.label}
                        >
                          {cardRating.big}
                        </span>
                      ) : null}
                      <span
                        aria-hidden="true"
                        className="absolute bottom-[18px] left-1/2 -translate-x-1/2 -rotate-[8deg] border-4 bg-black/60 px-2.5 py-2 font-pixel text-lg"
                        style={{ opacity: stamp ? 1 : 0, borderColor: dx > 0 ? '#A3F7BF' : '#FF3C38', color: dx > 0 ? '#A3F7BF' : '#FF3C38' }}
                      >
                        {stamp}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 p-3.5">
                      <h2 className="m-0 line-clamp-2 font-vt text-[40px] font-normal uppercase leading-[0.9] text-white">{card.title}</h2>
                      <div className="flex flex-wrap gap-1.5">
                        {card.tags.slice(0, 4).map((t) => (
                          <span key={t} className="border-2 border-[#2E352F] px-1.5 py-0.5 text-[11px] font-bold uppercase text-[#C9D1C9]">
                            {t}
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-bold text-[#A8B2A8]">DUST</span>
                        <span className="h-2.5 flex-1 border-2 border-[#2E352F] bg-black">
                          <span className="block h-full" style={{ width: `${Math.min(100, card.dustScore ?? 0)}%`, background: (card.dustScore ?? 0) >= 60 ? '#FF3C38' : '#FFD866' }} />
                        </span>
                        <span className="font-bold text-unplayed-amber">{card.dustScore ?? 0}</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <Back card={card} bars={b} onIgnore={ignore} />
                )}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <button onClick={() => decide(false)} aria-label="Later" className="min-h-[56px] border-[3px] border-[#2E352F] bg-[#141614] text-sm font-bold text-[#E8EDE8]">
                ◀ LATER
              </button>
              <button onClick={() => setFlipped((f) => !f)} aria-label="Flip card" className="min-h-[56px] border-[3px] border-[#2E352F] bg-[#141614] text-sm font-bold text-[#C9D1C9]">
                FLIP
              </button>
              <button onClick={() => decide(true)} aria-label="Tonight" className="min-h-[56px] border-[3px] border-black bg-unplayed-mint text-sm font-bold text-[#0B0C0B] shadow-[4px_4px_0_#000]">
                TONIGHT ▶
              </button>
            </div>
          </>
        ) : (
          <div className="flex h-[clamp(360px,calc(100dvh-330px),500px)] md:h-[clamp(360px,calc(100dvh-440px),500px)] flex-col items-center justify-center gap-3.5 border-[3px] border-dashed border-[#2E352F] px-6 text-center">
            <span className="font-pixel text-xs text-unplayed-amber">{total ? 'PILE SORTED' : 'NOTHING IN THE WRAP'}</span>
            <span className="font-vt text-[40px] leading-none">
              {total ? `${tonight.length} for tonight, ${pile.later.length} for later` : 'You played everything. We\'re framing this.'}
            </span>
            {pile.later.length > 0 && (
              <button onClick={restart} className="min-h-[48px] border-[3px] border-[#2E352F] px-4 font-bold text-unplayed-mint">
                GO AGAIN
              </button>
            )}
          </div>
        )}
      </main>

      {user && (
        <div className="fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 flex items-center gap-2.5 border-t-[3px] border-[#2E352F] bg-[#070807] px-4 py-2.5 md:bottom-0">
          <div className="mx-auto flex w-full max-w-[440px] items-center gap-2.5">
            <span className="flex-none font-pixel text-[8px] text-unplayed-mint">TONIGHT ({tonight.length})</span>
            <span className="min-w-0 flex-1 truncate text-xs font-bold">{tonight.length ? tonight.map((g) => g.title).join(' · ') : 'Swipe right on something.'}</span>
            {tonight.length > 0 && (
              <Link to="/?from=pile" className="flex-none text-xs font-bold text-unplayed-mint hover:text-unplayed-amber">
                PICK FROM THESE ▸
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Back({ card, bars, onIgnore }: { card: StoreItem; bars: ReturnType<typeof factorBars>; onIgnore: () => void }) {
  const year = releaseYear(card.releaseDate);
  return (
    <div className="flex h-full flex-col gap-3 bg-[#0F110F] p-4">
      <span className="font-pixel text-[9px] text-[#A8B2A8]">WHY IT'S DUSTY</span>
      <h2 className="m-0 line-clamp-2 font-vt text-[32px] font-normal uppercase leading-[0.9]">{card.title}</h2>
      {bars ? (
        bars.map((f) => (
          <div key={f.label} className="grid grid-cols-[92px_1fr_36px] items-center gap-2.5">
            <span className="text-xs font-bold">{f.label}</span>
            <span className="h-3 border-2 border-[#2E352F] bg-black">
              <span className="block h-full" style={{ width: `${Math.round(f.width * 100)}%`, background: f.color }} />
            </span>
            <span className="text-right text-xs font-bold text-[#C9D1C9]">{f.value.toFixed(0)}</span>
          </div>
        ))
      ) : (
        <p className="m-0 text-xs text-[#A8B2A8]">No breakdown yet: the dust gets worked out in the background.</p>
      )}
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1 text-[13px]">
        <dt className="text-[#A8B2A8]">RELEASED</dt>
        <dd className="m-0 font-bold">{year ?? '—'}</dd>
        <dt className="text-[#A8B2A8]">PRICE TODAY</dt>
        <dd className="m-0 font-bold">{card.priceCents == null ? '—' : card.priceCents === 0 ? 'FREE' : usd(card.priceCents)}</dd>
        <dt className="text-[#A8B2A8]">YOUR HOURS</dt>
        <dd className="m-0 font-bold">{hours(card.playtimeMinutes)}</dd>
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1">
        <a href={steamPage(card.appId)} target="_blank" rel="noopener noreferrer" className="min-h-[40px] content-center text-xs font-bold text-unplayed-mint">
          STEAM PAGE ▸
        </a>
        <button onClick={onIgnore} className="min-h-[40px] text-xs font-bold text-[#A8B2A8] underline decoration-dotted underline-offset-4 hover:text-unplayed-amber">
          IGNORE (out of the pile, the picker and the counts)
        </button>
      </div>
    </div>
  );
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
