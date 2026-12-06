
import { DustScoreBreakdown as DustBreakdownType } from '@/types/unplayed-data.types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Wind, Clock, Play, Star, DollarSign, BookMarked, TrendingDown } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useDustBreakdowns } from '@/hooks/use-dust-breakdowns';
import { useMemo } from 'react';
import GameOpportunityCard from './GameOpportunityCard';
import { safePercent } from '@/utils/safe-percent';
import { parseDateOnly, isFutureDate } from '@/utils/date-only';
import { isUnplayedMinutes } from '@/lib/library-rules';

interface DustScoreBreakdownProps {
  totalScore: number;
  breakdown?: DustBreakdownType;
}

const DustScoreBreakdown = ({ totalScore, breakdown }: DustScoreBreakdownProps) => {
  const { data: dustBreakdowns } = useDustBreakdowns();

  // Find biggest opportunity and oldest neglected games
  const biggestOpportunity = useMemo(() => {
    if (!dustBreakdowns || dustBreakdowns.length === 0) return null;
    return dustBreakdowns.reduce((max, current) => 
      current.dustScore > max.dustScore ? current : max
    );
  }, [dustBreakdowns]);

  const oldestNeglected = useMemo(() => {
    if (!dustBreakdowns || dustBreakdowns.length === 0) return null;
    const now = new Date();
    return dustBreakdowns
      .map(game => ({ game, date: parseDateOnly(game.releaseDate) }))
      .filter((item): item is { game: typeof item.game; date: Date } =>
        isUnplayedMinutes(item.game.playtimeMinutes) && item.date !== null && !isFutureDate(item.date, now))
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .map(item => ({ ...item.game, releaseYear: item.date.getFullYear() }))[0] ?? null;
  }, [dustBreakdowns]);

  // Calculate dust reduction progress
  const dustReductionData = useMemo(() => {
    if (!dustBreakdowns || dustBreakdowns.length === 0) return null;
    
    const topGames = dustBreakdowns.slice(0, 5);
    const potentialReduction = topGames.reduce((sum, game) => sum + game.dustScore, 0);
    const reductionPercentage = Math.round(safePercent(potentialReduction, totalScore));
    
    return {
      potentialReduction,
      reductionPercentage,
      topGamesCount: topGames.length
    };
  }, [dustBreakdowns, totalScore]);

  // If no breakdown data is available, show placeholder. This early return
  // must stay below every hook, or React throws when the data arrives.
  if (!breakdown) {
    return (
      <Card className="terminal-container">
        <CardHeader>
          <CardTitle>Dust Score Breakdown</CardTitle>
          <CardDescription>How your dust score is calculated</CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center items-center py-12">
          <p className="text-gray-400">No breakdown data available - calculating real factors...</p>
        </CardContent>
      </Card>
    );
  }
  
  // Use real calculated values from Phase 2 data
  const qualityScore = breakdown.qualityScore || 0;
  const priceScore = breakdown.priceScore || 0;
  const ageScore = breakdown.ageScore || 0;
  const genreScore = breakdown.genreScore || 0;
  // 0 is real: every game played 6+ hours carries no dust (`||` showed it as 1.00x)
  const playtimeFactor = breakdown.playtimeFactor ?? 1;
  
  // Calculate percentages for the visualizations based on real data
  const rawTotal = qualityScore + priceScore + ageScore + genreScore;
  const qualityPercent = Math.round(safePercent(qualityScore, rawTotal));
  const pricePercent = Math.round(safePercent(priceScore, rawTotal));
  const agePercent = Math.round(safePercent(ageScore, rawTotal));
  const genrePercent = Math.round(safePercent(genreScore, rawTotal));
  const playtimePercent = Math.round(safePercent(playtimeFactor, 1));
  
  // Enhanced 8-tier dust score system with better granularity
  const getDustTier = () => {
    if (totalScore < 500) return {
      name: "Freshly Polished",
      color: "#A3F7BF",
      description: "Your library sparkles! You're a gaming efficiency master with minimal dust accumulation."
    };
    if (totalScore < 1500) return {
      name: "Light Dusting",
      color: "#90EE90",
      description: "A few games gathering dust, but nothing a quick gaming session can't fix!"
    };
    if (totalScore < 3500) return {
      name: "Dust Storm Brewing",
      color: "#FFD700",
      description: "You're starting to accumulate some dust. Time to dust off a few classics!"
    };
    if (totalScore < 7500) return {
      name: "Duststorm Warning",
      color: "#FF9F39",
      description: "Your backlog is becoming concerning. Consider making a strategic gaming plan."
    };
    if (totalScore < 15000) return {
      name: "Hoarder's Horizon",
      color: "#F6AD55",
      description: "You've crossed into serious collector territory. Your backlog has its own ecosystem!"
    };
    if (totalScore < 35000) return {
      name: "Dust Dynasty",
      color: "#FF6347",
      description: "You're building a gaming empire! Your unplayed collection could stock a small store."
    };
    if (totalScore < 75000) return {
      name: "Legendary Collector",
      color: "#8A2BE2",
      description: "Your collection has reached legendary status. You're preserving gaming history!"
    };
    return {
      name: "Mythical Archive",
      color: "#FF1493",
      description: "You've transcended mere collecting - you're a gaming library of Alexandria!"
    };
  };
  
  const dustTier = getDustTier();

  // Define all tiers for the reference section
  const allTiers = [
    { name: "Freshly Polished", color: "#A3F7BF", range: "0-499" },
    { name: "Light Dusting", color: "#90EE90", range: "500-1,499" },
    { name: "Dust Storm Brewing", color: "#FFD700", range: "1,500-3,499" },
    { name: "Duststorm Warning", color: "#FF9F39", range: "3,500-7,499" },
    { name: "Hoarder's Horizon", color: "#F6AD55", range: "7,500-14,999" },
    { name: "Dust Dynasty", color: "#FF6347", range: "15,000-34,999" },
    { name: "Legendary Collector", color: "#8A2BE2", range: "35,000-74,999" },
    { name: "Mythical Archive", color: "#FF1493", range: "75,000+" }
  ];
  
  return (
    <Card className="terminal-container border border-unplayed-mint/20 shadow-[0_0_20px_rgba(163,247,191,0.15)]">
      <CardHeader className="pb-4">
        <div className="flex flex-col md:flex-row md:justify-between md:items-start gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Wind className="h-5 w-5 text-unplayed-mint" />
              Dust Score Breakdown
            </CardTitle>
            <CardDescription className="text-base mt-3">
              Your total Dust Score of <span className="font-bold" style={{ color: '#FAFAFA' }}>{totalScore.toLocaleString()}</span> is the sum of all per-game scores.
              The bars below show the <span className="text-white font-medium">average per-game breakdown</span> across your library.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-6">
            {/* Progress bars section */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center">
                  <Star className="h-4 w-4 mr-2 text-yellow-400" />
                  <span className="text-sm font-medium">Quality Score</span>
                </div>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="text-lg font-bold text-yellow-400">{qualityScore}</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Higher-rated games generate more dust when unplayed — owning a masterpiece and ignoring it is peak shame</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Progress value={qualityPercent} className="h-2 bg-gray-700" />
              <div className="h-0.5 bg-yellow-400 mt-[-8px] rounded-full" style={{ width: `${qualityPercent}%` }}></div>
              <p className="text-xs text-gray-400 mt-1">
                {qualityPercent}% of your raw score comes from game quality
              </p>
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center">
                  <DollarSign className="h-4 w-4 mr-2 text-green-400" />
                  <span className="text-sm font-medium">Price Score</span>
                </div>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="text-lg font-bold text-green-400">{priceScore}</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Based on real game prices - more expensive unplayed games accumulate more dust</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Progress value={pricePercent} className="h-2 bg-gray-700" />
              <div className="h-0.5 bg-green-400 mt-[-8px] rounded-full" style={{ width: `${pricePercent}%` }}></div>
              <p className="text-xs text-gray-400 mt-1">
                {pricePercent}% of your raw score comes from game pricing
              </p>
            </div>
            
            <div>
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center">
                  <Clock className="h-4 w-4 mr-2 text-unplayed-amber" />
                  <span className="text-sm font-medium">Age Score</span>
                </div>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="text-lg font-bold text-unplayed-amber">{ageScore}</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Based on real game release dates - older games get higher scores</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Progress value={agePercent} className="h-2 bg-gray-700" />
              <div className="h-0.5 bg-unplayed-amber mt-[-8px] rounded-full" style={{ width: `${agePercent}%` }}></div>
              <p className="text-xs text-gray-400 mt-1">
                {agePercent}% of your raw score comes from game age
              </p>
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center">
                  <BookMarked className="h-4 w-4 mr-2 text-purple-400" />
                  <span className="text-sm font-medium">Genre Score</span>
                </div>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="text-lg font-bold text-purple-400">{genreScore}</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Strategy, RPG, and simulation games accumulate dust faster than action games</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Progress value={genrePercent} className="h-2 bg-gray-700" />
              <div className="h-0.5 bg-purple-400 mt-[-8px] rounded-full" style={{ width: `${genrePercent}%` }}></div>
              <p className="text-xs text-gray-400 mt-1">
                {genrePercent}% of your raw score comes from genre type
              </p>
            </div>
            
            <div>
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center">
                  <Play className="h-4 w-4 mr-2 text-unplayed-pink" />
                  <span className="text-sm font-medium">Playtime Factor</span>
                </div>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="text-lg font-bold text-unplayed-pink">{playtimeFactor.toFixed(2)}x</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Real multiplier based on your actual game playtime (lower for played games)</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Progress value={playtimePercent} className="h-2 bg-gray-700" />
              <div className="h-0.5 bg-unplayed-pink mt-[-8px] rounded-full" style={{ width: `${playtimePercent}%` }}></div>
              <p className="text-xs text-gray-400 mt-1">
                Real playtime reduces your dust score by {(100 - playtimePercent)}%
              </p>
            </div>

            {/* What It Means section */}
            <div className="bg-black/30 rounded-lg p-4">
              <h3 className="text-lg font-medium mb-2">What It Means</h3>
              <div className="space-y-3 text-sm">
                <p>
                  <span className="text-yellow-400 font-bold">Quality:</span> Higher-rated games (by Metacritic) generate more dust when unplayed — owning a masterpiece and ignoring it is peak shame. Games without ratings get the benefit of the doubt.
                </p>
                <p>
                  <span className="text-green-400 font-bold">Price:</span> More expensive unplayed games accumulate significantly more dust.
                </p>
                <p>
                  <span className="text-unplayed-amber font-bold">Age:</span> Older games get higher scores — classics deserve attention!
                </p>
                <p>
                  <span className="text-purple-400 font-bold">Genre:</span> Strategy, simulation, and RPG games accumulate dust faster than action games.
                </p>
                <p>
                  <span className="text-unplayed-pink font-bold">Playtime:</span> Playing games significantly reduces their dust accumulation.
                </p>
              </div>
            </div>

            {/* How to Improve section */}
            <div className="bg-black/20 rounded-lg p-4">
              <h3 className="text-lg font-medium mb-2">How to Improve</h3>
              <ul className="list-disc pl-5 text-sm text-gray-300 space-y-1">
                <li>Play high-quality games you've been avoiding</li>
                <li>Focus on expensive games sitting in your backlog</li>
                <li>Tackle older games before they accumulate more dust</li>
                <li>Try games from genres you don't usually play</li>
                <li>Set aside regular time to reduce your unplayed collection</li>
              </ul>
            </div>
          </div>
          
          <div className="space-y-4">
            {/* Your Dust Tier - more compact */}
            <div className="bg-black/30 rounded-lg p-3">
              <h3 className="text-lg font-medium mb-1">Your Dust Tier</h3>
              <div className="flex items-center mb-1">
                <div className="w-3 h-3 rounded-full mr-2" style={{ backgroundColor: dustTier.color }}></div>
                <span className="font-medium" style={{ color: dustTier.color }}>
                  {dustTier.name}
                </span>
              </div>
              <p className="text-sm text-gray-300">
                {dustTier.description}
              </p>
            </div>

            {/* Dust Score Tiers - 2 column layout */}
            <div className="bg-black/20 rounded-lg p-4">
              <h3 className="text-lg font-medium mb-3">Dust Score Tiers</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {allTiers.map((tier, index) => (
                  <div key={index}>
                    <div className="flex items-center">
                      <div className="w-3 h-3 rounded-full mr-2" style={{ backgroundColor: tier.color }}></div>
                      <span className="font-medium" style={{ color: tier.color }}>
                        {tier.name}
                      </span>
                    </div>
                    <span className="text-xs text-gray-400 pl-5">{tier.range}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Dust Reduction Progress Tracker */}
            {dustReductionData && (
              <div className="bg-black/30 rounded-lg p-4">
                <h3 className="text-lg font-medium mb-3 flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-unplayed-mint" />
                  Dust Reduction Progress
                </h3>
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-sm text-gray-300">Potential Quick Win</span>
                      <span className="text-sm font-bold text-unplayed-mint">
                        -{dustReductionData.potentialReduction.toLocaleString()}
                      </span>
                    </div>
                    <Progress value={dustReductionData.reductionPercentage} className="h-2 bg-gray-700" />
                    <div className="h-0.5 bg-unplayed-mint mt-[-8px] rounded-full" style={{ width: `${dustReductionData.reductionPercentage}%` }}></div>
                    <p className="text-xs text-gray-400 mt-1">
                      Playing your top {dustReductionData.topGamesCount} dustiest games could reduce your score by {dustReductionData.reductionPercentage}%
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Biggest Opportunity */}
            {biggestOpportunity && (
              <GameOpportunityCard
                game={biggestOpportunity}
                title="Biggest Opportunity"
                subtitle={`Dust Score: ${biggestOpportunity.dustScore.toLocaleString()}`}
                highlight={`Could reduce total dust by ${Math.round(safePercent(biggestOpportunity.dustScore, totalScore))}%`}
              />
            )}

            {/* Oldest Neglected */}
            {oldestNeglected && (
              <GameOpportunityCard
                game={oldestNeglected}
                title="Oldest Neglected"
                subtitle={`Released: ${oldestNeglected.releaseYear}`}
                highlight={`${new Date().getFullYear() - oldestNeglected.releaseYear} years old • Never played`}
              />
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default DustScoreBreakdown;
