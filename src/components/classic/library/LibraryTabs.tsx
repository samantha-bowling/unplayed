import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Inventory, StoreItem } from '@/store/data/inventory';
import { useAuth } from '@/context/AuthContext';
import { useUserMetrics } from '@/hooks/use-user-metrics';
import { useGenreStats } from '@/hooks/use-genre-stats';
import { useGameDNAData } from '@/hooks/use-game-dna-data';
import { buildGameDNA, type DNADimension } from '@/utils/game-dna-utils';
import GenreGalaxy from '@/components/GenreGalaxy';
import SteamLoader from '@/components/SteamLoader';
import { AGE_BUCKETS, PLAYTIME_BUCKETS, genreStats, nicheGenres, overviewStats, pizzaSlices, shelfLifeStats } from '@/lib/library-stats';
import { Art } from '../today/TodayPanels';

/** Genres, Shelf Life, DNA and Overview in the Classic v2 look (board V2Library, "the other four tabs"). */

const PALETTE = ['#EF5DFF', '#FFD866', '#A3F7BF', '#7AB8FF', '#FF3C38', '#FF9F5A', '#B48CFF', '#5E665F'];
const steamPage = (appId: number) => `https://store.steampowered.com/app/${appId}`;
const hours = (min: number) => (min >= 60 ? `${Math.round(min / 60).toLocaleString()} H` : `${min} MIN`);

function Label({ children, color = 'text-[#A8B2A8]' }: { children: React.ReactNode; color?: string }) {
  return <div className={`font-pixel text-[8px] leading-relaxed md:text-[9px] ${color}`}>{children}</div>;
}

function Big({ value, label, color = 'text-white' }: { value: React.ReactNode; label: string; color?: string }) {
  return (
    <div className="min-w-0">
      <div className={`font-vt text-[42px] leading-[0.9] [text-shadow:3px_3px_0_#000] md:text-[54px] ${color}`}>{value}</div>
      <Label>{label}</Label>
    </div>
  );
}

