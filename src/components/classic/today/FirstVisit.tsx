import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import type { Inventory } from '@/store/data/inventory';
import { isDesktop } from '@/store';
import { dismissPhoneLine, phoneLineDismissed, snoozeStorePanel, storePanelSnoozed } from '@/lib/store-visit';
import { StoreFront } from './TodayPanels';

/**
 * Today's two first-visit nudges (board V2FirstVisit), for members who have never walked into the store.
 * Desktop: the store panel, full width above OVERDUE ("not now" = a week). Phones (the store is desktop
 * only): one line under the header with the address to open on a computer (✕ = for good on this phone).
 */

export function FirstVisitPanel({ inv, userId }: { inv: Inventory; userId: string }) {
  const navigate = useNavigate();
  const [hidden, setHidden] = useState(() => storePanelSnoozed(userId));
  if (hidden || !isDesktop()) return null;
  return (
    <aside aria-labelledby="first-store-h" className="classic-panel grid overflow-hidden !bg-[#0E0B1A] p-0 md:grid-cols-[340px_minmax(0,1fr)]">
      <StoreFront className="h-[190px] md:h-full md:min-h-[200px]" />
      <div className="flex flex-col gap-2.5 px-6 py-5">
        <h2 id="first-store-h" className="m-0 font-pixel text-[10px] leading-normal text-unplayed-pink">
          THE STORE · NEVER BEEN IN
        </h2>
        <p className="m-0 font-vt text-[34px] leading-none text-white [text-shadow:3px_3px_0_#000]">
          {inv.total.toLocaleString()} {inv.total === 1 ? 'game' : 'games'} on the shelves. Nobody's been in yet.
        </p>
        <p className="m-0 text-sm text-[#C9D1C9]">SAM's holding your card at the counter. She's not happy about it.</p>
        <div className="mt-auto flex flex-wrap items-center gap-4 pt-1">
          <button onClick={() => navigate('/store')} className="classic-btn bg-unplayed-pink text-[15px]">
            WALK IN ▸
          </button>
          <button
            onClick={() => {
              snoozeStorePanel(userId);
              setHidden(true);
            }}
            className="min-h-[44px] bg-transparent px-1 text-sm font-bold text-[#A8B2A8] hover:text-unplayed-amber"
          >
            not now
          </button>
        </div>
      </div>
    </aside>
  );
}

export function FirstVisitPhoneLine({ userId }: { userId: string }) {
  const [hidden, setHidden] = useState(() => phoneLineDismissed(userId));
  if (hidden || isDesktop()) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText('https://unplayed.wtf');
      toast.success('Copied: unplayed.wtf');
    } catch {
      toast('unplayed.wtf', { description: 'Open it on a computer to walk in.' });
    }
  };
  return (
    <div role="note" className="-mt-3 flex items-center gap-2.5 border-2 border-dashed border-unplayed-pink bg-[#0E0B1A] px-3 py-2.5 text-[13px] text-[#E8EDE8]">
      <span className="flex-1">
        <b className="text-unplayed-pink">Your store's stocked.</b> Open unplayed.wtf on a computer to walk in.
      </span>
      <button onClick={copy} className="min-h-[40px] flex-none border-2 border-[#2E352F] bg-[#0B0C0B] px-2 text-[11px] font-bold text-unplayed-mint">
        COPY LINK
      </button>
      <button
        onClick={() => {
          dismissPhoneLine(userId);
          setHidden(true);
        }}
        aria-label="Dismiss"
        className="grid h-10 w-8 flex-none place-items-center bg-transparent text-base font-bold text-[#A8B2A8]"
      >
        ✕
      </button>
    </div>
  );
}
