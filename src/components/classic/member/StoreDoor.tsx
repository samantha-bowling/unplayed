import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { canWalkIn, storeNeedsComputer } from '@/hooks/use-visitor-store';
import { storeTitle } from '@/lib/card-image';
import { storeShareUrl } from '@/lib/member-link';
import { visitStorePath } from '@/lib/visit-store';

/**
 * The way into a member's store, near the top of their page (boards StoreDoorVisitor, StoreDoorOwner and
 * StoreDoorPhone, Sam 2026-12-25): the storefront, and a big button that walks in. The picture walks in
 * too. On a phone, where store links land on the page instead, it says to open the link on a computer.
 */

const STOREFRONT = `${import.meta.env.BASE_URL}front/storefront-wide.jpg`;
const WALK = 'classic-btn min-h-[52px] px-5 text-[15px] md:text-[17px]';

function Panel({ tab, to, children }: { tab: string; to: string | null; children: React.ReactNode }) {
  // the sign and the doors: crop the sky and the parking lot
  const picture = <img src={STOREFRONT} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_55%]" />;
  const frame = 'relative block h-[176px] overflow-hidden border-b-[3px] border-[#2E352F] md:h-auto md:min-h-[230px] md:border-b-0 md:border-r-[3px]';
  return (
    <section className="classic-panel grid min-w-0 md:grid-cols-2">
      <h2 className="classic-tab z-10 bg-[#EF5DFF] text-[10px] md:text-xs">{tab}</h2>
      {to ? (
        // the button beside it goes to the same place, so the picture is for the mouse only
        <Link to={to} aria-hidden="true" tabIndex={-1} className={`${frame} hover:brightness-125`}>
          {picture}
        </Link>
      ) : (
        <div className={frame}>{picture}</div>
      )}
      <div className="flex min-w-0 flex-col items-start justify-center gap-3 p-4 md:px-7 md:py-6">{children}</div>
    </section>
  );
}

const Title = ({ name }: { name: string }) => (
  <div className="max-w-full break-words font-vt text-[38px] leading-[0.9] text-white [text-shadow:3px_3px_0_#000] md:text-[48px]">{storeTitle(name)}</div>
);

function CopyStoreLink({ id, className }: { id: string; className: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const url = storeShareUrl(id);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy", { description: url });
    }
  };
  return (
    <button onClick={copy} className={`classic-btn ${className}`}>
      {copied ? 'COPIED' : 'COPY STORE LINK'}
    </button>
  );
}

/** On a member's public page. `own`: you, looking at your own page as a visitor (so you walk in as one too). */
export function TheirStore({ id, name, own = false }: { id: string; name: string; own?: boolean }) {
  if (canWalkIn()) {
    const to = `${visitStorePath(id)}${own ? '?as=visitor' : ''}`;
    return (
      <Panel tab="THEIR STORE" to={to}>
        <Title name={name} />
        <p className="m-0 text-sm text-[#C9D1C9]">Their whole Steam library, on shelves. Walk in and look around.</p>
        <div className="mt-1 flex flex-wrap gap-2.5">
          <Link to={to} className={`${WALK} bg-unplayed-mint`}>
            WALK INTO THEIR STORE ▸
          </Link>
          <CopyStoreLink id={id} className="min-h-[52px] bg-[#2E352F] px-4 text-sm !text-[#E8EDE8]" />
        </div>
      </Panel>
    );
  }
  if (!storeNeedsComputer()) return null;
  return (
    <Panel tab="THEIR STORE" to={null}>
      <p className="m-0 max-w-full break-words text-base font-bold">{name} has a whole store you can walk around in.</p>
      <p className="m-0 text-sm text-[#C9D1C9]">It doesn't fit on a phone. Open this link on a computer to go in.</p>
      <CopyStoreLink id={id} className="min-h-[44px] w-full bg-unplayed-mint px-4 text-sm" />
    </Panel>
  );
}

/** On your own Member file. `switchesId`: the panel with what visitors see, further down the page. */
export function YourStore({ id, name, isPublic, switchesId }: { id: string; name: string; isPublic: boolean; switchesId: string }) {
  const walkIn = canWalkIn();
  if (!walkIn && !storeNeedsComputer()) return null;
  return (
    <Panel tab="YOUR STORE" to={walkIn ? '/store' : null}>
      <span className={`px-2.5 py-2 font-pixel text-[9px] ${isPublic ? 'bg-unplayed-mint text-[#0B0C0B]' : 'bg-[#2E352F] text-[#C9D1C9]'}`}>{isPublic ? '● DOORS OPEN TO VISITORS' : '● DOORS LOCKED TO VISITORS'}</span>
      <Title name={name} />
      {isPublic ? (
        <button onClick={() => document.getElementById(switchesId)?.scrollIntoView({ block: 'start' })} className="bg-transparent p-0 text-left text-sm font-bold text-unplayed-mint hover:text-unplayed-amber">
          CHOOSE WHAT VISITORS SEE ▾
        </button>
      ) : (
        <p className="m-0 text-sm text-[#C9D1C9]">Your page is private, so only you can go in. Turn PUBLIC PAGE on under CUSTOMIZE to let people visit.</p>
      )}
      {walkIn ? (
        <div className="mt-1 flex flex-wrap gap-2.5">
          <Link to="/store" className={`${WALK} bg-unplayed-pink`}>
            ENTER YOUR STORE ▸
          </Link>
          {isPublic && (
            <Link to={`${visitStorePath(id)}?as=visitor`} className="classic-btn min-h-[52px] bg-unplayed-mint px-4 text-sm">
              SEE IT AS A VISITOR
            </Link>
          )}
        </div>
      ) : (
        <p className="m-0 text-sm text-[#C9D1C9]">It doesn't fit on a phone. Open unplayed.wtf on a computer to go in.</p>
      )}
    </Panel>
  );
}
