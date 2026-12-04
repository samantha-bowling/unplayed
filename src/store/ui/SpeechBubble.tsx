import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../engine/timeOfDay';

/** SAM talking. Lines play one after another, typed out, then the bubble fades. */
export function SpeechBubble({ lines, nonce }: { lines: string[]; nonce: number }) {
  const [i, setI] = useState(0);
  const [chars, setChars] = useState(0);
  const [visible, setVisible] = useState(false);
  const reduce = prefersReducedMotion();

  useEffect(() => {
    setI(0);
    setChars(0);
    setVisible(lines.length > 0);
  }, [lines, nonce]);

  const line = lines[i] ?? '';
  useEffect(() => {
    if (!visible) return;
    if (reduce) {
      setChars(line.length);
    } else if (chars < line.length) {
      const id = window.setTimeout(() => setChars((c) => c + 1), 22);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => {
      if (i < lines.length - 1) {
        setI(i + 1);
        setChars(0);
      } else setVisible(false);
    }, i < lines.length - 1 ? 1600 : 5200);
    return () => window.clearTimeout(id);
  }, [chars, line, i, lines.length, visible, reduce]);

  const talking = chars < line.length;
  if (!visible || !line) return null;
  return (
    <div aria-live="polite" className="pointer-events-none flex max-w-[min(90vw,440px)] items-end gap-2">
      {/* a close-up of SAM, rendered from her in-store model; she bobs a little while she's talking */}
      <div className="relative shrink-0">
        <img
          src={`${import.meta.env.BASE_URL}textures/sam-portrait.png`}
          alt=""
          width={64}
          height={64}
          className="block h-16 w-16 border-2 border-black bg-[#2b4a47] shadow-[3px_3px_0_#000] [image-rendering:pixelated]"
          style={talking && !reduce ? { animation: 'sam-talk 0.24s steps(2) infinite' } : undefined}
        />
        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 border-2 border-black bg-unplayed-pink px-1.5 py-0.5 font-vt text-lg leading-none text-black">SAM</div>
        <style>{'@keyframes sam-talk{from{transform:translateY(0)}to{transform:translateY(-2px)}}'}</style>
      </div>
      <p className="border-2 border-black bg-[#f6f3ea] px-3 py-2 font-mono text-sm text-[#1b1c22] shadow-[4px_4px_0_#000]">
        {line.slice(0, chars)}
        <span className="sr-only">{line}</span>
      </p>
    </div>
  );
}
