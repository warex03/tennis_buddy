import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Refused } from './errors';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
export const configured = !!url && !!key;
export const AUTH_KEY = 'mp-auth';

let client: SupabaseClient | null = null;
/** The browser client. The session lives in localStorage, so an installed app stays signed in. */
export function sb(): SupabaseClient {
  if (!configured) throw new Refused('not_configured');
  return (client ??= createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: AUTH_KEY } }));
}

/** Gives up after 12 s: on court Wi-Fi a request can otherwise hang for minutes. */
export const patience = () => AbortSignal.timeout(12_000);
