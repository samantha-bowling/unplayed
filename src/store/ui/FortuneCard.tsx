import { useMemo, useState } from 'react';
import type { Inventory, StoreItem } from '../data/inventory';
import { buildMembership } from '../lib/membership';
import { dustGrade } from '../lib/dustGrade';
import { sfx } from '../engine/sfx';

interface Props {
  inventory: Inventory;
  /** Which card this is (0 = the first one pulled this visit); the fortunes come round in order. */
  draw?: number;
  onPick: (item: StoreItem) => void;
  /** Another quarter: back to the cabinet for a new reading (without it, the next card shows here). */
  onAgain?: () => void;
  onClose: () => void;
}

interface Fortune {
  kind: 'dna' | 'prophecy' | 'curse' | 'bob';
  number: string;
  body: string;
  item?: StoreItem;
  cta?: string;
}

const money = (cents: number) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * perforated, notched-corner ticket silhouette as a CSS polygon.
 * Concave corner notches + serrated top & bottom tear edges.
 */
const TICKET_CLIP = (() => {
  const pts: string[] = [];
  pts.push('0% 3.2%', '3.2% 2.6%', '5.2% 1.4%', '6.2% 0%');
  const teeth = 15;
  for (let i = 0; i < teeth; i++) {
    const a = 6.2 + ((93.8 - 6.2) * i) / teeth;
    const mid = 6.2 + ((93.8 - 6.2) * (i + 0.5)) / teeth;
    const b = 6.2 + ((93.8 - 6.2) * (i + 1)) / teeth;
    pts.push(`${a.toFixed(2)}% 0%`, `${mid.toFixed(2)}% 0.95%`, `${b.toFixed(2)}% 0%`);
  }
  pts.push('93.8% 0%', '94.8% 1.4%', '96.8% 2.6%', '100% 3.2%');
  pts.push('100% 96.8%', '96.8% 97.4%', '94.8% 98.6%', '93.8% 100%');
  for (let i = teeth - 1; i >= 0; i--) {
    const b = 6.2 + ((93.8 - 6.2) * (i + 1)) / teeth;
    const mid = 6.2 + ((93.8 - 6.2) * (i + 0.5)) / teeth;
    const a = 6.2 + ((93.8 - 6.2) * i) / teeth;
    pts.push(`${b.toFixed(2)}% 100%`, `${mid.toFixed(2)}% 99.05%`, `${a.toFixed(2)}% 100%`);
  }
  pts.push('6.2% 100%', '5.2% 98.6%', '3.2% 97.4%', '0% 96.8%');
  return `polygon(${pts.join(', ')})`;
})();

