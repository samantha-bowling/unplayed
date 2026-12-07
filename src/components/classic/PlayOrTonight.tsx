import type { StoreItem } from '@/store/data/inventory';
import { canTonight } from '@/lib/pile';
import { useTonight } from '@/hooks/use-tonight';

/**
 * PLAY on a computer, TONIGHT on a phone (and nothing on a phone for games that can't go in the pile). `steam://run/…` only works where the desktop Steam app is
 * installed, so on phones the button adds the game to the Pile's list for tonight instead (Sam,
 * 2026-12-07). Both are rendered; CSS shows one (`md:` = 768px+).
 */

type Look = 'button' | 'link';

/** The phone's TONIGHT toggle alone (for phone-only layouts). Nothing for games that can't go in the pile. */
export function TonightButton({ item, look = 'button', className = '' }: { item: StoreItem; look?: Look; className?: string }) {
  const { has, toggle, signedIn } = useTonight();
  if (!signedIn || !canTonight(item)) return null;
  const on = has(item.key);
  const label = on ? '✓ TONIGHT' : '▶ TONIGHT';
  const aria = on ? `Take ${item.title} off tonight's list` : `Add ${item.title} to tonight's list`;
  if (look === 'link') {
    return (
      <button onClick={() => toggle(item)} aria-pressed={on} aria-label={aria} className={`whitespace-nowrap bg-transparent font-bold ${on ? 'text-unplayed-amber' : 'text-unplayed-mint'} ${className}`}>
        {label}
      </button>
    );
  }
  return (
    <button onClick={() => toggle(item)} aria-pressed={on} aria-label={aria} className={className}>
      {label}
    </button>
  );
}

/**
 * ▶ PLAY (computer) / ▶ TONIGHT (phone). `play` is the desktop link's class, `tonight` the phone
 * button's (defaults to the same look).
 */
export function PlayOrTonight({
  item,
  look = 'button',
  play,
  tonight,
  children = '▶ PLAY',
  playRef,
}: {
  item: StoreItem;
  look?: Look;
  play: string;
  tonight?: string;
  children?: React.ReactNode;
  playRef?: React.Ref<HTMLAnchorElement>;
}) {
  const { signedIn } = useTonight();
  if (!signedIn || !canTonight(item)) {
    // played games, extras and ignored ones can't go on tonight's list: no button on a phone at all
    return (
      <a ref={playRef} href={`steam://run/${item.appId}`} className={`${play} max-md:!hidden`}>
        {children}
      </a>
    );
  }
  return (
    <>
      <a ref={playRef} href={`steam://run/${item.appId}`} className={`${play} max-md:!hidden`}>
        {children}
      </a>
      <TonightButton item={item} look={look} className={`${tonight ?? play} md:!hidden`} />
    </>
  );
}
