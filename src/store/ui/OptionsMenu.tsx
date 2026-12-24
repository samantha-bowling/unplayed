import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { getHomeView, setHomeView } from '../index';
import { sfx } from '../engine/sfx';
import { setStoreVolume, storeVolume, type VolumeKind } from '../engine/storeVolume';
import { MOUSE_SPEED, mouseLookOn, mouseSpeed, setMouseLook, setMouseSpeed } from '../engine/mouseLook';
import type { ArcadeData } from './ArcadeCabinet';
import { paperSecondary } from './buttons';

interface Props {
  onClose: () => void;
  /** Back to the classic site (only where the store is this browser's home). */
  onClassic?: () => void;
  muted: boolean;
  onMuted: (m: boolean) => void;
  /** Whether the Backlog's rooms are open: they're what the ambience slider is for. */
  ambience: boolean;
  arcade: ArcadeData;
  signedIn: boolean;
  onSignIn: () => void;
  /** Members with Steam linked: check Steam for games bought since (the same import as the first one). */
  steam?: { lastSync: string | null; busy: boolean; onSync: () => void };
}

function ago(iso: string | null) {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(mins)) return 'never';
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 36) return `${h} hr ago`;
  return `${Math.round(h / 24)} days ago`;
}

const BOARD_LABEL = { public: 'ON THE BOARD', anonymous: 'ANONYMOUS ???', off: 'OFF THE BOARD' } as const;
const NEXT_BOARD = { public: 'anonymous', anonymous: 'off', off: 'public' } as const;

/** A volume slider. Moving it with the sound off turns the sound back on. */
function VolumeRow({ kind, label, note, muted, onMuted }: { kind: VolumeKind; label: string; note?: string; muted: boolean; onMuted: (m: boolean) => void }) {
  const [v, setV] = useState(() => storeVolume(kind));
  return (
    <label className="flex w-full items-center justify-between gap-4 border-2 border-transparent py-1 pl-6 pr-2 focus-within:border-black focus-within:bg-white/60 hover:border-black hover:bg-white/60">
      <span>
        {label} {note && <span className="hidden text-xs text-[#5b5a55] sm:inline">· {note}</span>}
      </span>
      <span className={`flex shrink-0 items-center gap-3 ${muted ? 'opacity-50' : ''}`}>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={v}
          aria-label={`${label} volume`}
          className="h-5 w-28 cursor-pointer accent-[#1b1c22] sm:w-40"
          onChange={(e) => {
            const next = Number(e.target.value);
            setV(next);
            setStoreVolume(kind, next);
            if (muted) onMuted(false);
          }}
        />
        <span className="w-9 text-right font-vt text-[1.35em] leading-none">{v}</span>
      </span>
    </label>
  );
}

/**
 * The store's Options, like a game's pause menu (top bar, Esc, or Start on a controller): the classic
 * site first, then what was scattered around (sound, the arcade name), controls, and signing in or out.
 */
