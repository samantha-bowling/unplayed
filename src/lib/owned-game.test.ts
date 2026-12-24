import { describe, expect, it } from 'vitest';
import { cleanOwnedGame } from '../../supabase/functions/shared/enhanced-steam-api-utils';

describe('a game from the Steam library import', () => {
  it('keeps the cleaned name, not the raw one', () => {
    expect(cleanOwnedGame({ appid: 7, name: 'Sex &amp; Coffee', playtime_forever: 12, content_descriptorids: [1] })).toMatchObject({
      appid: 7,
      name: 'Sex & Coffee',
      playtime_forever: 12,
      content_descriptorids: [1],
    });
  });

  it('fills what Steam left out', () => {
    expect(cleanOwnedGame({ appid: 8, rtime_last_played: 0 })).toMatchObject({ name: 'Unknown Game 8', playtime_forever: 0, rtime_last_played: null });
  });
});
