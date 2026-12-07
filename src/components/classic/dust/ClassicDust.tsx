import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { useUserGames } from '@/hooks/use-user-games';
import { useUserMetrics } from '@/hooks/use-user-metrics';
import { useDustBreakdowns } from '@/hooks/use-dust-breakdowns';
import { useCleanScoreBreakdowns } from '@/hooks/use-clean-score-breakdowns';
import { useMetricsRefresh } from '@/hooks/useMetricsRefresh';
import { useDustStalenessCheck } from '@/hooks/use-dust-staleness-check';
import { queryKeys } from '@/hooks/use-query-keys';
import { buildInventory, type StoreItem } from '@/store/data/inventory';
import { dustGrade } from '@/store/lib/dustGrade';
import { CLEAN_TIERS, cleanTier } from '@/store/lib/arcade';
import { gamesToNextGrade, releaseYear } from '@/lib/today-picker';
import { shelfLifeStats } from '@/lib/library-stats';
import { CLEAN_FACTORS, dustTier, dustiestGenre, factorAverages, howToImprove, libraryHealth, recommendation } from '@/lib/dust-report';
import SteamLoader from '@/components/SteamLoader';
import { BarRow, Chip, Label, PageTitle, TabPanel, hours } from '../parts';
import { PlayOrTonight } from '../PlayOrTonight';

/**
 * Classic v2's Dust Report (board V2Dust): the old four tabs as one scrolling report, with anchors
 * #clean and #top so old links still land. Dust numbers come from the games that count
 * (inventory.counted); the Clean Score and its factors from the saved breakdown.
 */

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const say = (n: number) => NUM[n] ?? n.toLocaleString();

