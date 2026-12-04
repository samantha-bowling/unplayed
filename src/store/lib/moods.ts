/**
 * The classic picker's moods, re-exported for the store without pulling in its UI (the dropdown imports
 * lucide and the shadcn menu). The genre mapping itself lives in utils/game-mapping, shared with the old site.
 */
export { mapMoodToGenres } from '@/utils/game-mapping';

export const moodIds = [
  { id: 'cozy', name: 'COZY' },
  { id: 'adventure', name: 'ADVENTURE' },
  { id: 'challenge', name: 'CHALLENGE' },
  { id: 'story', name: 'STORY' },
  { id: 'quick', name: 'QUICK' },
] as const;
