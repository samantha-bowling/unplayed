import type { StoreItem } from '@/store/data/inventory';
import { Art } from './today/TodayPanels';

/** Small building blocks shared by the Classic v2 report pages (Library tabs, Dust Report, The Damage). */

export const steamPage = (appId: number) => `https://store.steampowered.com/app/${appId}`;
export const hours = (min: number) => (min >= 60 ? `${Math.round(min / 60).toLocaleString()} H` : min > 0 ? `${min} MIN` : '0 H');

export function Label({ children, color = 'text-[#A8B2A8]' }: { children: React.ReactNode; color?: string }) {
  return <div className={`font-pixel text-[8px] leading-relaxed md:text-[9px] ${color}`}>{children}</div>;
}

export function Big({ value, label, color = 'text-white' }: { value: React.ReactNode; label: string; color?: string }) {
  return (
    <div className="min-w-0">
      <div className={`font-vt text-[42px] leading-[0.9] [text-shadow:3px_3px_0_#000] md:text-[54px] ${color}`}>{value}</div>
      <Label>{label}</Label>
    </div>
  );
}

export function Chip({ children, on = false, onClick }: { children: React.ReactNode; on?: boolean; onClick?: () => void }) {
  const cls = `inline-flex min-h-[34px] items-center whitespace-nowrap border-[3px] px-2.5 text-xs font-bold ${
    on ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] text-[#C9D1C9]'
  }`;
  return onClick ? (
    <button onClick={onClick} aria-pressed={on} className={cls}>
      {children}
    </button>
  ) : (
    <span className={cls}>{children}</span>
  );
}

/** A labelled bar: label | bar | value. `parts` stack left to right as shares of `max`. */
export function BarRow({ label, parts, max, value, valueColor = 'text-unplayed-amber', title }: { label: string; parts: Array<[number, string]>; max: number; value: string; valueColor?: string; title?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,118px)_1fr_64px] items-center gap-2.5 text-xs font-bold md:grid-cols-[190px_1fr_70px] md:text-[13px]" title={title}>
      <span className="truncate text-[#E8EDE8]">{label}</span>
      <div className="flex h-4 border-2 border-[#2E352F] bg-[#0B0C0B]" aria-hidden="true">
        {parts.map(([n, color], k) => (
          <i key={k} style={{ width: `${max ? (n / max) * 100 : 0}%`, background: color }} />
        ))}
      </div>
      <span className={`text-right ${valueColor}`}>{value}</span>
    </div>
  );
}

export function Section({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`flex min-w-0 flex-col gap-3 ${className}`}>
      <Label color="text-unplayed-amber">{title}</Label>
      {children}
    </section>
  );
}

export function GameRow({ item, right, rightColor }: { item: StoreItem; right: string; rightColor: string }) {
  return (
    <a
      href={steamPage(item.appId)}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-[40px] items-center gap-2.5 border-b-2 border-dotted border-[#2E352F] text-[13px] font-bold text-[#E8EDE8] hover:text-unplayed-amber"
    >
      <span aria-hidden="true" className="block h-[26px] w-[56px] flex-none overflow-hidden border-2 border-black bg-[repeating-linear-gradient(135deg,#2A2A3E_0_6px,#33334A_6px_12px)]">
        <Art item={item} wide className="h-full w-full object-cover" />
      </span>
      <span className="min-w-0 flex-1 truncate">{item.title.toUpperCase()}</span>
      <span className={`flex-none ${rightColor}`}>{right}</span>
    </a>
  );
}


/** A Classic v2 panel with its tab label on the top edge. */
export function TabPanel({ tab, color, children, className = '', id }: { tab: string; color: string; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`classic-panel flex min-w-0 scroll-mt-24 flex-col gap-3 px-3.5 pb-4 pt-7 md:px-[22px] md:pb-[22px] md:pt-9 ${className}`}>
      <h2 className={`classic-tab text-[10px] md:text-xs ${color}`}>{tab}</h2>
      {children}
    </section>
  );
}

/** The big page title, its line, and an optional action on the right. */
export function PageTitle({ title, line, action }: { title: string; line: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:gap-6">
      <div className="min-w-0 flex-1">
        <h1 className="m-0 font-vt text-[52px] font-normal leading-[0.9] text-white [text-shadow:4px_4px_0_#000] md:text-[84px]">{title}</h1>
        <p className="m-0 mt-2.5 max-w-[70ch] text-[#C9D1C9]">{line}</p>
      </div>
      {action}
    </div>
  );
}
