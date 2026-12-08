/**
 * Buttons on the paper panels (box backs, the TV remote, Options): one look everywhere except the counter
 * terminal, which keeps its green CRT style, and the themed props (fortune card, membership card, arcade).
 */
const base =
  'border-2 border-black px-2 py-1 font-vt text-xl uppercase leading-none text-black shadow-[3px_3px_0_#000] disabled:cursor-not-allowed disabled:opacity-50';
/** The thing you came to do: check out, find it on the shelf. */
export const paperPrimary = `${base} bg-unplayed-mint hover:bg-unplayed-amber`;
/** Everything else: back, show me, put it back. */
export const paperSecondary = `${base} bg-white hover:bg-unplayed-pink`;
/** Money leaves the building (BUY ON STEAM). */
export const paperBuy = `${base} bg-unplayed-amber hover:bg-unplayed-mint`;
