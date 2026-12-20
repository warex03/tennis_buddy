// Server only. Turns the database's public answer into the short names and scores a visitor may see.
// Ids, first names, point logs and everything else stay here.
import { createClient } from '@supabase/supabase-js';
import { makeNamer } from '@/domain/names';
import { formatLine } from '@/domain/scoring';
import { table } from '@/domain/tournament';
import { publicPayloadSchema, readFormat, readMatch } from '@/data/schemas';
import { toMatch } from '@/data/to-match';
import { rowViews, type RowView } from './rows';

export interface PublicStanding { names: string[]; w: number; l: number; s: number; g: number }
export interface PublicView { name: string; line: string; finished: boolean; rows: RowView[]; standings: PublicStanding[] }

/** null when the tournament doesn't exist or its public link is off; visitors can't tell which. */
export async function loadPublic(slug: string): Promise<PublicView | null> {
  // SUPABASE_URL lets the server (a local container, say) reach the database under another address than the browser does
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase is not configured');
  const { data, error } = await createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }).rpc('get_public_tournament', { p_slug: slug }).abortSignal(AbortSignal.timeout(8000));
  if (error) throw new Error(error.message);
  if (!data) return null;

  const { tournament: t, players, matches } = publicPayloadSchema.parse(data), format = readFormat(t.format);
  // "DC" → "D C", so the naming rules read the same initials from it as from the full last name in the app
  const everyone = players.map(p => ({ id: p.id, first: p.first_name, last: [...p.last_initials].join(' '), nick: p.nickname, gone: p.removed }));
  const names = makeNamer(everyone.filter(p => !p.gone), new Map(everyone.map(p => [p.id, p])));
  const domainMatches = matches.map(m => toMatch(readMatch(m)));
  const rows = rowViews(domainMatches, names, format).map((r, i) => ({ ...r, id: String(i) }));
  const standings: PublicStanding[] = table(domainMatches).map(r => ({ names: names.list(r.p), w: r.w, l: r.l, s: r.s, g: r.g }));
  return { name: t.name, line: `${t.kind === 'doubles' ? 'Doubles' : 'Singles'}. ${formatLine(format)}`, finished: !!t.finished_at, rows, standings };
}
