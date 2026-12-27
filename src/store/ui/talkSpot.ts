/**
 * Where the dialogue box sits: the bottom center of the screen, just above the jump bar and the controls. Two things
 * move it. A panel on the right (a game's box, a list, a card): the box centers itself in the room left beside it, and
 * where a narrow screen has no such room it goes to the top left. A screen of its own (the catalog, an arcade cabinet,
 * the telescope): it keeps to a corner, off the thing you opened.
 */
export type TalkOver = 'nothing' | 'outside' | 'panel' | 'wide-panel' | 'screen' | 'pizza' | 'galaxy';

const CORNER = 'left-3 top-24 sm:top-16';
// the bar and the controls take two rows between 768 and about 1080 wide, one row otherwise
const ABOVE_BAR = 'bottom-20 md:bottom-24 xl:bottom-16';
const BESIDE = 'max-lg:left-3 max-lg:top-24 sm:max-lg:top-16 lg:inset-x-0 lg:bottom-24 xl:bottom-16 lg:flex lg:justify-center lg:px-3';

export const TALK_SPOT: Record<TalkOver, string> = {
  nothing: `inset-x-0 flex justify-center px-3 ${ABOVE_BAR}`,
  // above ▶ Go inside and what's stacked with it
  outside: 'inset-x-0 bottom-56 flex justify-center px-3 sm:bottom-48',
  // clear of the panel's own width until the screen is wide enough for both
  panel: `${BESIDE} lg:max-[1479px]:right-[464px]`,
  'wide-panel': `${BESIDE} lg:max-[1719px]:right-[584px]`,
  screen: CORNER,
  pizza: 'bottom-6 left-3 sm:left-6',
  galaxy: 'bottom-32 left-3 sm:bottom-16 sm:left-6',
};

/** Which of those a panel is. */
export function talkOver(panel: string, holding: boolean, outside: boolean): TalkOver {
  switch (panel) {
    case 'pizza':
    case 'galaxy':
      return panel;
    case 'catalog':
    case 'options':
    case 'arcade-dust':
    case 'arcade-clean':
    case 'apply':
    case 'delivery':
    case 'read':
    case 'infomercial':
    case 'channel':
      return 'screen';
    case 'card':
    case 'fortune':
      return 'wide-panel';
    case 'none':
    case 'libtalk':
      return holding ? 'panel' : outside ? 'outside' : 'nothing';
    default:
      return 'panel';
  }
}