function Chip({ children, on = false, onClick }: { children: React.ReactNode; on?: boolean; onClick?: () => void }) {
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
function BarRow({ label, parts, max, value, valueColor = 'text-unplayed-amber', title }: { label: string; parts: Array<[number, string]>; max: number; value: string; valueColor?: string; title?: string }) {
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

function Section({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`flex min-w-0 flex-col gap-3 ${className}`}>
      <Label color="text-unplayed-amber">{title}</Label>
      {children}
    </section>
  );
}

function GameRow({ item, right, rightColor }: { item: StoreItem; right: string; rightColor: string }) {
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

export function GenresTab({ inv }: { inv: Inventory }) {
  const stats = useMemo(() => genreStats(inv.counted), [inv]);
  if (!stats.length) return <p className="m-0 text-[#A8B2A8]">No genres yet: Steam's genre data arrives a little after an import.</p>;
  const top = stats.slice(0, 10);
  const max = top[0]?.total ?? 1;
  const niche = nicheGenres(stats);
  const sealedTop = [...stats].filter((g) => g.unplayed > 0).sort((a, b) => b.unplayed - a.unplayed || a.genre.localeCompare(b.genre)).slice(0, 8);
  const slices = pizzaSlices(stats);
  const sliceTotal = slices.reduce((s, x) => s + x.value, 0);
  let acc = 0;
  const pizza = slices
    .map((s, k) => {
      const from = (acc / sliceTotal) * 100;
      acc += s.value;
      return `${PALETTE[k % PALETTE.length]} ${from}% ${(acc / sliceTotal) * 100}%`;
    })
    .join(', ');
  const worm = stats.slice(0, 12);
  const wormMax = worm[0]?.total ?? 1;

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-wrap gap-2">
        <Chip>{stats.length} GENRES</Chip>
        <Chip>
          MOST: {stats[0].genre.toUpperCase()} {stats[0].total}
        </Chip>
        {niche[0] && (
          <Chip>
            NICHE: {niche[0].genre.toUpperCase()} {niche[0].total}
          </Chip>
        )}
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Section title="PLAYED VS SEALED, TOP GENRES">
          <p className="m-0 flex gap-4 text-xs font-bold text-[#A8B2A8]">
            <span>
              <span className="text-unplayed-mint">■</span> PLAYED
            </span>
            <span>
              <span className="text-unplayed-pink">■</span> SEALED
            </span>
          </p>
          {top.map((g) => (
            <BarRow
              key={g.genre}
              label={g.genre.toUpperCase()}
              parts={[
                [g.played, '#A3F7BF'],
                [g.unplayed, '#EF5DFF'],
              ]}
              max={max}
              value={`${g.played}/${g.total}`}
              valueColor="text-[#A8B2A8]"
              title={`${g.genre}: ${g.played} played, ${g.unplayed} sealed`}
            />
          ))}
          <p className="m-0 text-[11px] text-[#7A837A]">A game can be in several genres, so these add up to more than your library. Genres come from Steam.</p>
        </Section>
        <Section title="THE UNPLAYED PIZZA">
          <div className="flex flex-wrap items-center gap-5">
            <div
              role="img"
              aria-label={`Sealed games by genre: ${slices.map((s) => `${s.label} ${s.value}`).join(', ')}`}
              className="h-[150px] w-[150px] flex-none rounded-full border-[3px] border-black shadow-[4px_4px_0_#000]"
              style={{ background: sliceTotal ? `conic-gradient(${pizza})` : '#1C1F1C' }}
            />
            <ul className="m-0 flex min-w-[160px] flex-1 list-none flex-col gap-1 p-0 text-xs font-bold">
              {slices.map((s, k) => (
                <li key={s.label} className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-3 w-3 flex-none border-2 border-black" style={{ background: PALETTE[k % PALETTE.length] }} />
                  <span className="flex-1 text-[#E8EDE8]">{s.label.toUpperCase()}</span>
                  <span className="text-unplayed-amber">{s.value}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="m-0 text-xs text-[#A8B2A8]">Slices are your sealed games by genre. Mmm, pizza.</p>
        </Section>
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Section title="MOST SEALED GENRES">
          {sealedTop.map((g) => (
            <BarRow
              key={g.genre}
              label={g.genre.toUpperCase()}
              parts={[[g.unplayed, '#EF5DFF']]}
              max={sealedTop[0].unplayed}
              value={`${Math.round((g.unplayed / g.total) * 100)}%`}
              valueColor="text-unplayed-pink"
              title={`${g.unplayed} of ${g.total} ${g.genre} games sealed`}
            />
          ))}
        </Section>
        <Section title="MOST NICHE">
          {niche.length ? (
            niche.map((g) => (
              <div key={g.genre} className="flex min-h-[36px] items-center justify-between border-b-2 border-dotted border-[#2E352F] text-[13px] font-bold">
                <span className="text-[#E8EDE8]">{g.genre.toUpperCase()}</span>
                <span className="text-unplayed-amber">{g.total} GAMES</span>
              </div>
            ))
          ) : (
            <p className="m-0 text-xs text-[#A8B2A8]">Every genre has just one game. Niche everywhere.</p>
          )}
          <Label color="text-unplayed-amber">THE RAINBOW GENRE INCHWORM</Label>
          <div className="flex flex-wrap items-end gap-1" aria-label="Genres by size">
            {worm.map((g, k) => (
              <span
                key={g.genre}
                title={`${g.genre}: ${g.total}`}
                className="border-2 border-black px-1.5 py-0.5 font-bold text-[#0B0C0B] shadow-[2px_2px_0_#000]"
                style={{ background: PALETTE[k % (PALETTE.length - 1)], fontSize: `${11 + Math.round((g.total / wormMax) * 7)}px` }}
              >
                {g.genre.toUpperCase()}
              </span>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}

export function ShelfLifeTab({ inv }: { inv: Inventory }) {
  const s = useMemo(() => shelfLifeStats(inv.counted), [inv]);
  const [n, setN] = useState(10);
  const decMax = Math.max(1, ...s.decades.map((d) => d.total));
  const ageMax = Math.max(1, ...Object.values(s.ages));
  return (
    <div className="flex flex-col gap-7">
      <div className="grid grid-cols-3 gap-3 md:max-w-[640px]">
        <Big value={s.avgAge.toFixed(1)} label="AVG YEARS OLD" />
        <Big value={s.vintage.toLocaleString()} label="VINTAGE (11+ YRS)" color="text-unplayed-amber" />
        <Big value={s.agingSealed.toLocaleString()} label="SEALED, 3+ YRS" color="text-[#FF3C38]" />
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Section title="BY DECADE">
          <p className="m-0 flex gap-4 text-xs font-bold text-[#A8B2A8]">
            <span>
              <span className="text-unplayed-mint">■</span> PLAYED
            </span>
            <span>
              <span className="text-unplayed-pink">■</span> SEALED
            </span>
          </p>
          {s.decades.map((d) => (
            <BarRow
              key={d.decade}
              label={d.decade}
              parts={[
                [d.total - d.unplayed, '#A3F7BF'],
                [d.unplayed, '#EF5DFF'],
              ]}
              max={decMax}
              value={d.total.toLocaleString()}
              title={`${d.decade}: ${d.total - d.unplayed} played, ${d.unplayed} sealed`}
            />
          ))}
        </Section>
        <Section title="HOW OLD">
          {AGE_BUCKETS.map(([k, label]) => (
            <BarRow key={k} label={label} parts={[[s.ages[k], k === 'vintage' ? '#FF3C38' : '#FFD866']]} max={ageMax} value={s.ages[k].toLocaleString()} />
          ))}
        </Section>
      </div>
      <Section title="OLDEST STILL SEALED">
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 text-xs text-[#A8B2A8]">By release date. Upcoming games don't count yet.</p>
          <div className="flex gap-1.5">
            {[10, 25, 50].map((k) => (
              <Chip key={k} on={n === k} onClick={() => setN(k)}>
                {k}
              </Chip>
            ))}
          </div>
        </div>
        {s.oldestSealed.length ? (
          <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
            {s.oldestSealed.slice(0, n).map(({ item, year, age }) => (
              <GameRow key={item.key} item={item} right={`${year} · ${age} ${age === 1 ? 'YR' : 'YRS'}`} rightColor={age >= 18 ? 'text-[#FF3C38]' : 'text-unplayed-amber'} />
            ))}
          </div>
        ) : (
          <p className="m-0 text-[#A8B2A8]">Nothing sealed. Show-off.</p>
        )}
      </Section>
    </div>
  );
}

export function OverviewTab({ inv }: { inv: Inventory }) {
  const o = useMemo(() => overviewStats(inv.counted), [inv]);
  const bucketMax = Math.max(1, ...Object.values(o.buckets));
  const colors: Record<string, string> = { never: '#EF5DFF', peek: '#FFD866', casual: '#A3F7BF', caught: '#7AB8FF', concerning: '#FF3C38' };
  return (
    <div className="flex flex-col gap-7">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:max-w-[760px]">
        <Big value={o.games.toLocaleString()} label="GAMES" />
        <Big value={o.played.toLocaleString()} label="PLAYED 30 MIN+" color="text-unplayed-mint" />
        <Big value={o.hours.toLocaleString()} label="HOURS" color="text-unplayed-amber" />
        <Big value={`${o.playedPct}%`} label="OPENED FOR REAL" color="text-unplayed-pink" />
      </div>
      <Section title="PLAYTIME, BUCKETED">
        {PLAYTIME_BUCKETS.map(([k, label]) => (
          <BarRow key={k} label={label} parts={[[o.buckets[k], colors[k]]]} max={bucketMax} value={o.buckets[k].toLocaleString()} valueColor="" />
        ))}
      </Section>
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <Section title="MOST PLAYED">
          {o.mostPlayed.length ? (
            o.mostPlayed.map((i) => <GameRow key={i.key} item={i} right={hours(i.playtimeMinutes)} rightColor="text-unplayed-amber" />)
          ) : (
            <p className="m-0 text-xs text-[#A8B2A8]">Nothing played yet. Bold.</p>
          )}
        </Section>
        <Section title="HIDDEN GEMS">
          {o.gems.length ? (
            o.gems.map((i) => <GameRow key={i.key} item={i} right={`${i.metacritic}`} rightColor="text-unplayed-mint" />)
          ) : (
            <p className="m-0 text-xs text-[#A8B2A8]">No sealed games the critics scored 70+.</p>
          )}
          <p className="m-0 text-[11px] text-[#7A837A]">Sealed games the critics scored 70 or more.</p>
        </Section>
      </div>
      {o.topGenres.length > 0 && (
        <div className="border-[3px] border-[#2E352F] bg-[#0B0C0B]">
          <GenreGalaxy genres={o.topGenres} totalGames={o.games} />
        </div>
      )}
    </div>
  );
}

/** The six-sided radar: one point per dimension, scores 0-100. */
function Radar({ dims, active, onPick }: { dims: DNADimension[]; active: string | null; onPick: (k: string) => void }) {
  const cx = 130;
  const cy = 120;
  const R = 92;
  const pt = (k: number, r: number) => {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / dims.length;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  };
  const ring = (f: number) => dims.map((_, k) => pt(k, R * f).join(',')).join(' ');
  const shape = dims.map((d, k) => pt(k, (R * Math.max(4, d.score)) / 100).join(',')).join(' ');
  return (
    <svg viewBox="-40 -8 340 262" className="h-auto w-full max-w-[360px]" role="img" aria-label={dims.map((d) => `${d.label} ${d.score}`).join(', ')}>
      {[1, 0.66, 0.33].map((f) => (
        <polygon key={f} points={ring(f)} fill="none" stroke="#2E352F" strokeWidth="2" />
      ))}
      <polygon points={shape} fill="rgba(239,93,255,.35)" stroke="#EF5DFF" strokeWidth="3" />
      {dims.map((d, k) => {
        const [x, y] = pt(k, R + 18);
        return (
          <text
            key={d.key}
            x={x}
            y={y + 3}
            textAnchor="middle"
            onClick={() => onPick(d.key)}
            className="cursor-pointer"
            fontFamily="IBM Plex Mono, monospace"
            fontWeight="700"
            fontSize="10"
            fill={active === d.key ? '#FFD866' : '#A8B2A8'}
          >
            {d.label.toUpperCase()}
          </text>
        );
      })}
    </svg>
  );
}

export function DnaTab() {
  const { user } = useAuth();
  const { data: metrics, isLoading: a } = useUserMetrics();
  const { data: genres, isLoading: b } = useGenreStats();
  const { data: extra, isLoading: c } = useGameDNAData();
  const [active, setActive] = useState<string | null>(null);
  if (a || b || c) {
    return (
      <div className="flex justify-center py-16">
        <SteamLoader message="Reading your library's DNA..." size="md" variant="secondary" />
      </div>
    );
  }
  if (!metrics) return <p className="m-0 text-[#A8B2A8]">Import your Steam library to see its DNA.</p>;
  const profile = buildGameDNA({
    metrics,
    genreStats: genres ?? [],
    spendingMetrics: extra?.spending ?? null,
    gameAgeData: extra?.ageData ?? { avgYearsOld: 0, vintagePct: 0 },
  });
  const pick = (k: string) => setActive((a) => (a === k ? null : k));
  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col items-center gap-6 md:flex-row md:items-center">
        <Radar dims={profile.dimensions} active={active} onPick={pick} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Label>YOUR ARCHETYPE</Label>
          <h3 className="m-0 font-vt text-[40px] font-normal leading-[0.9] text-unplayed-amber [text-shadow:3px_3px_0_#000] md:text-[56px]">{profile.archetype.toUpperCase()}</h3>
          <p className="m-0 text-[#E8EDE8]">{profile.archetypeDescription}</p>
          <p className="m-0 text-sm text-[#C9D1C9]">{profile.surprisingStat}</p>
          <p className="m-0 text-xs text-[#A8B2A8]">Six dimensions from your whole library. Pick one for its stat and how it's worked out.</p>
          {user && (
            <Link to={`/u/${user.id}`} className="self-start text-[13px] font-bold text-unplayed-mint hover:text-unplayed-amber">
              IT'S ON YOUR CARD ▸
            </Link>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {profile.dimensions.map((d) => {
          const open = active === d.key;
          return (
            <button
              key={d.key}
              onClick={() => pick(d.key)}
              aria-expanded={open}
              className={`flex flex-col gap-1.5 border-[3px] p-3 text-left ${open ? 'border-unplayed-amber bg-[#1A1D1A]' : 'border-[#2E352F] bg-[#0B0C0B] hover:border-[#5E665F]'}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-pixel text-[9px] text-[#E8EDE8]">{d.label.toUpperCase()}</span>
                <span className="font-vt text-2xl leading-none text-unplayed-pink">{d.score}</span>
              </span>
              <span aria-hidden="true" className="flex h-2.5 border-2 border-[#2E352F]">
                <i style={{ width: `${d.score}%`, background: '#EF5DFF' }} />
              </span>
              <span className="text-xs font-bold text-unplayed-amber">{d.stat}</span>
              <span className="text-xs text-[#C9D1C9]">{d.description}</span>
              {open && <span className="text-xs text-[#A8B2A8]">{d.explanation}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