/** Real vintage monochrome woodcut vignette image for the back of the card (full text width). */
function FortuneVignette({ kind }: { kind: Fortune['kind'] }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}textures/fortune-vig-${kind}.png`}
      alt=""
      aria-hidden="true"
      className="block w-full h-auto mix-blend-multiply"
    />
  );
}

/**
 * Madame Poussière's vintage carnival fortune-machine two-sided fortune ticket:
 * - Authentic tall notched-corner & perforated cream cardstock (#f2f0db)
 * - Front: Dramatic Victorian woodcut "MADAME POUSSIÈRE SPEAKS" framing the oval zodiac medallion
 * - Back: Full-bleed "YOUR FORTUNE" layout with woodcut vignette, dense fortune prose,
 *   letterpress Library DNA bars, PLAY AGAIN!, Lucky Numbers, and UNPLAYED AMUSEMENTS INC. stamp.
 */
export function FortuneCard({ inventory, draw = 0, onPick, onAgain, onClose }: Props) {
  const [coin, setCoin] = useState(0);
  // pulled from the slot face up: the front first, then you turn it over for the fortune
  const [side, setSide] = useState<'back' | 'front'>('front');

  const data = useMemo(() => {
    const dna = buildMembership(inventory, {}).dna;
    const all = inventory.counted;
    const sealed = all.filter((i) => !i.played);
    const grade = inventory.total ? dustGrade(inventory) : null;
    const hours = Math.round(all.reduce((t, i) => t + i.playtimeMinutes, 0) / 60);
    const topDim = [...dna.dimensions].sort((a, b) => b.score - a.score)[0];

    const destiny =
      [...sealed].filter((i) => i.metacritic).sort((a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0))[0] ??
      [...sealed].filter((i) => i.releaseDate).sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))[0] ??
      sealed[0];

    const priciest = [...sealed]
      .filter((i) => (i.priceCents ?? 0) > 0)
      .sort((a, b) => (b.priceCents ?? 0) - (a.priceCents ?? 0))[0];
    const totalUnplayedCents = sealed.reduce((t, i) => t + (i.priceCents ?? 0), 0);

    const oldestYear = [...sealed]
      .filter((i) => i.releaseDate)
      .map((i) => Number(i.releaseDate!.slice(0, 4)))
      .sort((a, b) => a - b)[0];
    const lucky = [
      all.length % 99 || 13,
      sealed.length % 99 || 7,
      Math.round(grade?.average ?? 42),
      hours % 99 || 24,
      oldestYear ? oldestYear % 100 : 97,
    ];

    const fortunes: Fortune[] = [
      {
        kind: 'dna',
        number: '001',
        body: `The mists part and reveal you as ${dna.archetype}. ${dna.archetypeDescription} Across ${all.length} titles${inventory.playtimeHidden ? '' : ` and ${hours.toLocaleString()} hours logged`}, your strongest sign in the dust is ${topDim?.label ?? 'Mystery'} (${topDim?.score ?? 0}%). Remember: he who foresees a Steam sale three days in advance still buys four more games anyway.`,
      },
      destiny
        ? {
            kind: 'prophecy',
            number: '019',
            body: `You may be riding the winds of procrastination. Long ago you acquired "${destiny.title}"${destiny.releaseDate ? ` (${destiny.releaseDate.slice(0, 4)})` : ''} and left it sealed in the shrinkwrap.${destiny.metacritic ? ` Even the critics scored it ${destiny.metacritic}.` : ''} Everything rises to the top of the backlog, yet must someday be installed. Tear open the cellophane before midnight — Madame Poussière does not refund quarters.`,
            item: destiny,
            cta: `Accept Destiny: ${destiny.title.split(':')[0].slice(0, 22)} ▸`,
          }
        : {
            kind: 'prophecy',
            number: '019',
            body: 'Madame Poussière gazes deeply into the crystal ball and sees zero unopened games resting upon your shelves. This is deeply unsettling to the spirits of the Backlog Annex. You have broken the ancient curse of the impulse bundle, though the machine still insists you leave a quarter for your troubles.',
          },
      priciest && priciest.priceCents
        ? {
            kind: 'curse',
            number: '047',
            body: `I see ${money(priciest.priceCents)} floating untouched in the ether — "${priciest.title}" rests in darkness with zero minutes logged. Across all ${sealed.length} sealed boxes in your care, ${money(totalUnplayedCents)} at today's prices sleeps quietly beneath plastic. As the blessings of an 80% off weekend have a beginning, so too must they find an end. Play one title to lift the hex.`,
            item: priciest,
            cta: `Break the Curse: ${priciest.title.split(':')[0].slice(0, 20)} ▸`,
          }
        : {
            kind: 'curse',
            number: '047',
            body: `I see ${sealed.length} sealed boxes humming quietly in the fluorescent dark. Every seasonal sale felt completely reasonable at the time, and every bundle whispered that you would surely have a free weekend next month. The ether remembers every checkout screen, and patience alone will not clear your shelves.`,
          },
      {
        kind: 'bob',
        number: '???',
        body: '"YOU WILL EAT SAM\'S YOGURT FROM THE BREAKROOM FRIDGE AGAIN BEFORE FRIDAY. ALSO THE SPIRITS SAY TELL HER THE TOASTER IS COMPLETELY FINE AND THE SMOKE WAS NORMAL. DO NOT CHECK THE SECURITY TAPE. — DEFINITELY MADAME POUSSIÈRE (AND NOT BOB FROM NIGHT SHIFT)."',
      },
    ];

    return { dna, fortunes, lucky };
  }, [inventory]);

  const current = data.fortunes[(draw + coin) % data.fortunes.length];
  const isBob = current.kind === 'bob';
  const paperBg = isBob ? '#fff5c8' : '#f2f0db';

  const nextCoin = () => {
    if (onAgain) return onAgain();
    sfx.flicker();
    setCoin((c) => c + 1);
    setSide('front');
  };
  const turn = () => {
    sfx.rustle();
    setSide((v) => (v === 'back' ? 'front' : 'back'));
  };

  return (
    <div
      className="pointer-events-auto relative flex w-full max-w-[560px] flex-col items-center gap-3"
      role="dialog"
      aria-label="Madame Poussière Fortune Card"
    >
      {/* One ticket, both sides: it turns over in place */}
      <div className="relative h-[486px] w-[264px]" style={{ perspective: 1400 }}>
        <div
          className="relative h-full w-full motion-safe:transition-transform motion-safe:duration-700"
          style={{ transformStyle: 'preserve-3d', transform: side === 'back' ? 'rotateY(180deg)' : 'none' }}
        >
        {/* FRONT: "MADAME POUSSIÈRE SPEAKS" */}
        <div
          className="absolute inset-0"
          style={{ filter: 'drop-shadow(5px 6px 0 rgba(0,0,0,0.85))', backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
          aria-hidden={side === 'back'}
        >
          <div
            className="relative flex h-[486px] w-full flex-col items-center justify-between px-2.5 py-3 text-[#1b1c17]"
            style={{ backgroundColor: '#f2f0db', clipPath: TICKET_CLIP }}
          >
            {/* Top triple ink rule bars */}
            <div className="w-full space-y-[2.5px] pt-1">
              <div className="h-[3.5px] w-full bg-[#1b1c17]" />
              <div className="h-[1.5px] w-full bg-[#1b1c17]" />
              <div className="h-[3px] w-full bg-[#1b1c17]" />
            </div>

            {/* Dramatic Victorian Woodcut arched MADAME POUSSIÈRE header */}
            <svg viewBox="0 0 236 82" className="w-full overflow-visible" aria-hidden="true">
              <defs>
                <path id="mp-top-arc" d="M 4,76 Q 118,32 232,76" />
              </defs>
              {/* Ornate MADAME crest banner */}
              <g>
                <line x1="6" y1="8" x2="54" y2="8" stroke="#1b1c17" strokeWidth="1.8" />
                <line x1="12" y1="11.5" x2="48" y2="11.5" stroke="#1b1c17" strokeWidth="0.9" />
                <polygon points="58,8 62,4.5 66,8 62,11.5" fill="#1b1c17" />
                <text
                  x="118"
                  y="12.5"
                  textAnchor="middle"
                  fill="#1b1c17"
                  fontSize="12.5"
                  fontWeight="900"
                  letterSpacing="3.4"
                  fontFamily="Georgia, 'Times New Roman', serif"
                >
                  MADAME
                </text>
                <polygon points="170,8 174,4.5 178,8 174,11.5" fill="#1b1c17" />
                <line x1="182" y1="8" x2="230" y2="8" stroke="#1b1c17" strokeWidth="1.8" />
                <line x1="188" y1="11.5" x2="224" y2="11.5" stroke="#1b1c17" strokeWidth="0.9" />
              </g>
              {/* Small stars tucked into top-left & top-right pockets */}
              <path d="M14 26 l2 4 l4 2 l-4 2 l-2 4 l-2 -4 l-4 -2 l4 -2 z" fill="#1b1c17" />
              <path d="M222 26 l2 4 l4 2 l-4 2 l-2 4 l-2 -4 l-4 -2 l4 -2 z" fill="#1b1c17" />
              {/* Heavy chunky woodcut POUSSIÈRE with clean clearance below MADAME */}
              <g transform="translate(0, 2) scale(1.01, 1.22)" style={{ transformOrigin: '118px 60px' }}>
                <text
                  fill="#1b1c17"
                  stroke="#1b1c17"
                  strokeWidth="1.45"
                  strokeLinejoin="round"
                  fontSize="28.5"
                  fontWeight="900"
                  letterSpacing="0.4"
                  fontFamily="Georgia, 'Times New Roman', serif"
                >
                  <textPath href="#mp-top-arc" startOffset="50%" textAnchor="middle">
                    POUSSIÈRE
                  </textPath>
                </text>
                <text
                  fill="none"
                  stroke="#f2f0db"
                  strokeWidth="0.45"
                  fontSize="28.5"
                  fontWeight="900"
                  letterSpacing="0.4"
                  fontFamily="Georgia, 'Times New Roman', serif"
                >
                  <textPath href="#mp-top-arc" startOffset="50%" textAnchor="middle">
                    POUSSIÈRE
                  </textPath>
                </text>
              </g>
            </svg>

            {/* Full-width busy zodiac-ring medallion with dense starburst spandrels */}
            <div className="relative flex h-[270px] w-[228px] items-center justify-center">
              <svg viewBox="0 0 228 270" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
                {/* Dense black corner spandrel panels */}
                <g fill="#1b1c17">
                  <polygon points="0,2 68,2 0,88" />
                  <polygon points="228,2 160,2 228,88" />
                  <polygon points="0,268 68,268 0,182" />
                  <polygon points="228,268 160,268 228,182" />
                </g>
                {/* Dense multi-ray woodcut sunbursts cut into all 4 corners */}
                <g stroke="#f2f0db" strokeWidth="1.6">
                  <line x1="2" y1="4" x2="38" y2="44" />
                  <line x1="2" y1="18" x2="30" y2="52" />
                  <line x1="2" y1="36" x2="22" y2="62" />
                  <line x1="16" y1="2" x2="46" y2="34" />
                  <line x1="34" y1="2" x2="54" y2="22" />

                  <line x1="226" y1="4" x2="190" y2="44" />
                  <line x1="226" y1="18" x2="198" y2="52" />
                  <line x1="226" y1="36" x2="206" y2="62" />
                  <line x1="212" y1="2" x2="182" y2="34" />
                  <line x1="194" y1="2" x2="174" y2="22" />

                  <line x1="2" y1="266" x2="38" y2="226" />
                  <line x1="2" y1="252" x2="30" y2="218" />
                  <line x1="2" y1="234" x2="22" y2="208" />
                  <line x1="16" y1="268" x2="46" y2="236" />
                  <line x1="34" y1="268" x2="54" y2="248" />

                  <line x1="226" y1="266" x2="190" y2="226" />
                  <line x1="226" y1="252" x2="198" y2="218" />
                  <line x1="226" y1="234" x2="206" y2="208" />
                  <line x1="212" y1="268" x2="182" y2="236" />
                  <line x1="194" y1="268" x2="174" y2="248" />
                </g>
                {/* Ornate multi-ring zodiac wheel */}
                <ellipse cx="114" cy="135" rx="110" ry="131" fill="#f2f0db" stroke="#1b1c17" strokeWidth="3" />
                <ellipse cx="114" cy="135" rx="105" ry="126" fill="none" stroke="#1b1c17" strokeWidth="1" strokeDasharray="3 2" />
                <ellipse cx="114" cy="135" rx="87" ry="108" fill="none" stroke="#1b1c17" strokeWidth="2.2" />
                <ellipse cx="114" cy="135" rx="83" ry="104" fill="none" stroke="#1b1c17" strokeWidth="0.9" />
                {/* 12 busy zodiac wheel compartments with alternating woodcut stars, moons & mystic eyes */}
                {Array.from({ length: 12 }).map((_, i) => {
                  const ang = (i * Math.PI) / 6;
                  const x1 = 114 + Math.cos(ang) * 87;
                  const y1 = 135 + Math.sin(ang) * 108;
                  const x2 = 114 + Math.cos(ang) * 110;
                  const y2 = 135 + Math.sin(ang) * 131;
                  const mid = ang + Math.PI / 12;
                  const cx = 114 + Math.cos(mid) * 98;
                  const cy = 135 + Math.sin(mid) * 119;
                  const deg = (mid * 180) / Math.PI + 90;
                  return (
                    <g key={i}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1b1c17" strokeWidth="1.6" />
                      <g transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
                        {i % 3 === 0 ? (
                          <path d="M0,-6 L1.8,-1.8 L6,0 L1.8,1.8 L0,6 L-1.8,1.8 L-6,0 L-1.8,-1.8 Z" fill="#1b1c17" />
                        ) : i % 3 === 1 ? (
                          <path d="M2,-5 A5,5 0 1,0 2,5 A3.5,3.5 0 1,1 2,-5 Z" fill="#1b1c17" />
                        ) : (
                          <g fill="none" stroke="#1b1c17" strokeWidth="1.2">
                            <path d="M-6,0 Q0,-4.5 6,0 Q0,4.5 -6,0 Z" />
                            <circle cx="0" cy="0" r="1.7" fill="#1b1c17" />
                          </g>
                        )}
                        <circle cx="-7.5" cy="0" r="1.1" fill="#1b1c17" />
                        <circle cx="7.5" cy="0" r="1.1" fill="#1b1c17" />
                      </g>
                    </g>
                  );
                })}
                {/* 4 cardinal diamond finials */}
                <polygon points="114,0 119,4.5 114,9 109,4.5" fill="#1b1c17" />
                <polygon points="114,261 119,265.5 114,270 109,265.5" fill="#1b1c17" />
                <polygon points="0,135 4.5,130.5 9,135 4.5,139.5" fill="#1b1c17" />
                <polygon points="219,135 223.5,130.5 228,135 223.5,139.5" fill="#1b1c17" />
              </svg>

              <img
                src={`${import.meta.env.BASE_URL}textures/madame-poussiere-woodcut.png`}
                alt="Madame Poussière woodcut portrait"
                className="relative z-10 h-[206px] w-[166px] object-contain mix-blend-multiply"
              />
            </div>

            {/* Massive dramatic woodcut SPEAKS sitting cleanly below the medallion */}
            <svg viewBox="0 0 236 60" className="w-full overflow-visible" aria-hidden="true">
              <defs>
                <path id="mp-bot-arc" d="M 6,24 Q 118,58 230,24" />
              </defs>
              {/* Side flourishes tucked cleanly into bottom corners */}
              <path d="M12 46 l2 4 l4 2 l-4 2 l-2 4 l-2 -4 l-4 -2 l4 -2 z" fill="#1b1c17" />
              <path d="M224 46 l2 4 l4 2 l-4 2 l-2 4 l-2 -4 l-4 -2 l4 -2 z" fill="#1b1c17" />
              <g transform="translate(0, 7) scale(1.03, 1.38)" style={{ transformOrigin: '118px 38px' }}>
                <text
                  fill="#1b1c17"
                  stroke="#1b1c17"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                  fontSize="37"
                  fontWeight="900"
                  letterSpacing="2"
                  fontFamily="Georgia, 'Times New Roman', serif"
                >
                  <textPath href="#mp-bot-arc" startOffset="50%" textAnchor="middle">
                    SPEAKS
                  </textPath>
                </text>
                <text
                  fill="none"
                  stroke="#f2f0db"
                  strokeWidth="0.5"
                  fontSize="37"
                  fontWeight="900"
                  letterSpacing="2"
                  fontFamily="Georgia, 'Times New Roman', serif"
                >
                  <textPath href="#mp-bot-arc" startOffset="50%" textAnchor="middle">
                    SPEAKS
                  </textPath>
                </text>
              </g>
            </svg>

            {/* Bottom triple ink rule bars */}
            <div className="w-full space-y-[2.5px] pb-1">
              <div className="h-[3px] w-full bg-[#1b1c17]" />
              <div className="h-[1.5px] w-full bg-[#1b1c17]" />
              <div className="h-[3.5px] w-full bg-[#1b1c17]" />
            </div>

            <span
              className="pointer-events-none absolute right-[3px] bottom-[56px] text-[6.5px] font-bold tracking-wider text-[#1b1c17]/80"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              Unplayed Amusements Inc.
            </span>
          </div>
        </div>

        {/* BACK: "YOUR FORTUNE" */}
        <div
          className="absolute inset-0"
          style={{ filter: 'drop-shadow(5px 6px 0 rgba(0,0,0,0.85))', backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
          aria-hidden={side === 'front'}
        >
          <div
            className="relative flex h-[486px] w-full flex-col justify-between px-4 py-3.5 text-[#1b1c17]"
            style={{ backgroundColor: paperBg, clipPath: TICKET_CLIP }}
          >
            {/* Header: YOUR FORTUNE in big chunky vintage crimson */}
            <div className="pt-1 text-center">
              <h2
                className="text-[21px] font-black leading-none tracking-[0.04em] text-[#a32624]"
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                {isBob ? 'CARD JAMMED!' : 'YOUR FORTUNE'}
              </h2>
            </div>

            {/* Vintage woodcut vignette box */}
            <div className="mt-1.5">
              <FortuneVignette kind={current.kind} />
            </div>

            {/* Full dense justified fortune prose + letterpress DNA bars */}
            <div className="mt-2 flex flex-1 flex-col justify-between overflow-hidden">
              <p className="text-justify font-sans text-[11px] font-medium leading-[1.36] tracking-[-0.01em] text-[#1a1916]">
                {current.body}
              </p>

              {!isBob && (
                <div className="my-2 border-t border-b border-[#1b1c17]/35 py-1.5">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {data.dna.dimensions.slice(0, 6).map((d) => (
                      <div key={d.label} className="font-mono text-[8.5px] leading-none">
                        <div className="flex justify-between font-bold text-[#1b1c17]">
                          <span className="truncate">{d.label.toUpperCase()}</span>
                          <span>{d.score}</span>
                        </div>
                        <div className="mt-0.5 h-[4px] w-full bg-[#1b1c17]/15">
                          <div
                            className="h-full bg-[#1b1c17]"
                            style={{ width: `${Math.max(4, Math.min(100, d.score))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* PLAY AGAIN! + Lucky Numbers + Red Publisher Stamp */}
            <div className="pb-1 text-center">
              <button
                type="button"
                onClick={nextCoin}
                className="cursor-pointer bg-transparent p-0 text-[15px] font-black leading-tight tracking-[0.05em] text-[#a32624] hover:underline"
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                PLAY AGAIN!
              </button>
              <p className="mt-0.5 font-sans text-[10px] font-bold text-[#1b1c17]">
                Your Lucky Numbers: {data.lucky.map((n) => String(n).padStart(2, '0')).join(', ')}
              </p>
              <p
                className="mt-1 text-[13.5px] font-black uppercase leading-none tracking-[0.02em] text-[#a32624]"
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                UNPLAYED AMUSEMENTS <span className="text-[8px]">INC.</span>
              </p>
              <p className="mt-0.5 font-serif text-[9px] leading-tight text-[#7d2c28]">
                Backlog Annex · Est. 1994
              </p>
              <p className="mt-0.5 font-mono text-[7.5px] font-bold tracking-[0.1em] text-[#7d2c28]/90">
                FORTUNE NO. {current.number} · FOR ENTERTAINMENT PURPOSES ONLY
              </p>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Action bar underneath the ticket */}
      <div className="flex w-full max-w-[530px] flex-wrap items-center justify-center gap-2 font-mono">
        {side === 'front' ? (
          <button
            onClick={turn}
            autoFocus
            className="flex-1 border-2 border-black bg-[#ffd866] px-3 py-1.5 text-xs font-bold uppercase text-black shadow-[3px_3px_0_#000] hover:bg-[#f2f0db]"
          >
            Read your fortune ↻
          </button>
        ) : (
          <>
            {current.item && current.cta && (
              <button
                onClick={() => onPick(current.item!)}
                className="w-full border-2 border-black bg-[#a3f7bf] px-3 py-1.5 text-xs font-bold uppercase text-black shadow-[3px_3px_0_#000] hover:bg-[#ffd866]"
              >
                {current.cta}
              </button>
            )}
            <button
              onClick={turn}
              className="border-2 border-black bg-[#f2f0db] px-3 py-1.5 text-xs font-bold uppercase text-black shadow-[3px_3px_0_#000]"
            >
              Turn over ↻
            </button>
            <button
              onClick={nextCoin}
              className="flex-1 border-2 border-black bg-[#ffd866] px-3 py-1.5 text-xs font-bold uppercase text-black shadow-[3px_3px_0_#000] hover:bg-[#f2f0db]"
            >
              Another quarter (25¢) ▸
            </button>
          </>
        )}
        <button
          onClick={onClose}
          className="border-2 border-black bg-[#f6f3ea] px-3 py-1.5 text-xs font-bold uppercase text-black shadow-[3px_3px_0_#000] hover:bg-[#e8e2d0]"
        >
          Keep Card ✕
        </button>
      </div>
    </div>
  );
}
