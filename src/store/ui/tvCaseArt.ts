import tvDigits from '@/assets/store-tv/digits.webp';
import tvKnob from '@/assets/store-tv/knob.webp';
import tvSet from '@/assets/store-tv/set.webp';

/** The TV's renders (TvCase): the set, and strips of ten for the digits 0 to 9 and the knob's clicks. */
export { tvDigits, tvKnob, tvSet };

/** Fetch them ahead of time, so the set is there when someone walks up to the TV. */
export function preloadTvCase() {
  for (const src of [tvSet, tvDigits, tvKnob]) new Image().src = src;
}
