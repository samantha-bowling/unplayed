// Unplayed v1 time capsule: the real client is replaced by a stand-in that answers
// every query from src/museum/time-capsule.json. Nothing here talks to Supabase.
export { supabase } from '@/museum/fake-supabase';
