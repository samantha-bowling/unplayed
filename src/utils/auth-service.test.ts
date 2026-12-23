import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '@/integrations/supabase/client';
import { endSession, sanitizeRedirectUrl } from './auth-service';

const KEY = 'sb-gwmygthanyycveyqqspr-auth-token';

describe('endSession', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(KEY, '{}');
    localStorage.setItem('unplayed:pile:me', 'kept');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('clears the saved session when the server returns an error', async () => {
    vi.spyOn(supabase.auth, 'signOut').mockResolvedValue({ error: new Error('offline') as never });
    expect(await endSession()).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(localStorage.getItem('unplayed:pile:me')).toBe('kept');
  });

  it('clears it when signing out throws', async () => {
    vi.spyOn(supabase.auth, 'signOut').mockRejectedValue(new Error('lock'));
    expect(await endSession()).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('leaves it to supabase-js when the server confirms', async () => {
    vi.spyOn(supabase.auth, 'signOut').mockResolvedValue({ error: null });
    expect(await endSession()).toBe(true);
  });
});

describe('sanitizeRedirectUrl', () => {
  it('keeps pages on this site, with their query and hash', () => {
    expect(sanitizeRedirectUrl('/library?show=all#top')).toBe('/library?show=all#top');
    expect(sanitizeRedirectUrl(`${window.location.origin}/u/1`)).toBe('/u/1');
  });

  it.each([null, '', 'https://other.example/x', '//other.example', '/\\other.example', '/.//other.example', '/x/..//other.example', 'javascript:alert(1)'])('sends %s home', (url) => {
    expect(sanitizeRedirectUrl(url)).toBe('/');
  });
});
