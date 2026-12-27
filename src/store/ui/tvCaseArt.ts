import tvDigits from '@/assets/store-tv/digits.webp';
import tvKnob from '@/assets/store-tv/knob.webp';
import tvPointer from '@/assets/store-tv/pointer.webp';
import tvSet from '@/assets/store-tv/set.webp';

/** The TV's renders (TvCase): the set, a strip of the digits 0 to 9, the knob without its pointer (ten degrees of a turn, one
 * each: its ridges repeat after that), and the pointer. */
export { tvDigits, tvKnob, tvPointer, tvSet };

/** Fetch them ahead of time, so the set is there when someone walks up to the TV. */
export function preloadTvCase() {
  for (const src of [tvSet, tvDigits, tvKnob, tvPointer]) new Image().src = src;
}
