import { NextResponse } from 'next/server';
import { slugSchema } from '@/data/schemas';
import { loadPublic } from '@/lib/public';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

/** Asked every 5 seconds by the public page. Visitors never talk to the database themselves. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = slugSchema.safeParse((await params).slug); if (!slug.success) return NextResponse.json({ error: 'not_found' }, { status: 404, headers });
  try {
    const view = await loadPublic(slug.data);
    return view ? NextResponse.json(view, { headers }) : NextResponse.json({ error: 'not_found' }, { status: 404, headers });
  } catch (e) { console.error('public scoreboard', e); return NextResponse.json({ error: 'unavailable' }, { status: 503, headers }) }
}
