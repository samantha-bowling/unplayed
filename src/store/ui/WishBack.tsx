import { CoverArt, RequirementsPanel } from './BoxBack';
import { formatPrice } from '../data/useStoreSales';
import { releaseTag, steamStoreUrl, WISH_COLOR, wishAsItem, wishPrice, type Wish } from '../data/wishlist';

const day = (s: number) => new Date(s * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-2">
    <dt className="opacity-60">{label}</dt>
    <dd className="text-right">{children}</dd>
  </div>
);

/**
 * The back of a wishlisted box (WISHLISTS rack or COMING SOON wall). It isn't yours yet, so there's no
 * checkout: the button goes to the game's Steam page. Once bought it leaves the rack and turns up on the
 * shelves with the next library sync.
 */
export function WishBack({ wish, onClose }: { wish: Wish; onClose: () => void }) {
  const tag = wish.comingSoon ? releaseTag(wish) : null;
  const sale = !wish.comingSoon && wish.price.discountPercent > 0 && wish.price.initialCents != null;
  return (
    <div
      role="dialog"
      aria-label={`${wish.title}, back of the box`}
      className="pointer-events-auto flex w-[min(92vw,420px)] gap-4 border-2 border-black bg-[#f6f3ea] p-3 text-[#1b1c22] shadow-[6px_6px_0_#000]"
    >
      <CoverArt item={wishAsItem(wish)} color={WISH_COLOR} className="h-[180px] w-[120px] shrink-0 border-2 border-black" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-vt text-2xl uppercase leading-none">{wish.title}</h2>
          <button onClick={onClose} aria-label="Put it back" className="-mr-1 -mt-1 px-1 font-mono text-sm hover:text-unplayed-red">
            ✕
          </button>
        </div>
        <div className="mt-1 flex flex-wrap gap-1 font-mono text-[10px] uppercase">
          <span className="border border-black bg-[#9b8cff] px-1">On your wishlist</span>
          {tag ? (
            <span className={`border border-black px-1 font-bold ${tag.urgent ? 'bg-[#d7392f] text-unplayed-amber' : 'bg-unplayed-amber'}`}>{tag.text}</span>
          ) : (
            <span className="border border-black bg-white px-1">Not in your library</span>
          )}
          {sale && <span className="border border-black bg-[#d7392f] px-1 font-bold text-unplayed-amber">-{wish.price.discountPercent}% on Steam</span>}
        </div>
        <dl className="mt-2 space-y-0.5 font-mono text-xs">
          {wish.comingSoon && <Row label="Release">{wish.releaseLabel || 'TBA'}</Row>}
          {wish.addedAt > 0 && <Row label="Wishlisted">{day(wish.addedAt)}</Row>}
          {!wish.comingSoon && wish.releaseLabel && <Row label="Released">{wish.releaseLabel}</Row>}
          {wish.comingSoon ? (
            <Row label="Price at launch">TBA</Row>
          ) : (
            <Row label="Price today">
              {sale && <s className="mr-1 opacity-50">{formatPrice(wish.price.initialCents!)}</s>}
              <span className={sale ? 'font-vt text-2xl leading-none' : ''}>{wishPrice(wish)}</span>
            </Row>
          )}
        </dl>
        <RequirementsPanel appId={wish.appId} />
        <div className="mt-auto flex gap-2 pt-3">
          <a
            href={steamStoreUrl(wish.appId)}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex-1 border-2 border-black px-2 py-1 text-center font-vt text-xl uppercase leading-none hover:bg-unplayed-mint ${wish.comingSoon ? 'bg-[#9b8cff]' : 'bg-unplayed-amber'}`}
          >
            {wish.comingSoon ? 'Steam page' : 'Buy on Steam'}
          </a>
          <button onClick={onClose} className="border-2 border-black bg-white px-2 py-1 font-vt text-xl uppercase leading-none hover:bg-unplayed-pink">
            Put it back
          </button>
        </div>
      </div>
    </div>
  );
}

/** The clipboard on the WISHLISTS rack: the whole list, for lists longer than the shelves. */
export function WishlistPanel({ out, soon, total, onChoose, onClose }: { out: Wish[]; soon: Wish[]; total: number; onChoose: (w: Wish) => void; onClose: () => void }) {
  const onSale = out.filter((w) => w.price.discountPercent > 0).length;
  const section = (title: string, list: Wish[]) =>
    list.length > 0 && (
      <>
        <li className="mt-2 border-b-2 border-black font-mono text-[10px] uppercase opacity-70">{title}</li>
        {list.map((w) => {
          const tag = w.comingSoon ? releaseTag(w) : null;
          return (
            <li key={w.appId}>
              <button onClick={() => onChoose(w)} className="flex w-full items-center gap-2 border-b border-black/20 py-1 text-left font-mono text-sm hover:bg-unplayed-amber/40">
                <span className="h-3 w-3 shrink-0 border border-black bg-[#9b8cff]" />
                <span className="min-w-0 flex-1 truncate">{w.title}</span>
                {tag ? (
                  <span className={`shrink-0 border border-black px-1 text-[10px] font-bold ${tag.urgent ? 'bg-[#d7392f] text-unplayed-amber' : 'bg-unplayed-amber'}`}>{tag.text}</span>
                ) : w.price.discountPercent > 0 ? (
                  <span className="shrink-0 border border-black bg-[#d7392f] px-1 text-[10px] font-bold text-unplayed-amber">
                    -{w.price.discountPercent}% {wishPrice(w)}
                  </span>
                ) : (
                  <span className="shrink-0 text-[11px] opacity-70">{wishPrice(w)}</span>
                )}
              </button>
            </li>
          );
        })}
      </>
    );
  return (
    <div role="dialog" aria-label="Your wishlist" className="pointer-events-auto w-[min(92vw,420px)] border-2 border-black bg-[#f6f3ea] p-3 text-[#1b1c22] shadow-[6px_6px_0_#000]">
      <div className="flex items-start justify-between">
        <h2 className="font-vt text-2xl uppercase leading-none">The list</h2>
        <button onClick={onClose} aria-label="Close" className="px-1 font-mono text-sm hover:text-unplayed-red">
          ✕
        </button>
      </div>
      <p className="mt-1 font-mono text-xs opacity-70">
        {total} on your Steam wishlist · {onSale} on sale · {soon.length} not out yet
        {total > out.length + soon.length ? ` · showing the newest ${out.length + soon.length}` : ''}
      </p>
      <ul className="mt-1 max-h-72 overflow-y-auto">
        {section('Out now · newest first', out)}
        {section('Coming soon · soonest first', soon)}
      </ul>
    </div>
  );
}
