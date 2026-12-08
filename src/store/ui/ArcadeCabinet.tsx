import { useEffect, useRef, useState } from 'react';
import { sfx } from '../engine/sfx';
import { prefersReducedMotion } from '../engine/timeOfDay';
import { cleanTier, cleanTotal, dustLevel, type Board, type CleanParts, type DustTally } from '../lib/arcade';

/** What the cabinets need from the store: both boards, your numbers, and the leaderboard setting. */
export interface ArcadeData {
  dust: Board;
  clean: Board;
  tally: DustTally;
  cleanParts: CleanParts | null;
  /** Your name as the board would show it if you play publicly. */
  name: string;
  /** none: signed out, demo or a dev preview (can't join); ask: never asked; watching: said no or off. */
  join: 'none' | 'ask' | 'joined' | 'watching';
  /** How you show on the boards right now (the profile's leaderboard_visibility). */
  board: 'public' | 'anonymous' | 'off';
  setJoin: (v: 'public' | 'anonymous' | 'off') => Promise<void>;
}

interface Props {
  which: 'dust' | 'clean';
  data: ArcadeData;
  onClose: () => void;
}

const THEME = {
  dust: { title: 'DUST DYNASTY', color: '#ef5dff', board: 'HIGH SCORES' },
  clean: { title: 'CLEAN SWEEP', color: '#a3f7bf', board: 'CLEANEST SHELVES' },
} as const;

const PER_GAME = 1800; // ms each of the dustiest games is on screen
const LINE = 260; // ms between its bonus lines
const ROLL = 1500; // ms to roll up everything else
const STAGE = 700; // ms per clean stage

type Phase = 'join' | 'play' | 'result' | 'board';

/**
 * A cabinet's screen, full window, once you've leaned in. DUST DYNASTY: your dustiest games score one
 * by one (the real per-game bonuses), the rest roll up, then your level and rank, then the high
 * scores. CLEAN SWEEP: the clean score's four parts fill in like stages, then your tier and streak,
 * then its high scores. The first play on either asks whether to join the leaderboard (the same
 * setting as the classic Leaderboard page, covering both); it never asks again once you've said no.
 */
