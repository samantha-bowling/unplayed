import { useEffect } from 'react';
import { MUSEUM_EXPORTED_AT } from './fake-supabase';

/** A thin strip across the top: what this page is, and the way back. */
export default function MuseumBanner() {
  // Room at the bottom so the strip never covers the footer.
  useEffect(() => {
    document.body.style.paddingBottom = '2.5rem';
  }, []);
  const date = new Date(MUSEUM_EXPORTED_AT).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <div
      role="note"
      className="fixed bottom-0 inset-x-0 z-[100] flex items-center justify-center gap-3 px-4 py-2 text-xs font-mono bg-black/90 text-gray-300 border-t border-unplayed-mint/30"
    >
      <span>
        <span className="text-unplayed-mint">Unplayed v1</span> · a time capsule from {date} · fourzerofive&apos;s library · nothing here saves
      </span>
      <a href="/" className="text-unplayed-pink underline underline-offset-2 hover:text-white whitespace-nowrap">
        Back to Unplayed →
      </a>
    </div>
  );
}
