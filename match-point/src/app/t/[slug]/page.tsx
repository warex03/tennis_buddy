import type { Metadata } from 'next';
import { Scoreboard } from '@/components/scoreboard';
import { slugSchema } from '@/data/schemas';
import { loadPublic, type PublicView } from '@/lib/public';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Live scores · Match Point', robots: { index: false, follow: false } };

export default async function PublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = slugSchema.safeParse((await params).slug); let view: PublicView | null = null, down = false;
  if (slug.success) try { view = await loadPublic(slug.data) } catch (e) { console.error('public scoreboard', e); down = true }
  if (!slug.success || (!view && !down)) return <main className="wrap"><h1 className="mt-3 text-2xl">No scores here</h1><p className="hint mt-2">This scoreboard doesn’t exist, or the organizer has turned its public link off.</p></main>;
  return <Scoreboard slug={slug.data} initial={view} />;
}