export function ArcadeCabinet({ which, data, onClose }: Props) {
  const theme = THEME[which];
  const canPlay = which === 'dust' ? data.tally.count > 0 : !!data.cleanParts;
  const [phase, setPhase] = useState<Phase>(data.join === 'ask' ? 'join' : canPlay ? 'play' : 'board');
  const [ms, setMs] = useState(0);
  const [saving, setSaving] = useState<string | null>(null);
  const reduce = prefersReducedMotion();
  const ticked = useRef(-1);

  // the play clock: runs while a round is playing
  useEffect(() => {
    if (phase !== 'play') return;
    setMs(0);
    ticked.current = -1;
    if (reduce) return setPhase('result');
    const t0 = performance.now();
    const id = window.setInterval(() => setMs(performance.now() - t0), 40);
    return () => window.clearInterval(id);
  }, [phase, reduce]);

  const top = data.tally.top;
  const playLen = which === 'dust' ? top.length * PER_GAME + ROLL + 500 : 4 * STAGE + 600;
  useEffect(() => {
    if (phase !== 'play') return;
    // a tick for every bonus line and stage as it lands
    const beat = which === 'dust' ? (ms < top.length * PER_GAME ? Math.floor(ms / PER_GAME) * 6 + Math.min(5, Math.floor((ms % PER_GAME) / LINE)) : -2) : Math.min(4, Math.floor(ms / STAGE));
    if (beat !== ticked.current && beat >= 0) {
      ticked.current = beat;
      sfx.tick(1 + (beat % 6) * 0.08);
    }
    if (ms >= playLen) {
      sfx.land();
      setPhase('result');
    }
  }, [ms, phase, which, top.length, playLen]);

  const choose = async (v: 'public' | 'anonymous' | 'off') => {
    setSaving('…');
    try {
      await data.setJoin(v);
      setSaving(null);
      sfx.blip();
      setPhase(canPlay ? 'play' : 'board');
    } catch {
      setSaving("COULDN'T SAVE. TRY AGAIN.");
    }
  };

  const btn = 'border-2 px-3 py-1 font-vt text-[clamp(18px,2.6vmin,28px)] uppercase leading-none hover:bg-white/10 focus:bg-white/10';
  const move = (m: number | null) => (m ? (m > 0 ? ` ▲${m}` : ` ▼${-m}`) : '');
  const board = which === 'dust' ? data.dust : data.clean;
  const youInTop = board.you && board.rows.some((r) => r.rank === board.you!.rank);

  // ---- screens
  let body: JSX.Element;
  if (phase === 'join') {
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-[2vmin] text-center">
        <p className="font-vt text-[clamp(28px,5vmin,56px)] leading-none" style={{ color: theme.color }}>
          ENTER YOUR NAME
        </p>
        <div className="flex flex-col gap-[1.5vmin]">
          <button className={btn} style={{ borderColor: '#ffd866', color: '#ffd866' }} onClick={() => choose('public')}>
            ▶ On the board&nbsp;&nbsp;{data.name}
          </button>
          <button className={btn} style={{ borderColor: theme.color }} onClick={() => choose('anonymous')}>
            Anonymous&nbsp;&nbsp;???
          </button>
          <button className={btn} style={{ borderColor: '#8e88a8', color: '#c9c4dc' }} onClick={() => choose('off')}>
            Off the board
          </button>
        </div>
        <p className="max-w-md text-[clamp(11px,1.6vmin,15px)] text-[#8e88a8]">
          Puts you on both cabinets' boards: the same setting as the classic Leaderboard page. Change it any time from the high scores.
        </p>
        {saving && <p className="text-[clamp(11px,1.6vmin,15px)] text-unplayed-amber">{saving}</p>}
      </div>
    );
  } else if (phase === 'play' && which === 'dust') {
    const n = top.length;
    const gi = Math.min(n - 1, Math.floor(ms / PER_GAME));
    const rolling = ms >= n * PER_GAME;
    const lines = rolling ? 5 : Math.min(5, Math.floor((ms % PER_GAME) / LINE));
    const before = top.slice(0, gi).reduce((t, g) => t + g.bonuses.score, 0);
    const g = top[gi];
    const roll = rolling ? Math.min(1, (ms - n * PER_GAME) / ROLL) : 0;
    const running = rolling ? before + g.bonuses.score + Math.round(data.tally.rest * roll) : before + (lines >= 5 ? g.bonuses.score : 0);
    const b = g.bonuses;
    const rows: Array<[string, string]> = [
      [`AGE BONUS${g.year ? ` · ${g.year}` : ''}`, `+${b.age}`],
      [`CRITIC BONUS${g.item?.metacritic ? ` · ${g.item.metacritic}` : ''}`, `+${b.critic}`],
      [`PRICE BONUS${g.item?.priceCents ? ` · $${(g.item.priceCents / 100).toFixed(2)}` : ''}`, `+${b.price}`],
      [`GENRE BONUS${g.item ? ` · ${g.item.genre.toUpperCase()}` : ''}`, `+${b.genre}`],
      [b.factor >= 1 ? 'NEVER PLAYED' : 'PLAYED IT', `×${b.factor.toFixed(1)}`],
    ];
    body = (
      <div className="flex flex-1 flex-col">
        <p className="font-vt text-[clamp(20px,3.4vmin,38px)] leading-none text-unplayed-amber">BONUS ROUND</p>
        <p className="text-[clamp(11px,1.6vmin,15px)] text-[#8e88a8]">
          {rolling ? `+ ${data.tally.count - n} MORE GAMES` : `DUSTIEST ${gi + 1} OF ${n} · ${data.tally.count} GAMES IN ALL`}
        </p>
        <p className="mt-[2vmin] truncate font-vt text-[clamp(30px,6vmin,72px)] leading-none" style={{ color: theme.color }}>
          {rolling ? 'EVERYTHING ELSE' : g.title.toUpperCase()}
        </p>
        <div className="mt-[2vmin] max-w-2xl space-y-[0.6vmin] text-[clamp(13px,2.2vmin,22px)]">
          {!rolling &&
            rows.slice(0, lines).map(([k, v], i) => (
              <div key={k} className="flex justify-between">
                <span>{k}</span>
                <span style={{ color: i === 4 ? theme.color : '#ffd866' }}>{v}</span>
              </div>
            ))}
        </div>
        <div className="mt-auto flex items-end justify-between">
          <p className="font-vt text-[clamp(28px,5vmin,56px)] leading-none text-unplayed-mint">
            DUST {running.toLocaleString('en-US')}
            {!rolling && lines >= 5 && <span className="ml-3 text-unplayed-amber">+{b.score}</span>}
          </p>
          <button className={btn} style={{ borderColor: '#8e88a8', color: '#c9c4dc' }} onClick={() => setPhase('result')}>
            Skip ▶
          </button>
        </div>
      </div>
    );
  } else if (phase === 'play' && which === 'clean' && data.cleanParts) {
    body = <CleanStages parts={data.cleanParts} shown={ms / STAGE} color={theme.color} btn={btn} onSkip={() => setPhase('result')} />;
  } else if (phase === 'result' && which === 'dust') {
    const lv = dustLevel(data.tally.total);
    const you = data.dust.you;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <p className="font-vt text-[clamp(18px,3vmin,32px)] text-[#8e88a8]">FINAL DUST</p>
        <p className="font-vt text-[clamp(64px,14vmin,160px)] leading-none text-unplayed-amber">{data.tally.total.toLocaleString('en-US')}</p>
        <p className="mt-[1vmin] font-vt text-[clamp(20px,3.4vmin,38px)]" style={{ color: theme.color }}>
          LEVEL {lv.level} OF {lv.of}
        </p>
        <p className="font-vt text-[clamp(30px,6vmin,64px)] uppercase leading-none text-unplayed-amber">{lv.name}</p>
        <div className="mt-[2vmin] h-[1.4vmin] w-[min(60vw,520px)] bg-[#1f1c2e]">
          <div className="h-full" style={{ width: `${Math.round(lv.progress * 100)}%`, background: theme.color }} />
        </div>
        <p className="mt-[1vmin] text-[clamp(12px,1.9vmin,18px)] uppercase">
          {lv.next ? `${lv.next.toGo.toLocaleString('en-US')} to level ${lv.next.level}: ${lv.next.name}` : 'Top level. Nowhere left to put them.'}
        </p>
        <p className="mt-[2vmin] font-vt text-[clamp(18px,3vmin,32px)] text-unplayed-mint">
          {you ? `RANK ${you.rank}${move(you.move)} SINCE YESTERDAY` : rankNote(data.join)}
        </p>
        <button className={`${btn} mt-[3vmin]`} style={{ borderColor: theme.color }} onClick={() => setPhase('board')}>
          {theme.board} ▶
        </button>
      </div>
    );
  } else if (phase === 'result' && which === 'clean' && data.cleanParts) {
    const total = cleanTotal(data.cleanParts);
    const you = data.clean.you;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <p className="font-vt text-[clamp(18px,3vmin,32px)] text-[#8e88a8]">CLEAN SCORE</p>
        <p className="font-vt text-[clamp(64px,14vmin,160px)] leading-none text-unplayed-amber">
          {total}
          <span className="text-[0.4em] text-[#8e88a8]">/100</span>
        </p>
        <p className="font-vt text-[clamp(30px,6vmin,64px)] uppercase leading-none" style={{ color: theme.color }}>
          {cleanTier(total)}
        </p>
        <p className="mt-[2vmin] font-vt text-[clamp(20px,3.4vmin,38px)] text-[#5ac8fa]">
          {data.cleanParts.streakDays ? `STREAK ${data.cleanParts.streakDays} DAY${data.cleanParts.streakDays === 1 ? '' : 'S'} · KEEP IT UP` : 'NO STREAK. PLAY SOMETHING TODAY.'}
        </p>
        <p className="mt-[1vmin] font-vt text-[clamp(18px,3vmin,32px)] text-unplayed-mint">{you ? `RANK ${you.rank}` : rankNote(data.join)}</p>
        <button className={`${btn} mt-[3vmin]`} style={{ borderColor: theme.color }} onClick={() => setPhase('board')}>
          {theme.board} ▶
        </button>
      </div>
    );
  } else {
    // the high score table
    body = (
      <div className="flex flex-1 flex-col">
        <p className="text-center font-vt text-[clamp(28px,5vmin,56px)] leading-none" style={{ color: theme.color }}>
          {theme.board}
        </p>
        {board.rows.length ? (
          <div className="mx-auto mt-[2vmin] w-full max-w-2xl font-vt text-[clamp(18px,3vmin,32px)] leading-tight">
            {board.rows.map((r, i) => {
              const you = board.you?.rank === r.rank;
              return (
                <div key={r.rank} className={`flex justify-between ${you ? 'animate-pulse' : ''}`} style={{ color: you ? '#a3f7bf' : i === 0 ? '#ffd866' : '#f6f3ea' }}>
                  <span>
                    {ordinal(r.rank)} {you ? `${r.name} (YOU)` : r.name}
                  </span>
                  <span>
                    {r.score.toLocaleString('en-US')}
                    {move(r.move)}
                  </span>
                </div>
              );
            })}
            {board.you && !youInTop && (
              <div className="mt-[1.5vmin] flex animate-pulse justify-between text-unplayed-mint">
                <span>{ordinal(board.you.rank)} YOU</span>
                <span>
                  {board.you.score.toLocaleString('en-US')}
                  {move(board.you.move)}
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-[4vmin] text-center text-[clamp(13px,2vmin,20px)] text-[#8e88a8]">NO SCORES ON THE BOARD YET. BE THE FIRST.</p>
        )}
        {!canPlay && (
          <p className="mt-[2vmin] text-center text-[clamp(12px,1.8vmin,17px)] text-[#8e88a8]">
            {data.join === 'none' ? 'MEMBERS ONLY. JOIN TO PLAY.' : which === 'clean' ? "NO CLEAN SCORE YET. IT'S WORKED OUT ONCE A DAY." : 'NO GAMES TO SCORE YET.'}
          </p>
        )}
        <p className="mt-auto text-center text-[clamp(11px,1.6vmin,15px)] text-[#8e88a8]">{which === 'clean' ? 'OUT OF 100 · ' : ''}AS OF TODAY'S SNAPSHOT</p>
        <div className="mt-[1.5vmin] flex flex-wrap justify-center gap-[1.5vmin]">
          {canPlay && (
            <button className={btn} style={{ borderColor: theme.color }} onClick={() => setPhase('play')}>
              Play again
            </button>
          )}
          {(data.join === 'watching' || data.join === 'joined') && (
            <button className={btn} style={{ borderColor: '#ffd866', color: '#ffd866' }} onClick={() => setPhase('join')}>
              {data.join === 'watching' ? 'Join the board' : 'Name setting'}
            </button>
          )}
          <button className={btn} style={{ borderColor: '#8e88a8', color: '#c9c4dc' }} onClick={onClose}>
            Step back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div role="dialog" aria-label={theme.title} className="pointer-events-auto fixed inset-0 z-50 animate-[kiosk-on_380ms_ease-out] overflow-hidden bg-black p-[3vmin]">
      <style>{`@keyframes kiosk-on{0%{transform:scaleY(.01);filter:brightness(3)}60%{transform:scaleY(1);filter:brightness(1.6)}100%{filter:none}}`}</style>
      <div
        className="relative flex h-full flex-col overflow-hidden rounded-[2.5vmin] border-[0.8vmin] bg-[#07060d] px-[4vmin] py-[3vmin] font-mono text-[#f6f3ea] shadow-[inset_0_0_8vmin_rgba(0,0,0,0.85)]"
        style={{ borderColor: '#1b1c22', textShadow: `0 0 6px ${theme.color}55` }}
      >
        <div className="mb-[1.5vmin] flex justify-between border-b pb-1 font-vt text-[clamp(16px,2.4vmin,26px)]" style={{ borderColor: `${theme.color}66`, color: theme.color }}>
          <span>{theme.title}</span>
          <span>1 CREDIT</span>
        </div>
        {body}
        {/* scanlines */}
        <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(0,0,0,0.28)_0_1px,transparent_1px_3px)]" />
      </div>
    </div>
  );
}

function CleanStages({ parts, shown, color, btn, onSkip }: { parts: CleanParts; shown: number; color: string; btn: string; onSkip: () => void }) {
  const stages: Array<[string, string, number, number]> = [
    ['CONVERSIONS', 'games you owned, now played', parts.conversion, 35],
    ['RECENT RUNS', 'play in the last 30 days', parts.recency, 30],
    ['LONG SESSIONS', 'an hour or more', parts.depth, 20],
    ['GENRE COMBO', 'variety', parts.diversity, 15],
  ];
  const sum = stages.reduce((t, [, , v], i) => t + Math.round(v * Math.max(0, Math.min(1, shown - i))), 0);
  return (
    <div className="flex flex-1 flex-col">
      <p className="font-vt text-[clamp(20px,3.4vmin,38px)] leading-none text-[#5ac8fa]">SWEEP STAGES</p>
      <div className="mt-[2vmin] max-w-2xl space-y-[1.6vmin] text-[clamp(13px,2.2vmin,22px)]">
        {stages.map(([name, what, v, max], i) => {
          const f = Math.max(0, Math.min(1, shown - i));
          return (
            <div key={name}>
              <div className="flex justify-between">
                <span>
                  {name} <span className="text-[#8e88a8]">· {what}</span>
                </span>
                <span>
                  {Math.round(v * f)}/{max}
                </span>
              </div>
              <div className="mt-[0.5vmin] h-[1.2vmin] bg-[#1f1c2e]">
                <div className="h-full" style={{ width: `${(v / max) * f * 100}%`, background: color }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-auto flex items-end justify-between">
        <p className="font-vt text-[clamp(28px,5vmin,56px)] leading-none text-unplayed-amber">CLEAN {sum}</p>
        <button className={btn} style={{ borderColor: '#8e88a8', color: '#c9c4dc' }} onClick={onSkip}>
          Skip ▶
        </button>
      </div>
    </div>
  );
}

const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'TH' : (['TH', 'ST', 'ND', 'RD'][n % 10] ?? 'TH');
  return `${n}${s}`;
};

const rankNote = (join: ArcadeData['join']) =>
  join === 'joined' ? "YOU'RE ON THE BOARD FROM THE NEXT SNAPSHOT" : join === 'none' ? 'PRACTICE ROUND · NOT RANKED' : 'NOT ON THE BOARD · FREE PLAY';
