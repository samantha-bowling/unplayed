import { useEffect, useState } from 'react';

const QUERY = '(max-width: 767px)';
const now = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;

/** True below Tailwind's `md` breakpoint (the phone layouts). Right on the first render, unlike `useIsMobile`. */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(now);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(QUERY);
    const on = () => setPhone(mql.matches);
    on();
    mql.addEventListener('change', on);
    return () => mql.removeEventListener('change', on);
  }, []);
  return phone;
}
