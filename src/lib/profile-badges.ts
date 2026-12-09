import { cleanTier, dustLevel } from '@/store/lib/arcade';

/**
 * Profile badge configuration for user-selectable stats
 * Users can choose 2 badges to display on their profile
 */

import { 
  Gamepad2, 
  Clock, 
  Tag, 
  Sparkles, 
  TrendingUp, 
  DollarSign, 
  Flame, 
  Trophy,
  Library
} from 'lucide-react';

export type ProfileBadgeType = 
  | 'total_games'
  | 'total_playtime'
  | 'top_genre'
  | 'top_played_game'
  | 'dustiest_game'
  | 'dust_score'
  | 'clean_score'
  | 'clean_streak'
  | 'library_value'
  | 'recently_played'
  | 'leaderboard_rank'
  | 'played_games';

export type ProfileBadge = {
  id: ProfileBadgeType;
  name: string;
  icon: any;
  description: string;
  format: (value: any) => { label: string; value: string; subtitle?: string };
};

export const PROFILE_BADGES: Record<ProfileBadgeType, ProfileBadge> = {
  total_games: {
    id: 'total_games',
    name: 'Titles',
    icon: Gamepad2,
    description: 'Games on your shelf',
    format: (metrics) => ({
      label: 'Titles',
      value: metrics?.total_games?.toLocaleString() || '0',
      subtitle: 'on the shelf',
    }),
  },
  total_playtime: {
    id: 'total_playtime',
    name: 'Hours played',
    icon: Clock,
    description: 'Hours played, all games',
    format: (metrics) => ({
      label: 'Hours played',
      value: `${Math.round(metrics?.total_playtime_hours || 0)}h`,
      subtitle: 'all games',
    }),
  },
  top_genre: {
    id: 'top_genre',
    name: 'Top genre',
    icon: Tag,
    description: 'Your most collected genre',
    format: (genreStats) => {
      const topGenre = genreStats?.[0];
      return {
        label: 'Top genre',
        value: topGenre?.genre_name || 'None',
        // Visitors get genre names only (counts would reveal library size).
        subtitle: typeof topGenre?.game_count === 'number' ? `${topGenre.game_count} games` : undefined,
      };
    },
  },
  top_played_game: {
    id: 'top_played_game',
    name: 'Most played',
    icon: TrendingUp,
    description: 'Your most played game by hours',
    format: (topPlayedGame) => {
      const hours = topPlayedGame?.playtime_hours || 0;
      return {
        label: 'Most played',
        value: topPlayedGame?.game_name || 'None',
        subtitle: hours > 0 ? `${Math.round(hours)} h played` : undefined,
      };
    },
  },
  dustiest_game: {
    id: 'dustiest_game',
    name: 'Dustiest',
    icon: Sparkles,
    description: 'Your highest Dust Score game',
    format: (dustiestGame) => ({
      label: 'Dustiest',
      value: dustiestGame?.game_name || 'None',
      subtitle: dustiestGame ? `${dustiestGame.current_dust_score} dust` : undefined,
    }),
  },
  dust_score: {
    id: 'dust_score',
    name: 'Dust',
    icon: Sparkles,
    description: 'Every unplayed game\'s dust, added up',
    format: (metrics) =>
      // a visitor looking at an ANONYMOUS member: the tier, not the exact score (it would match the board)
      metrics && metrics.total_dust_score == null && typeof metrics.dust_band === 'number'
        ? { label: 'Dust', value: dustLevel(metrics.dust_band).name, subtitle: 'dust level' }
        : {
      label: 'Dust',
      value: metrics?.total_dust_score?.toLocaleString() || '0',
      // unplayed_games is 0 for visitors (stripped) and can lag behind the score, so only say
      // "not dusty" when the score itself is zero.
      subtitle: metrics?.unplayed_games
        ? `${metrics.unplayed_games} unplayed`
        : metrics?.total_dust_score
          ? undefined
          : 'not dusty',
    },
  },
  clean_score: {
    id: 'clean_score',
    name: 'Clean Score',
    icon: TrendingUp,
    description: 'How well you play what you own, out of 100',
    format: (metrics) =>
      metrics && metrics.clean_score == null && typeof metrics.clean_band === 'number'
        ? { label: 'Clean Score', value: cleanTier(metrics.clean_band), subtitle: 'clean tier' }
        : {
      label: 'Clean Score',
      value: metrics?.clean_score?.toString() || '0',
      // the database stores a slug ("needs-wipe"): show the tier's name for the score instead
      subtitle: metrics?.clean_score != null ? cleanTier(metrics.clean_score) : 'counting…',
    },
  },
  clean_streak: {
    id: 'clean_streak',
    name: 'Clean streak',
    icon: Flame,
    description: "Days in a row you've played something, going by each game's last-played date",
    format: (metrics) => ({
      label: 'Clean streak',
      value: `${metrics?.clean_streak || 0} ${metrics?.clean_streak === 1 ? 'day' : 'days'}`,
      subtitle: 'days in a row',
    }),
  },
  library_value: {
    id: 'library_value',
    name: 'Library value',
    icon: DollarSign,
    description: "Your library at today's Steam prices",
    format: (metrics) => ({
      label: 'Library value',
      value: `$${((metrics?.total_library_value_cents || 0) / 100).toFixed(0)}`,
      subtitle: "at today's prices",
    }),
  },
  recently_played: {
    id: 'recently_played',
    name: 'Played lately',
    icon: Flame,
    description: 'Games played in the last 30 days',
    format: (metrics) => ({
      label: 'Played lately',
      value: metrics?.recently_played_count?.toString() || '0',
      subtitle: 'last 30 days',
    }),
  },
  leaderboard_rank: {
    id: 'leaderboard_rank',
    name: 'Rank',
    icon: Trophy,
    description: 'Your place on Dust Dynasty',
    format: (ranking) => ({
      label: 'Rank',
      value: ranking ? `#${ranking}` : '—',
      subtitle: ranking ? 'Dust Dynasty' : 'not on the board',
    }),
  },
  played_games: {
    id: 'played_games',
    name: 'Played',
    icon: Library,
    description: 'Games played for 30 minutes or more',
    format: (metrics) => ({
      label: 'Played',
      value: metrics?.played_games?.toLocaleString() || '0',
      subtitle: '30 min or more',
    }),
  },
};

export const DEFAULT_BADGES: [ProfileBadgeType, ProfileBadgeType] = [
  'total_games',
  'total_playtime',
];
