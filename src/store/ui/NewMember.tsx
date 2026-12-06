import { sfx } from '../engine/sfx';

/**
 * A new member's first visit (signed in, then Steam, then the delivery): the application at the
 * counter, the unpacking count while the import lands, and what SAM hands you when the delivery
 * comes back empty or short.
 */

const sheet = 'pointer-events-auto w-[min(92vw,520px)] border-[3px] border-black bg-[#f6f3ea] p-4 font-mono text-sm text-[#1b1c22] shadow-[6px_6px_0_#000]';
const big = 'border-2 border-black px-4 py-1 font-vt text-2xl uppercase leading-none text-black shadow-[3px_3px_0_#000] disabled:cursor-wait disabled:opacity-60';
const quiet = 'font-mono text-xs uppercase text-[#5b5a55] underline decoration-dotted underline-offset-4 hover:text-black';

/** The membership application: everything's filled in except the signature, which is linking Steam. */
export function MembershipApplication({ name, linking, onSign, onClose }: { name: string; linking: boolean; onSign: () => void; onClose: () => void }) {
  const line = (k: string, v: string, dim = false) => (
    <div className="flex items-baseline gap-2">
      <span className="w-36 shrink-0 text-[11px] uppercase tracking-wide text-[#5b5a55]">{k}</span>
      <span className={`flex-1 border-b-2 border-dotted border-[#1b1c22] pb-0.5 ${dim ? 'italic text-[#7d7b74]' : 'font-bold uppercase'}`}>{v}</span>
    </div>
  );
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-black/40" role="dialog" aria-label="Membership application" onClick={onClose}>
      <div className={sheet} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-baseline justify-between font-vt leading-none">
          <span className="text-3xl">MEMBERSHIP APPLICATION</span>
          <span className="text-lg text-[#8a6a1c]">FORM 1-UP</span>
        </div>
        <div className="my-2 border-t-2 border-dashed border-[#1b1c22]" />
        <div className="flex flex-col gap-2.5 py-1">
          {line('Name', name)}
          {line('Favorite genre', '(Steam knows)', true)}
          {line('Games owned', '(Steam knows that too)', true)}
          {line('References', '(none needed)', true)}
          <div className="flex items-center gap-2">
            <span className="w-36 shrink-0 text-[11px] uppercase tracking-wide text-[#5b5a55]">Signature</span>
            <button
              autoFocus
              disabled={linking}
              onClick={() => {
                sfx.blip();
                onSign();
              }}
              className={`${big} flex-1 bg-unplayed-mint hover:bg-unplayed-amber`}
            >
              {linking ? 'Opening Steam…' : '✎ Link Steam to sign'}
            </button>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-[#5b5a55]">
          Opens Steam's own sign-in page. We never see your password, only your public library. Your game details on Steam need to be public.
        </p>
        <div className="mt-3 flex justify-end">
          <button onClick={onClose} className={quiet}>
            Not now, just looking
          </button>
        </div>
      </div>
    </div>
  );
}

/** Top of the screen while the import lands: real counts, from the player's own rows. */
export function UnpackingHud({ shelved, total }: { shelved: number; total: number | null }) {
  const pct = total ? Math.min(100, Math.round((shelved / Math.max(1, total)) * 100)) : null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-14 z-30 w-[min(86vw,360px)] -translate-x-1/2 border-2 border-black bg-[#1b1c22] px-2 py-1 font-vt uppercase leading-none text-unplayed-mint shadow-[3px_3px_0_#000]" role="status" aria-live="polite">
      <div className="flex items-baseline justify-between text-xl">
        <span>Unpacking{pct === null ? '…' : ''}</span>
        <span>
          {shelved.toLocaleString()}
          {total ? ` / ${total.toLocaleString()}` : ''} shelved
        </span>
      </div>
      <div className="mt-1 h-2 border border-unplayed-mint/60">
        <div className={`h-full bg-unplayed-mint ${pct === null ? 'w-1/4 animate-pulse' : ''}`} style={pct === null ? undefined : { width: `${pct}%`, transition: 'width 0.6s' }} />
      </div>
    </div>
  );
}

/** The delivery came back empty (game details private, or nothing on the account) or short (the truck's late). */
export function DeliveryProblem({
  kind,
  shelved,
  total,
  message,
  onRetry,
  onClose,
}: {
  kind: 'empty' | 'late' | 'error';
  shelved: number;
  total: number | null;
  /** What went wrong, in the server's words (shown for errors). */
  message?: string | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-black/40" role="dialog" aria-label="Delivery problem" onClick={onClose}>
      <div className={sheet} onClick={(e) => e.stopPropagation()}>
        <div className="font-vt text-3xl leading-none">
          {kind === 'empty' ? 'THE BOXES ARE EMPTY' : kind === 'late' ? "TRUCK'S LATE" : 'DELIVERY GOT LOST'}
        </div>
        <div className="my-2 border-t-2 border-dashed border-[#1b1c22]" />
        {kind === 'empty' ? (
          <>
            <p>Steam sent the cartons over with nothing in them. Usually that means your game details are set to private. To fix it on Steam:</p>
            <ol className="my-2 list-decimal space-y-0.5 pl-5">
              <li>Open your profile, then Edit Profile</li>
              <li>Go to Privacy Settings</li>
              <li>
                Set <b>Game details</b> to <b>Public</b>
              </li>
            </ol>
            <p className="text-[11px] text-[#5b5a55]">Steam can take a few minutes to notice the change. If your account really has no games, there's nothing to unpack yet.</p>
          </>
        ) : kind === 'late' ? (
          <p>
            {shelved ? `${shelved.toLocaleString()}${total ? ` of ${total.toLocaleString()}` : ''} made it onto the shelves.` : 'Nothing made it onto the shelves yet.'} The rest is still on the road. Try again and I'll pick up where it stopped.
          </p>
        ) : (
          <>
            <p>Something broke between Steam and here. Nothing on your account changed. Give it another go in a minute.</p>
            {message && <p className="mt-2 border-l-4 border-[#1b1c22] pl-2 text-[11px] text-[#5b5a55]">{message}</p>}
          </>
        )}
        <div className="mt-3 flex items-center justify-between gap-3">
          <button onClick={onClose} className={quiet}>
            Later
          </button>
          <button autoFocus onClick={onRetry} className={`${big} bg-unplayed-amber hover:bg-unplayed-mint`}>
            {kind === 'empty' ? '↻ Check again' : '↻ Try again'}
          </button>
        </div>
      </div>
    </div>
  );
}
