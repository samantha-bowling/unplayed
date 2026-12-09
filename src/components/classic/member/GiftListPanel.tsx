import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useGiftList } from '@/store/data/useStoreWishlist';
import { releaseTag, steamProfileUrl, steamStoreUrl } from '@/store/data/wishlist';
import { GIFT_CAPS, GIFT_SORTS, giftPrice, giftRows, type GiftSort } from '@/lib/gift-list';
import { giftShareUrl } from '@/lib/member-link';
import { TabPanel } from '../parts';

const SHOWN = 8;

/**
 * GIFT LIST on someone's member page (board GiftList): their Steam wishlist, for choosing a present, on
 * phones as well as computers (the store only opens on a computer). Asks get-wishlist for them, which
 * answers only while their page is public and their Gift list switch is on; with nothing to show (switch
 * off, private on Steam, empty) the section isn't there at all. Its anchor is #gift-list, where their
 * gift list link (card.unplayed.wtf/u/<id>/gifts) lands.
 */
export default function GiftListPanel({ userId, name, steamId }: { userId: string; name: string; steamId: string | null }) {
  const list = useGiftList(userId);
  const [sort, setSort] = useState<GiftSort>('top');
  const [cap, setCap] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const rows = useMemo(() => giftRows(list, sort, cap), [list, sort, cap]);
  const count = list.out.length + list.soon.length;
  const onSale = list.out.filter((w) => w.price.discountPercent > 0).length;
  const ref = useRef<HTMLDivElement>(null);

  // arriving from their gift list link: scroll here once the list is in
  useEffect(() => {
    if (count > 0 && window.location.hash === '#gift-list') ref.current?.scrollIntoView({ block: 'start' });
  }, [count]);

  if (!list.available || count === 0) return null;
  const shown = all ? rows : rows.slice(0, SHOWN);
  const chip = (on: boolean) =>
    `inline-flex min-h-[34px] items-center whitespace-nowrap border-[3px] px-2.5 text-xs font-bold uppercase ${on ? 'border-black bg-unplayed-amber text-[#0B0C0B]' : 'border-[#2E352F] text-[#C9D1C9] hover:text-unplayed-amber'}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(giftShareUrl(userId));
      toast('Gift list link copied', { description: 'It opens this list.' });
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  return (
    <div id="gift-list" ref={ref} className="scroll-mt-6">
      <TabPanel tab={`${name.toUpperCase()}'S GIFT LIST`} color="bg-unplayed-mint">
        <p className="m-0 text-[13px] text-[#A8B2A8]">
          {list.total} {list.total === 1 ? 'game' : 'games'} on {name}'s Steam wishlist · {onSale} on sale today
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Sort the gift list">
          {GIFT_SORTS.map((s) => (
            <button key={s.key} className={chip(sort === s.key)} aria-pressed={sort === s.key} onClick={() => setSort(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Price">
          {GIFT_CAPS.map((c) => (
            <button key={c.label} className={chip(cap === c.cents)} aria-pressed={cap === c.cents} onClick={() => setCap(c.cents)}>
              {c.label}
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="m-0 text-[13px] text-[#A8B2A8]">Nothing on the list fits that. Try another price.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {shown.map((w) => {
              const sale = !w.comingSoon && w.price.discountPercent > 0;
              const tag = w.comingSoon ? releaseTag(w) : null;
              return (
                <li key={w.appId} className="flex min-h-[52px] items-center gap-3 border-b-2 border-dotted border-[#2E352F] py-1.5">
                  {w.capsuleUrl ? (
                    <img src={w.capsuleUrl} alt="" loading="lazy" className="h-[30px] w-[64px] flex-none border-2 border-black object-cover md:h-[34px] md:w-[72px]" />
                  ) : (
                    <span className="h-[30px] w-[64px] flex-none border-2 border-black bg-[#9b8cff] md:h-[34px] md:w-[72px]" />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-3">
                    <span className="min-w-0 truncate text-sm font-bold md:flex-1">{w.title}</span>
                    {tag ? (
                      <span className="self-start bg-[#9b8cff] px-1.5 py-0.5 text-[11px] font-bold text-[#0B0C0B] md:self-auto">{tag.text}</span>
                    ) : sale ? (
                      <span className="self-start bg-[#d7392f] px-1.5 py-0.5 text-[11px] font-bold text-unplayed-amber md:self-auto">
                        -{w.price.discountPercent}% {giftPrice(w)}
                      </span>
                    ) : (
                      <span className="text-[13px] text-[#A8B2A8]">{giftPrice(w)}</span>
                    )}
                  </span>
                  <a
                    href={steamStoreUrl(w.appId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`classic-btn min-h-[34px] flex-none px-2.5 text-xs ${w.comingSoon ? 'bg-[#9b8cff]' : 'bg-unplayed-amber'}`}
                    aria-label={`${w.comingSoon ? 'Steam page for' : 'Gift'} ${w.title} on Steam`}
                  >
                    {w.comingSoon ? 'STEAM ▸' : 'GIFT ▸'}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        {rows.length > SHOWN && (
          <button className="self-start text-[13px] font-bold text-unplayed-mint underline hover:text-unplayed-amber" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${rows.length}`}
          </button>
        )}
        <div className="border-2 border-dashed border-[#2E352F] p-3 text-[13px] leading-snug text-[#C9D1C9]">
          <b className="text-[#E8EDE8]">How gifting works on Steam:</b> Add to Cart, choose <b>for a friend</b>, pick {name}, and schedule it for the day. Steam only gifts to your Steam friends, so add them a few days ahead.
          <div className="mt-2.5 flex flex-wrap gap-2.5">
            {steamId && (
              <a href={steamProfileUrl(steamId)} target="_blank" rel="noopener noreferrer" className="classic-btn min-h-[34px] bg-unplayed-mint px-3 text-xs">
                ADD THEM ON STEAM ▸
              </a>
            )}
            <button className="classic-btn min-h-[34px] bg-[#f6f3ea] px-3 text-xs text-black" onClick={copy}>
              COPY GIFT LIST LINK
            </button>
          </div>
        </div>
      </TabPanel>
    </div>
  );
}
