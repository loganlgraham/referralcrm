import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { sameOriginRequest } from '@/lib/intelligence/panel';
import { connectMongo } from '@/lib/mongoose';
import { manageAhaAutoAssign } from '@/lib/server/aha-auto-assign-settings';

export const dynamic = 'force-dynamic';

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function handle(request: NextRequest) {
  if (!sameOriginRequest({
    requestOrigin: request.headers.get('origin'),
    pageOrigin: request.nextUrl.origin,
    fetchSite: request.headers.get('sec-fetch-site'),
  })) return json({ error: 'Cross-site requests are not allowed.' }, 403);

  const session = await getCurrentSession();
  if (!session?.user?.id) return json({ error: 'Unauthorized' }, 401);
  let enabled: boolean | undefined;
  if (request.method === 'PATCH') {
    const body = await request.json().catch(() => null);
    if (typeof body?.enabled !== 'boolean') return json({ error: 'Choose on or off.' }, 400);
    enabled = body.enabled;
  }
  await connectMongo();
  const result = await manageAhaAutoAssign(session.user.id, enabled);
  if ('error' in result) return json({ error: result.error }, result.status);
  return json(result);
}

export { handle as GET, handle as PATCH };
