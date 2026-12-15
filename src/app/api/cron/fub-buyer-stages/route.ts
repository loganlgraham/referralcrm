import { NextRequest, NextResponse } from 'next/server';
import { connectMongo } from '@/lib/mongoose';
import { retryFubBuyerStages } from '@/lib/server/fub-stage-sync';
import { liveFubEnabled } from '@/lib/server/live-fub-handoff';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !liveFubEnabled()) return NextResponse.json({ error: 'Unavailable' }, { status: 503 });
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await connectMongo();
  return NextResponse.json(await retryFubBuyerStages());
}