export default function ClassicDust() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: rows, isLoading: rowsLoading } = useUserGames();
  const { data: metrics } = useUserMetrics();
  const { data: breakdowns } = useDustBreakdowns();
  const { data: clean } = useCleanScoreBreakdowns();
  const { refreshUserMetrics, isRefreshing } = useMetricsRefresh();
  const { isAutoRefreshing } = useDustStalenessCheck();
  const [topN, setTopN] = useState(10);

  const inv = useMemo(() => buildInventory(rows ?? []), [rows]);
  const grade = useMemo(() => dustGrade(inv), [inv]);
  const next = useMemo(() => gamesToNextGrade(inv), [inv]);
  const counted = inv.counted;
  const countedIds = useMemo(() => new Set(counted.map((i) => i.appId)), [counted]);
  const factors = useMemo(() => (breakdowns ? factorAverages(breakdowns, countedIds) : null), [breakdowns, countedIds]);
  const byApp = useMemo(() => new Map((breakdowns ?? []).map((b) => [b.gameId, b])), [breakdowns]);
  const genre = useMemo(() => dustiestGenre(counted), [counted]);
  const aging = useMemo(() => shelfLifeStats(counted).agingSealed, [counted]);
  const rec = useMemo(() => recommendation(counted), [counted]);
  const top = useMemo(() => [...counted].sort((a, b) => (b.dustScore ?? 0) - (a.dustScore ?? 0) || a.title.localeCompare(b.title)).slice(0, topN), [counted, topN]);

  const recalc = async () => {
    try {
      await refreshUserMetrics();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.userMetrics(user?.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dustBreakdowns(user?.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.cleanScoreBreakdowns(user?.id) }),
        queryClient.invalidateQueries({ queryKey: ['libraryGames', user?.id] }),
      ]);
    } catch {
      /* useMetricsRefresh shows its own toast */
    }
  };

  const action = user && (
    <button onClick={recalc} disabled={isRefreshing || isAutoRefreshing} className="classic-btn self-start bg-unplayed-amber px-4 text-sm text-[#0B0C0B] md:self-auto md:text-[15px]">
      ↻ {isRefreshing || isAutoRefreshing ? 'RECALCULATING…' : 'RECALCULATE'}
    </button>
  );

  let body: JSX.Element;
  if (!user) {
    body = (
      <p className="m-0 text-[#C9D1C9]">
        Your dust report lives here once you're a member.{' '}
        <Link to="/auth" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
          JOIN ▸
        </Link>
      </p>
    );
  } else if (rowsLoading && !rows) {
    body = (
      <div className="flex justify-center py-20">
        <SteamLoader message="Computing dust particles..." size="md" variant="secondary" />
      </div>
    );
  } else if (!counted.length) {
    body = (
      <p className="m-0 text-[#C9D1C9]">
        Nothing to inspect yet.{' '}
        <Link to="/" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
          LINK STEAM ON TODAY ▸
        </Link>
      </p>
    );
  } else {
    const tier = dustTier(grade.total);
    const playedPct = Math.round((inv.playedCount / counted.length) * 100);
    const health = libraryHealth(playedPct, grade.average);
    const cleanScore = Math.round(metrics?.cleanScore ?? clean?.totalCleanScore ?? 0);
    const cleanName = cleanTier(cleanScore);
    const opened = counted.filter((i) => i.playtimeMinutes > 0).length;
    const barely = counted.filter((i) => i.playtimeMinutes > 0 && !i.played).length;
    const factorMax = factors ? Math.max(factors.quality, factors.price, factors.age, factors.genre, 1) : 1;

    body = (
      <>
        {/* hero: the grade card and three numbers */}
        <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-[210px_1fr_1fr_1fr] lg:gap-7">
          <a
            href="#top"
            className="flex -rotate-3 flex-col items-center gap-1 self-start border-[3px] border-black bg-[#F2EEDD] px-3 py-3.5 text-[#1A1A1A] shadow-[6px_6px_0_#000] hover:rotate-0 sm:row-span-2 lg:row-span-1"
            title={`Average dust per game: ${grade.average.toFixed(1)}`}
          >
            <span className="text-center font-pixel text-[9px] leading-relaxed">DEPT. OF SHELF HEALTH</span>
            <span className="font-vt text-[150px] leading-[0.8] text-[#C2321E]">{grade.grade}</span>
            <span className="text-center text-xs font-bold">
              {next ? `Open ${say(next.n)} overdue ${next.n === 1 ? 'game' : 'games'} to reach ${next.grade === 'A' ? 'an' : 'a'} ${next.grade}.` : grade.grade === 'A' ? 'Top marks. Keep it up.' : 'Open a few overdue games to move up.'}
            </span>
          </a>
          <TabPanel tab="DUST SCORE" color="bg-unplayed-amber">
            <div className="font-vt text-[64px] leading-[0.85] text-white [text-shadow:4px_4px_0_#000] md:text-[76px]">{Math.round(grade.total).toLocaleString()}</div>
            <Label>
              DUST UNITS · {tier.name.toUpperCase()} · LVL {tier.level}
            </Label>
            <p className="m-0 text-sm text-[#C9D1C9]">{tier.line}</p>
            {tier.next && <p className="m-0 text-xs text-[#7A837A]">{tier.next.toGo.toLocaleString()} more to {tier.next.name.toUpperCase()}.</p>}
          </TabPanel>
          <TabPanel tab="PER GAME" color="bg-unplayed-pink">
            <div className="font-vt text-[64px] leading-[0.85] text-white [text-shadow:4px_4px_0_#000] md:text-[76px]">{grade.average.toFixed(1)}</div>
            <Label>AVERAGE DUST</Label>
            {genre && (
              <p className="m-0 text-sm text-[#C9D1C9]">
                Dustiest genre: <b className="text-unplayed-pink">{genre.genre.toUpperCase()}</b>, averaging {genre.avg.toFixed(1)}.
              </p>
            )}
          </TabPanel>
          <TabPanel tab="HEALTH" color="bg-unplayed-mint">
            <div className="font-vt text-[64px] leading-[0.85] text-white [text-shadow:4px_4px_0_#000] md:text-[76px]">{playedPct}%</div>
            <Label>PLAYED 30 MIN+</Label>
            <p className="m-0 text-sm text-[#C9D1C9]">
              Library health: <b className={health.color}>{health.status}</b>. {health.line}
            </p>
          </TabPanel>
        </div>

        {/* why it's dusty + clean score */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start">
          <TabPanel tab="WHY IT'S DUSTY" color="bg-[#FF3C38]" id="breakdown">
            <p className="m-0 text-xs text-[#A8B2A8]">
              Your {Math.round(grade.total).toLocaleString()} is the sum of every game's dust. These are the average factors per game.
            </p>
            {factors ? (
              <>
                <BarRow label="QUALITY" parts={[[factors.quality, '#A3F7BF']]} max={factorMax} value={factors.quality.toFixed(1)} />
                <BarRow label="PRICE" parts={[[factors.price, '#FFD866']]} max={factorMax} value={factors.price.toFixed(1)} />
                <BarRow label="AGE" parts={[[factors.age, '#FF3C38']]} max={factorMax} value={factors.age.toFixed(1)} />
                <BarRow label="GENRE" parts={[[factors.genre, '#EF5DFF']]} max={factorMax} value={factors.genre.toFixed(1)} />
                <BarRow label="PLAYTIME ×" parts={[[factors.playtime, '#7AB8FF']]} max={1} value={factors.playtime.toFixed(2)} valueColor="text-[#7AB8FF]" />
              </>
            ) : (
              <p className="m-0 text-sm text-[#A8B2A8]">The factor breakdown is still being worked out. RECALCULATE brings it in.</p>
            )}
            <p className="m-0 border-l-4 border-unplayed-amber pl-3 text-xs text-[#C9D1C9]">
              Pricey games you haven't touched gather dust fastest. Old ones too. Strategy, RPG and sim games gather it faster than action. Playing a game shrinks its multiplier.
            </p>
          </TabPanel>
          <TabPanel tab="CLEAN SCORE" color="bg-unplayed-mint" id="clean">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-vt text-[64px] leading-[0.85] text-white [text-shadow:4px_4px_0_#000]">{cleanScore}</span>
              <Label>OF 100 · YOUR TIER: {cleanName.toUpperCase()}</Label>
            </div>
            {clean && (
              <p className="m-0 text-sm text-[#C9D1C9]">
                <b className="text-unplayed-amber">
                  {clean.cleanStreakDays} {clean.cleanStreakDays === 1 ? 'DAY' : 'DAYS'}
                </b>{' '}
                clean streak: days in a row you opened something you own.
              </p>
            )}
            {clean ? (
              CLEAN_FACTORS.map(([key, label, max]) => (
                <BarRow key={key} label={label} parts={[[clean[key] ?? 0, '#A3F7BF']]} max={max} value={`${Math.round(clean[key] ?? 0)} / ${max}`} valueColor="text-unplayed-mint" />
              ))
            ) : (
              <p className="m-0 text-sm text-[#A8B2A8]">Your Clean Score breakdown arrives with the next recalculation.</p>
            )}
            <div className="flex flex-wrap gap-1.5" aria-label="Clean Score tiers">
              {[...CLEAN_TIERS].reverse().map((t) => (
                <span
                  key={t.name}
                  className={`border-2 px-1.5 py-0.5 text-[10px] font-bold ${t.name === cleanName ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] text-[#A8B2A8]'}`}
                  title={`${t.min}+`}
                >
                  {t.name.toUpperCase()}
                </span>
              ))}
            </div>
            {clean && (
              <p className="m-0 text-sm text-[#C9D1C9]">
                <b className="text-unplayed-amber">HOW TO IMPROVE:</b> {howToImprove(clean)}
              </p>
            )}
          </TabPanel>
        </div>

        {/* top dust */}
        <TabPanel tab="TOP DUST" color="bg-unplayed-amber" id="top">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-xs text-[#A8B2A8]">The games making the most dust. Dust = (quality + price + age + genre) × playtime factor.</p>
            <div className="flex items-center gap-1.5">
              <Label>SHOW TOP</Label>
              {[10, 25, 50].map((k) => (
                <Chip key={k} on={topN === k} onClick={() => setTopN(k)}>
                  {k}
                </Chip>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px] font-bold">
              <thead>
                <tr className="text-left font-pixel text-[8px] text-[#A8B2A8]">
                  <th className="py-2 pr-2 font-normal">#</th>
                  <th className="py-2 pr-2 font-normal">GAME</th>
                  <th className="py-2 pr-2 font-normal">DUST</th>
                  <th className="hidden py-2 pr-2 font-normal sm:table-cell">RELEASED</th>
                  <th className="hidden py-2 pr-2 font-normal sm:table-cell">PLAYED</th>
                  <th className="hidden py-2 pr-2 font-normal md:table-cell" title="Quality · Price · Age · Genre">
                    Q · P · A · G
                  </th>
                  <th className="py-2 font-normal" />
                </tr>
              </thead>
              <tbody>
                {top.map((i: StoreItem, k) => {
                  const b = byApp.get(i.appId);
                  const sum = b ? b.qualityScore + b.priceScore + b.ageScore + b.genreScore : 0;
                  const d = Math.round(i.dustScore ?? 0);
                  return (
                    <tr key={i.key} className="border-t-2 border-dotted border-[#2E352F]">
                      <td className="py-2 pr-2 text-[#A8B2A8]">{String(k + 1).padStart(2, '0')}</td>
                      <td className="max-w-[150px] truncate py-2 pr-2 text-[#E8EDE8] sm:max-w-[260px]">{i.title.toUpperCase()}</td>
                      <td className={`py-2 pr-2 ${d >= 60 ? 'text-[#FF3C38]' : 'text-unplayed-amber'}`}>{d}</td>
                      <td className="hidden py-2 pr-2 text-[#C9D1C9] sm:table-cell">{releaseYear(i.releaseDate) ?? '—'}</td>
                      <td className="hidden py-2 pr-2 text-[#A8B2A8] sm:table-cell">{hours(i.playtimeMinutes)}</td>
                      <td className="hidden py-2 pr-2 md:table-cell">
                        {sum > 0 ? (
                          <div
                            className="flex h-3 w-[180px] border-2 border-[#2E352F]"
                            title={`Quality ${b!.qualityScore} · Price ${b!.priceScore} · Age ${b!.ageScore} · Genre ${b!.genreScore} · playtime ×${b!.playtimeFactor}`}
                          >
                            <i style={{ width: `${(b!.qualityScore / sum) * 100}%`, background: '#A3F7BF' }} />
                            <i style={{ width: `${(b!.priceScore / sum) * 100}%`, background: '#FFD866' }} />
                            <i style={{ width: `${(b!.ageScore / sum) * 100}%`, background: '#FF3C38' }} />
                            <i style={{ width: `${(b!.genreScore / sum) * 100}%`, background: '#EF5DFF' }} />
                          </div>
                        ) : (
                          <span className="text-xs text-[#5E665F]">—</span>
                        )}
                      </td>
                      <td className="py-2 text-right">
                        <PlayOrTonight item={i} look="link" play="whitespace-nowrap text-unplayed-mint hover:text-unplayed-amber" tonight="text-[13px]" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </TabPanel>

        {/* analysis */}
        <TabPanel tab="ANALYSIS" color="bg-unplayed-pink" id="analysis">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label color="text-unplayed-amber">DUST ACCUMULATION RATE</Label>
              <p className="m-0 text-sm text-[#C9D1C9]">
                {aging
                  ? `About ${aging.toLocaleString()} sealed ${aging === 1 ? 'game is' : 'games are'} 3+ years old; each one adds a little more every month it stays shut.`
                  : 'Nothing sealed is 3+ years old. The dust is young.'}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label color="text-unplayed-amber">LIBRARY EFFICIENCY</Label>
              <p className="m-0 text-sm text-[#C9D1C9]">
                {opened.toLocaleString()} of {counted.length.toLocaleString()} opened.{' '}
                {barely ? `${barely.toLocaleString()} of those got under 30 minutes, which barely counts.` : 'Every one of them got a real go.'}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label color="text-unplayed-amber">RECOMMENDATIONS</Label>
              <p className="m-0 text-sm text-[#C9D1C9]">
                {rec ?? 'Nothing sealed. Show-off.'}{' '}
                <Link to="/" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
                  PICK ONE FOR ME ▸
                </Link>
              </p>
            </div>
          </div>
          {metrics?.lastCalculated && (
            <p className="m-0 text-xs text-[#7A837A]">
              Last worked out {new Date(metrics.lastCalculated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.
            </p>
          )}
        </TabPanel>
      </>
    );
  }

  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-8 px-4 pb-16 pt-8 md:gap-11 md:px-8 md:pb-16 md:pt-11">
        <PageTitle title="DUST REPORT" line="A totally scientific breakdown of your glorious neglect." action={action} />
        {body}
      </main>
    </div>
  );
}