export function OptionsMenu({ onClose, onClassic, muted, onMuted, ambience, arcade, signedIn, onSignIn, steam }: Props) {
  const { signOut } = useAuth();
  const [storeHome, setStoreHome] = useState(() => getHomeView() === 'store');
  const [controls, setControls] = useState(false);
  const [saving, setSaving] = useState(false);
  const [look, setLook] = useState(mouseLookOn);
  const [speed, setSpeed] = useState(mouseSpeed);

  const row = 'flex w-full items-center justify-between gap-4 border-2 border-transparent px-2 py-1 text-left hover:border-black hover:bg-white/60 focus:border-black focus:bg-white/60 focus:outline-none';
  const value = 'font-vt text-[1.35em] uppercase leading-none';

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-black/55" role="dialog" aria-label="Options" onClick={onClose}>
      <div
        className="w-[min(92vw,560px)] border-[3px] border-black bg-[#f6f3ea] p-4 font-mono text-sm text-[#1b1c22] shadow-[6px_6px_0_#000]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-baseline justify-between font-vt leading-none">
          <span className="text-4xl">OPTIONS</span>
          <span className="text-xl text-[#8a6a1c]">PAUSED</span>
        </div>
        <div className="my-2 border-t-2 border-dashed border-[#1b1c22]" />
        <div className="flex flex-col gap-1">
          {onClassic && (
            <button autoFocus className={`${row} !border-black bg-unplayed-mint hover:!bg-unplayed-amber`} onClick={onClassic}>
              <span>▶ Classic site</span>
              <span className="text-xs text-[#3b4a40]">same data, no walking</span>
            </button>
          )}
          {onClassic && (
            <button
              className={row}
              onClick={() => {
                const next = !storeHome;
                setStoreHome(next);
                setHomeView(next ? 'store' : 'classic', { nextTime: true });
                sfx.blip();
              }}
            >
              <span>Open in the store next time</span>
              <span className={value}>[{storeHome ? 'ON' : 'OFF'}]</span>
            </button>
          )}
          <button autoFocus={!onClassic} className={row} onClick={() => onMuted(!muted)}>
            <span>Store sound</span>
            <span className={value}>[{muted ? 'OFF' : 'ON'}]</span>
          </button>
          <VolumeRow kind="music" label="Music" muted={muted} onMuted={onMuted} />
          {ambience && <VolumeRow kind="ambience" label="Ambience" note="in the Backlog's rooms" muted={muted} onMuted={onMuted} />}
          <button
            className={row}
            onClick={() => {
              setMouseLook(!look);
              setLook(!look);
              sfx.blip();
            }}
          >
            <span>
              Mouse look <span className="hidden text-xs text-[#5b5a55] sm:inline">· {look ? 'move the mouse to look' : 'drag to look'}</span>
            </span>
            <span className={value}>[{look ? 'ON' : 'OFF'}]</span>
          </button>
          {look && (
            <label className="flex w-full items-center justify-between gap-4 border-2 border-transparent py-1 pl-6 pr-2 focus-within:border-black focus-within:bg-white/60 hover:border-black hover:bg-white/60">
              <span>Mouse speed</span>
              <span className="flex shrink-0 items-center gap-3">
                <input
                  type="range"
                  min={MOUSE_SPEED.min}
                  max={MOUSE_SPEED.max}
                  step={10}
                  value={speed}
                  aria-label="Mouse speed"
                  className="h-5 w-28 cursor-pointer accent-[#1b1c22] sm:w-40"
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setSpeed(next);
                    setMouseSpeed(next);
                  }}
                />
                <span className="w-9 text-right font-vt text-[1.35em] leading-none">{speed}</span>
              </span>
            </label>
          )}
          {arcade.join !== 'none' && arcade.join !== 'ask' && (
            <button
              className={row}
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await arcade.setJoin(NEXT_BOARD[arcade.board]);
                  sfx.blip();
                } finally {
                  setSaving(false);
                }
              }}
            >
              <span>Leaderboard name</span>
              <span className={value}>{saving ? '…' : arcade.board === 'public' ? arcade.name : BOARD_LABEL[arcade.board]}</span>
            </button>
          )}
          {steam && (
            <button
              className={row}
              disabled={steam.busy}
              onClick={() => {
                sfx.blip();
                steam.onSync();
              }}
            >
              <span>
                Steam library <span className="text-xs text-[#5b5a55]">· synced {ago(steam.lastSync)}</span>
              </span>
              <span className={value}>{steam.busy ? 'SYNCING…' : 'SYNC ↻'}</span>
            </button>
          )}
          <button className={row} onClick={() => setControls((c) => !c)} aria-expanded={controls}>
            <span>Controls</span>
            <span className={value}>{controls ? '▲' : 'MOUSE · KEYS · PAD ▼'}</span>
          </button>
          {controls && (
            <div className="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-0.5 px-2 pb-1 text-xs">
              <span />
              <span className="font-bold">Mouse and keys</span>
              <span className="font-bold">Controller</span>
              <span>Walk</span><span>W A S D / arrows</span><span>Left stick</span>
              <span>Jog</span><span>Hold Shift</span><span>Click the left stick</span>
              <span>Look</span><span>{look ? 'Move the mouse, or drag the cursor' : 'Drag'}</span><span>Right stick</span>
              <span>Use</span><span>{look ? 'Click, or E' : 'Click, or E (the middle of the screen)'}</span><span>A</span>
              <span>Put it down</span><span>Right click</span><span>Click it again</span>
              <span>Back</span><span>Esc</span><span>B</span>
              <span>Zoom</span><span>Scroll, + / -</span><span>Triggers</span>
              <span>Jump to</span><span>Bottom buttons</span><span>LB / RB</span>
              {look && <><span>Cursor</span><span>Esc, then click to go back</span><span /></>}
              <span>Options</span><span>{look ? 'Esc twice' : 'Esc'}</span><span>Start</span>
            </div>
          )}
          {signedIn ? (
            <button
              className={row}
              onClick={async () => {
                onClose();
                await signOut();
              }}
            >
              <span>Sign out</span>
              <span />
            </button>
          ) : (
            <button className={row} onClick={onSignIn}>
              <span>★ Become a member</span>
              <span className="text-xs">Discord or Twitch</span>
            </button>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between text-[10px] uppercase text-[#6b6578]">
          <span>Esc or Start to close</span>
          <button onClick={onClose} className={paperSecondary}>
            Back to the store
          </button>
        </div>
      </div>
    </div>
  );
}
