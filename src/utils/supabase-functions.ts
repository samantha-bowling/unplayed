import { museumFunction } from '@/museum/fake-supabase';

/**
 * Unplayed v1 time capsule: edge functions aren't called; each one answers from
 * the capsule (see museumFunction).
 */
export async function callSupabaseFunction<T = any>(
  name: string,
  _payload: Record<string, any>,
  _method: 'POST' | 'GET' = 'POST'
): Promise<T> {
  const { data, error } = museumFunction(name);
  if (error) throw new Error(error.message);
  return data as T;
}
