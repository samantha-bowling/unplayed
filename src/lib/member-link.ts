import { FEATURE_FLAGS } from '@/lib/feature-flags';
import { SHARE_HOST, SITE } from '@/lib/share-card';

/**
 * The link SHARE and COPY PAGE LINK hand out for a member file. With SHARE_CARDS on it's the share
 * address, which chat apps preview with the member's card and which sends people on to the page;
 * otherwise the page itself on the live site.
 */
export function memberShareUrl(id: string, shareCards: boolean = FEATURE_FLAGS.SHARE_CARDS): string {
  return `${shareCards ? SHARE_HOST : SITE}/u/${id}`;
}

/** A member's store link (visiting stores): the share address shows their name on the storefront (option C). */
export function storeShareUrl(id: string, shareCards: boolean = FEATURE_FLAGS.SHARE_CARDS): string {
  return `${memberShareUrl(id, shareCards)}/store`;
}

/** A member's gift list (board GiftList): the share address previews it; the site opens their page at the list. */
export function giftShareUrl(id: string, shareCards: boolean = FEATURE_FLAGS.SHARE_CARDS): string {
  return shareCards ? `${SHARE_HOST}/u/${id}/gifts` : `${SITE}/u/${id}#gift-list`;
}
