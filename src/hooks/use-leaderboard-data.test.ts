import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

import { ownEntry } from './use-leaderboard-data';

const row = { ranking: 7, clean_ranking: 3, previous_ranking: 9, previous_clean_ranking: 1, dust_score: 1234, clean_score: 61 };

describe('your own line on a board', () => {
  it('dust: rank, score and places moved all from the same snapshot row', () => {
    expect(ownEntry(row, 'dust')).toEqual({ rank: 7, score: 1234, move: 2, previous: 9, username: null, is_anonymous: false });
  });

  it('clean: its own rank, score and yesterday\'s clean rank', () => {
    expect(ownEntry(row, 'clean')).toEqual({ rank: 3, score: 61, move: -2, previous: 1, username: null, is_anonymous: false });
  });

  it('clean before any history (or a new member): no move', () => {
    expect(ownEntry({ ...row, previous_clean_ranking: null }, 'clean')).toMatchObject({ move: null, previous: null });
    expect(ownEntry({ ranking: 7, clean_ranking: 3, previous_ranking: 9, dust_score: 1, clean_score: 1 }, 'clean')).toMatchObject({ move: null, previous: null });
  });

  it('not ranked on that board', () => {
    expect(ownEntry({ ...row, clean_ranking: null }, 'clean')).toBeNull();
  });
});
