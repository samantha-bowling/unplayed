
import { useState } from 'react';
import { Helmet } from "react-helmet-async";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useAuth } from "@/context/AuthContext";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Wind, RefreshCw } from "lucide-react";
import DustScoreBreakdown from "@/components/dust/DustScoreBreakdown";
import CleanScoreBreakdown from "@/components/dust/CleanScoreBreakdown";
import TopDustContributors from "@/components/dust/TopDustContributors";
import DustScorePerGame from "@/components/dust/DustScorePerGame";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/hooks/use-query-keys';
import { useUserMetrics } from '@/hooks/use-user-metrics';
import { useDustBreakdowns } from '@/hooks/use-dust-breakdowns';
import { useCleanScoreBreakdowns } from '@/hooks/use-clean-score-breakdowns';
import { useMetricsRefresh } from '@/hooks/useMetricsRefresh';
import { useDustStalenessCheck } from '@/hooks/use-dust-staleness-check';

const DustPage = () => {
  const [activeTab, setActiveTab] = useState("dustScore");
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { refreshUserMetrics, isRefreshing } = useMetricsRefresh();
  const { isAutoRefreshing } = useDustStalenessCheck();
  
  // Use Phase 2 hooks for real calculated data
  const { data: userMetrics, isLoading: metricsLoading, refetch: refetchMetrics } = useUserMetrics();
  const { data: dustBreakdowns, isLoading: breakdownsLoading, refetch: refetchBreakdowns } = useDustBreakdowns();
  const { data: cleanScoreBreakdowns, isLoading: cleanBreakdownsLoading, refetch: refetchCleanBreakdowns } = useCleanScoreBreakdowns();
  
  const isLoading = metricsLoading || breakdownsLoading || cleanBreakdownsLoading || isAutoRefreshing;


  const refreshData = async () => {
    try {
      // Trigger backend recalculation using the proper metrics refresh
      await refreshUserMetrics();
      
      // Then invalidate and refetch the data to get the updated values
      await queryClient.invalidateQueries({ 
        queryKey: queryKeys.userMetrics(user?.id)
      });
      await queryClient.invalidateQueries({ 
        queryKey: queryKeys.dustBreakdowns(user?.id)
      });
      await queryClient.invalidateQueries({ 
        queryKey: queryKeys.cleanScoreBreakdowns(user?.id)
      });
      
      // Explicitly refetch the data
      if (refetchMetrics) {
        await refetchMetrics();
      }
      if (refetchBreakdowns) {
        await refetchBreakdowns();
      }
      if (refetchCleanBreakdowns) {
        await refetchCleanBreakdowns();
      }
    } catch (error) {
      console.error("Error refreshing dust data:", error);
      // Error handling is already done in useMetricsRefresh hook via toast
    }
  };

  // Process data for components - use correct data sources
  const processedData = {
    dustScore: userMetrics?.totalDustScore || 0,
    // Averages over the per-game rows; none yet (still calculating) shows the placeholder,
    // not a breakdown of zeros.
    dustScoreBreakdown: userMetrics && dustBreakdowns?.length ? {
      qualityScore: Math.round((dustBreakdowns?.reduce((sum, game) => sum + game.qualityScore, 0) || 0) / Math.max(dustBreakdowns?.length || 1, 1)),
      priceScore: Math.round((dustBreakdowns?.reduce((sum, game) => sum + game.priceScore, 0) || 0) / Math.max(dustBreakdowns?.length || 1, 1)),
      ageScore: Math.round((dustBreakdowns?.reduce((sum, game) => sum + game.ageScore, 0) || 0) / Math.max(dustBreakdowns?.length || 1, 1)),
      genreScore: Math.round((dustBreakdowns?.reduce((sum, game) => sum + game.genreScore, 0) || 0) / Math.max(dustBreakdowns?.length || 1, 1)),
      playtimeFactor: Number(((dustBreakdowns?.reduce((sum, game) => sum + game.playtimeFactor, 0) || 0) / Math.max(dustBreakdowns?.length || 1, 1)).toFixed(2))
    } : undefined,
    topDustContributors: dustBreakdowns?.slice(0, 20).map(game => ({
      id: game.gameId,
      name: game.gameName,
      dustScore: game.dustScore,
      addedDate: '',
      releaseDate: game.releaseDate,
      playtimeMinutes: game.playtimeMinutes,
      image: game.imageUrl,
      breakdown: {
        qualityScore: game.qualityScore,
        priceScore: game.priceScore,
        ageScore: game.ageScore,
        genreScore: game.genreScore,
        playtimeFactor: game.playtimeFactor
      }
    })) || [],
    averageDustScore: userMetrics?.averageDustScore || 0,
    totalGames: userMetrics?.totalGames || 0,
    unplayedGames: userMetrics?.unplayedGames || 0,
    cleanScore: userMetrics?.cleanScore || 0,
    cleanScoreBreakdown: cleanScoreBreakdowns ? {
      diversityScore: cleanScoreBreakdowns.diversityScore,
      recencyScore: cleanScoreBreakdowns.recencyScore,
      backlogConversionScore: cleanScoreBreakdowns.backlogConversionScore,
      sessionDepthScore: cleanScoreBreakdowns.sessionDepthScore
    } : undefined,
    // Fix: Use correct data sources for clean streak and recently played
    cleanStreak: cleanScoreBreakdowns?.cleanStreakDays || 0,
    recentlyPlayedCount: cleanScoreBreakdowns?.recentlyPlayedCount || 0,
    cleanStreakMetadata: undefined // Will need real data
  };

  // Format the last updated date
  const formatLastUpdated = (dateString: string) => {
    if (!dateString) return 'Never';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: 'numeric'
    });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>Your Dust Report – unplayed</title>
        <meta name="description" content="A detailed breakdown of your Steam library neglect. See dust scores, clean scores, and top dust contributors." />
        <link rel="canonical" href="https://unplayed.lovable.app/dust" />
        <meta property="og:url" content="https://unplayed.lovable.app/dust" />
        <meta property="og:title" content="Your Dust Report – unplayed" />
        <meta property="og:description" content="A detailed breakdown of your Steam library neglect. See dust scores, clean scores, and top dust contributors." />
        <meta property="og:image" content="https://storage.googleapis.com/gpt-engineer-file-uploads/gKolm4BO26SZgtzHFVTH9PMyhqV2/social-images/social-1759980433279-Screenshot 2025-10-04 082507.png" />
        <meta name="twitter:title" content="Your Dust Report – unplayed" />
        <meta name="twitter:description" content="A detailed breakdown of your Steam library neglect. See dust scores, clean scores, and top dust contributors." />
      </Helmet>
      <Header />
      
      <main className="flex-grow w-full navbar-offset py-8 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8 flex items-center justify-between">
            <div>
              <h1 className="text-4xl font-bold font-space text-unplayed-mint mb-2">
                Your Dust Report™
              </h1>
              <p className="text-lg text-gray-300">
                A totally scientific breakdown of your glorious neglect.
              </p>
              {userMetrics?.lastCalculated && (
                <p className="text-sm text-gray-400 mt-1">
                  Last updated: {formatLastUpdated(userMetrics.lastCalculated)}
                </p>
              )}
            </div>
            
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button 
                    variant="outline" 
                    onClick={refreshData} 
                    disabled={isRefreshing}
                    className="text-unplayed-mint border-unplayed-mint/30 bg-unplayed-mint/10 hover:bg-unplayed-mint/20"
                  >
                    <RefreshCw className={`w-4 h-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
                    {isRefreshing ? "Recalculating..." : "Refresh Data"}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Recalculate dust scores and metrics from your latest library data</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="w-8 h-8 text-unplayed-mint animate-spin" />
              <span className="ml-2 text-lg text-gray-300">Computing dust particles...</span>
            </div>
          ) : !user ? (
            <div className="terminal-container p-8 text-center">
              <Wind className="w-16 h-16 mx-auto text-unplayed-mint mb-4" />
              <h2 className="text-2xl font-bold text-white mb-2">Connect Your Account</h2>
              <p className="text-gray-400 mb-6">
                Sign in with Steam to see your personalized dust report.
              </p>
              <Button onClick={() => navigate("/")}>
                Return to Home
              </Button>
            </div>
          ) : (
            <>
              <Tabs 
                defaultValue="dustScore" 
                value={activeTab} 
                onValueChange={setActiveTab}
                className="space-y-6"
              >
                <TabsList className="grid w-full max-w-md mx-auto grid-cols-4 bg-black/40 border border-unplayed-mint/20">
                  <TabsTrigger 
                    value="dustScore"
                    className="data-[state=active]:bg-unplayed-mint data-[state=active]:text-black"
                  >
                    Dust Score
                  </TabsTrigger>
                  <TabsTrigger 
                    value="clean"
                    className="data-[state=active]:bg-unplayed-mint data-[state=active]:text-black"
                  >
                    Clean Score
                  </TabsTrigger>
                  <TabsTrigger 
                    value="contributors"
                    className="data-[state=active]:bg-unplayed-mint data-[state=active]:text-black"
                  >
                    Top Dust
                  </TabsTrigger>
                  <TabsTrigger 
                    value="analysis"
                    className="data-[state=active]:bg-unplayed-mint data-[state=active]:text-black"
                  >
                    Analysis
                  </TabsTrigger>
                </TabsList>
                
                <TabsContent value="dustScore" className="space-y-4">
                  <DustScoreBreakdown 
                    totalScore={processedData.dustScore}
                    breakdown={processedData.dustScoreBreakdown}
                  />
                </TabsContent>
                
                <TabsContent value="clean" className="space-y-4">
                  <CleanScoreBreakdown
                    cleanScore={processedData.cleanScore}
                    breakdown={processedData.cleanScoreBreakdown}
                    cleanStreak={processedData.cleanStreak}
                    recentlyPlayedCount={processedData.recentlyPlayedCount}
                    cleanStreakMetadata={processedData.cleanStreakMetadata}
                  />
                </TabsContent>
                
                <TabsContent value="contributors" className="space-y-4">
                  <TopDustContributors 
                    contributors={processedData.topDustContributors}
                  />
                </TabsContent>
                
                <TabsContent value="analysis" className="space-y-4">
                  <DustScorePerGame 
                    avgDustScore={processedData.averageDustScore}
                    totalGames={processedData.totalGames}
                    unplayedGames={processedData.unplayedGames}
                  />
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </main>
      
      <Footer />
    </div>
  );
};

export default DustPage;
