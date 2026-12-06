import { useState, useSyncExternalStore } from 'react';
import SteamLoginButton from '@/components/SteamLoginButton';
import { getImportState, resetImport, startImport, subscribeImport } from '@/lib/library-import';

type StepState = 'done' | 'now' | 'later';

function Step({ n, title, state, children }: { n: number; title: string; state: StepState; children?: React.ReactNode }) {
  return (
    <li className={`classic-panel flex flex-col gap-3 px-4 pb-4 pt-5 md:px-6 ${state === 'later' ? 'opacity-50' : ''}`} aria-current={state === 'now' ? 'step' : undefined}>
      <div className="flex items-center gap-3">
        <span
          className={`flex h-9 w-9 flex-none items-center justify-center border-[3px] border-black font-pixel text-xs shadow-[3px_3px_0_#000] ${
            state === 'done' ? 'bg-unplayed-mint text-[#0B0C0B]' : state === 'now' ? 'bg-unplayed-pink text-[#0B0C0B]' : 'bg-[#2E352F] text-[#A8B2A8]'
          }`}
        >
          {state === 'done' ? '✓' : n}
        </span>
        <h2 className="m-0 font-pixel text-[11px] leading-normal md:text-xs">{title}</h2>
      </div>
      {state === 'now' && children}
    </li>
  );
}

/**
 * Classic Today before there's a library: the store's new-member flow (#54) as plain steps, for people
 * who never walk into the store (phones, the classic site). 1 link Steam, 2 the import (it starts on its
 * own, LibraryAutoImport), 3 the picker. Failure states say what to do.
 */
export default function PlainSteps({ userId, steamId, name }: { userId: string; steamId: string | null; name: string | null }) {
  const imp = useSyncExternalStore(subscribeImport, getImportState);
  const mine = imp.userId === userId ? imp : null;
  const [ack, setAck] = useState(false);
  const linked = !!steamId;
  const span = mine?.total != null ? mine.total - mine.before : null;
  const landed = mine ? mine.shelved - mine.before : 0;
  const pct = span ? Math.max(4, Math.min(100, Math.round((landed / span) * 100))) : 4;
  const retry = () => {
    resetImport();
    if (steamId) void startImport({ userId, steamId });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="m-0 font-vt text-[44px] font-normal leading-[0.9] text-white [text-shadow:4px_4px_0_#000] md:text-[64px]">
          {name ? `Welcome, ${name}.` : 'Welcome.'} Three steps.
        </h1>
        <p className="m-0 max-w-[60ch] text-[#C9D1C9]">Link Steam, we bring your library over, then the sealed cases are yours. Nothing to install.</p>
      </div>
      <ol className="m-0 flex list-none flex-col gap-7 p-0">
        <Step n={1} title="LINK YOUR STEAM ACCOUNT" state={linked ? 'done' : 'now'}>
          <p className="m-0 text-sm">Steam only shares your games if your profile lets it. In Steam:</p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-[#C9D1C9]">
            <li>
              ▸ Open{' '}
              <a href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noopener noreferrer" className="font-bold text-unplayed-mint underline">
                Profile privacy settings
              </a>
            </li>
            <li>▸ Set Game details to Public</li>
            <li>▸ Untick "Always keep my total playtime private"</li>
          </ul>
          <label className="flex min-h-[44px] items-center gap-2.5 text-sm">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="h-5 w-5 accent-unplayed-mint" />
            Done, my game details are public
          </label>
          <div className="max-w-sm">
            <SteamLoginButton fullWidth centered={false} disabled={!ack} />
          </div>
        </Step>

        <Step n={2} title="BRING YOUR LIBRARY OVER" state={!linked ? 'later' : 'now'}>
          {mine?.phase === 'running' ? (
            <div aria-live="polite" className="flex flex-col gap-2">
              <p className="m-0 text-sm font-bold text-unplayed-amber">{span ? `${landed.toLocaleString()} of ${span.toLocaleString()} games on the shelf` : 'Asking Steam for your library…'}</p>
              <div className="h-4 border-[3px] border-black bg-[#0B0C0B]">
                <div className="h-full bg-unplayed-mint transition-[width] duration-500" style={{ width: `${pct}%` }} />
              </div>
              <p className="m-0 text-xs text-[#A8B2A8]">Big libraries take a few minutes. You can leave this page; it keeps going.</p>
            </div>
          ) : mine?.phase === 'empty' ? (
            <div className="flex flex-col gap-2 text-sm">
              <p className="m-0 font-bold text-[#FF3C38]">Steam sent back an empty library.</p>
              <p className="m-0">Usually that means Game details is set to private. Make it Public (step 1), wait a minute, then try again.</p>
              <button onClick={retry} className="classic-btn self-start bg-unplayed-pink text-[15px]">
                TRY AGAIN
              </button>
            </div>
          ) : mine?.phase === 'late' ? (
            <div className="flex flex-col gap-2 text-sm">
              <p className="m-0 font-bold text-unplayed-amber">{landed.toLocaleString()} games made it so far.</p>
              <p className="m-0">The rest is still on its way. Try again to pick up where it stopped.</p>
              <button onClick={retry} className="classic-btn self-start bg-unplayed-pink text-[15px]">
                KEEP GOING
              </button>
            </div>
          ) : mine?.phase === 'error' ? (
            <div className="flex flex-col gap-2 text-sm">
              <p className="m-0 font-bold text-[#FF3C38]">The import stopped: {mine.error ?? 'something went wrong'}.</p>
              <button onClick={retry} className="classic-btn self-start bg-unplayed-pink text-[15px]">
                TRY AGAIN
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 text-sm">
              <p className="m-0">It starts on its own right after you link Steam. If it hasn't, start it here.</p>
              <button onClick={retry} className="classic-btn self-start bg-unplayed-pink text-[15px]">
                IMPORT MY LIBRARY
              </button>
            </div>
          )}
        </Step>

        <Step n={3} title="OPEN A SEALED CASE" state="later" />
      </ol>
    </div>
  );
}
