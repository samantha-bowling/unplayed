import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useProfile } from '@/hooks/use-profile';
import { TabPanel } from '@/components/classic/parts';
import { VISIBILITY_COLUMNS, VISIBILITY_SWITCHES, visibilityFrom, visitStorePath, type StoreVisibility } from '@/lib/visit-store';
import { isDesktop } from '@/store';
import { giftShareUrl, storeShareUrl } from '@/lib/member-link';
import { useStoreWishlist } from '@/store/data/useStoreWishlist';

/**
 * YOUR STORE, FOR VISITORS (board VisitStore, section 6): the four switches for what other people see
 * when they walk into your store. Saved on click. Private page = locked doors (nothing to switch).
 * `compact` is the phone Me version: switch rows only, no panel or walk-in button.
 */
export function StoreVisitorsPanel({ compact = false, id }: { compact?: boolean; id?: string }) {
  const { profile, updateProfileAsync, isUpdating } = useProfile();
  const giftOn = !!profile && visibilityFrom(profile as Parameters<typeof visibilityFrom>[0]).wishlist;
  // with the gift list on: what Steam is actually showing (a private wishlist reads as empty)
  const own = useStoreWishlist(false, undefined, !giftOn);
  if (!profile) return null;
  const isPublic = profile.profile_visibility !== 'private';
  const show = visibilityFrom(profile as Parameters<typeof visibilityFrom>[0]);

  const flip = async (key: keyof StoreVisibility) => {
    const next = !show[key];
    try {
      await updateProfileAsync({ [VISIBILITY_COLUMNS[key]]: next });
    } catch {
      toast.error("Couldn't save that", { description: 'Try again in a moment.' });
    }
  };

  const rows = VISIBILITY_SWITCHES.map(({ key, label, line }) => (
    <button
      key={key}
      onClick={() => void flip(key)}
      disabled={isUpdating || !isPublic}
      role="switch"
      aria-checked={show[key]}
      className={`flex w-full items-center justify-between gap-3 border-b-2 border-dotted border-[#2E352F] bg-transparent px-1 text-left disabled:opacity-60 ${compact ? 'min-h-[60px]' : 'min-h-[52px]'}`}
    >
      <span className="flex flex-col">
        <span className="text-sm font-bold text-[#E8EDE8]">{label}</span>
        <span className="text-xs text-[#A8B2A8]">{line}</span>
        {key === 'wishlist' && show.wishlist && isPublic && own.available && <GiftStatus count={own.out.length + own.soon.length} />}
      </span>
      <span aria-hidden="true" className={`relative h-7 w-12 flex-none border-2 border-black ${show[key] ? 'bg-unplayed-mint' : 'bg-[#2E352F]'}`}>
        <span className={`absolute top-0.5 h-[20px] w-[20px] border-2 border-black bg-[#E8EDE8] transition-[left] ${show[key] ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  ));

  const door = isPublic ? (
    <span className="self-start bg-unplayed-mint px-2.5 py-2 font-pixel text-[9px] text-[#0B0C0B]">● DOORS OPEN · YOUR PAGE IS PUBLIC</span>
  ) : (
    <span className="self-start bg-[#2E352F] px-2.5 py-2 font-pixel text-[9px] text-[#C9D1C9]">● DOORS LOCKED · YOUR PAGE IS PRIVATE</span>
  );

  if (compact) {
    return (
      <div className="flex flex-col">
        <div className="pb-2 pt-4 font-pixel text-[9px] text-[#A8B2A8]">YOUR STORE, FOR VISITORS</div>
        {rows}
        {!isPublic && <p className="m-0 pt-2 text-xs text-[#A8B2A8]">Your page is private, so your store's doors are locked.</p>}
      </div>
    );
  }

  return (
    <TabPanel id={id} tab="YOUR STORE, FOR VISITORS" color="bg-unplayed-amber" className="text-[13px]">
      {door}
      <div className="flex flex-col">{rows}</div>
      {isPublic ? (
        <div className="mt-1 flex flex-wrap gap-2.5">
          {isDesktop() && (
            <Link to={`${visitStorePath(profile.id)}?as=visitor`} className="classic-btn min-h-[44px] bg-unplayed-mint px-4 text-sm">
              WALK IN AS A VISITOR ▸
            </Link>
          )}
          <button
            className="classic-btn min-h-[44px] bg-[#f6f3ea] px-4 text-sm text-black"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(storeShareUrl(profile.id));
                toast('Store link copied', { description: 'It shows your name on the storefront in chats.' });
              } catch {
                toast.error("Couldn't copy the link");
              }
            }}
          >
            COPY STORE LINK
          </button>
          {show.wishlist && own.available && own.out.length + own.soon.length > 0 && (
            <button
              className="classic-btn min-h-[44px] bg-[#f6f3ea] px-4 text-sm text-black"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(giftShareUrl(profile.id));
                  toast('Gift list link copied', { description: 'It opens your page at the gift list.' });
                } catch {
                  toast.error("Couldn't copy the link");
                }
              }}
            >
              COPY GIFT LIST LINK
            </button>
          )}
        </div>
      ) : (
        <p className="m-0 text-[#A8B2A8]">Make your page public and the doors open. Private, the store link shows FACE DOWN, like the page.</p>
      )}
    </TabPanel>
  );
}

/** Under the Gift list switch: whether Steam is actually showing their wishlist. */
function GiftStatus({ count }: { count: number }) {
  return count > 0 ? (
    <span className="mt-1 self-start bg-unplayed-mint px-1.5 py-0.5 text-[11px] font-bold text-[#0B0C0B]">
      ON THE RACK · {count} {count === 1 ? 'GAME' : 'GAMES'} FROM YOUR STEAM WISHLIST
    </span>
  ) : (
    <span className="mt-1 self-start bg-[#d7392f] px-1.5 py-0.5 text-[11px] font-bold text-unplayed-amber">
      STEAM SHOWS NOTHING: SET GAME DETAILS TO PUBLIC IN STEAM'S PRIVACY SETTINGS (OR WISHLIST SOMETHING)
    </span>
  );
}
