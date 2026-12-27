import { tvDigits, tvKnob, tvSet } from './tvCaseArt';

/**
 * The store's TV, up close: a Blender render of a set nobody makes anymore, with whatever's on laid over its screen. The
 * number in the window and the knob are renders too, one per digit and one per click of the knob, so they catch the same
 * light as the rest.
 */

// where things are in set.webp, as shares of its width and height (left, top, width, height); a new render needs new ones
const SET = { w: 2200, h: 1440 };
const SCREEN = [0.08297, 0.12375, 0.65674, 0.75251];
const WINDOW = [0.82585, 0.12835, 0.10767, 0.08327];
const KNOB = [0.8197, 0.26535, 0.12354, 0.18874];
const STEPS = 10; // digits in the one strip, clicks around the knob in the other

const at = ([x, y, w, h]: number[]): React.CSSProperties => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
/** One picture out of a strip of ten side by side. */
const frame = (strip: string, n: number): React.CSSProperties => ({ backgroundImage: `url(${strip})`, backgroundSize: `${STEPS * 100}% 100%`, backgroundPosition: `${(n / (STEPS - 1)) * 100}% 0` });

export function TvCase({
  label,
  channel,
  clicks = 0,
  onKnob,
  glass,
  children,
}: {
  label: string;
  /** The number in the window; dark without one. */
  channel?: number | null;
  /** How far the knob has been turned. */
  clicks?: number;
  /** What a turn of the knob does. */
  onKnob?: () => void;
  /** What's on the screen. */
  glass: React.ReactNode;
  /** The buttons, under the set. */
  children: React.ReactNode;
}) {
  return (
    <div role="dialog" aria-label={label} className="pointer-events-auto fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#050506] p-2 sm:p-3">
      <div style={{ width: `min(100%, calc((100dvh - 80px) * ${SET.w / SET.h}))` }}>
        <div className="relative w-full" style={{ aspectRatio: `${SET.w} / ${SET.h}` }}>
          <img src={tvSet} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none" />
          <div className="absolute overflow-hidden rounded-[2.5%/3.3%] bg-black" style={at(SCREEN)}>
            {glass}
          </div>
          {channel != null &&
            // the strip shows each digit twice: the left half of one frame, the right half of another
            [Math.floor(channel / 10) % 10, channel % 10].map((n, k) => (
              <span key={k} aria-hidden="true" className="pointer-events-none absolute" style={{ ...at(WINDOW), ...frame(tvDigits, n), clipPath: k ? 'inset(0 0 0 50%)' : 'inset(0 50% 0 0)' }} />
            ))}
          <button
            aria-label="Turn the channel knob"
            disabled={!onKnob}
            onClick={onKnob}
            className="absolute cursor-pointer rounded-full bg-no-repeat disabled:cursor-default"
            style={{ ...at(KNOB), ...frame(tvKnob, ((clicks % STEPS) + STEPS) % STEPS) }}
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2 px-[1.5%]">{children}</div>
      </div>
    </div>
  );
}
