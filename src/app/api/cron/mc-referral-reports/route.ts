import { NextRequest, NextResponse } from 'next/server';

import { isTransactionalEmailConfigured } from '@/lib/email';
import { connectMongo } from '@/lib/mongoose';
import { runDueMcReports } from '@/lib/server/mc-referral-report-cron';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !isTransactionalEmailConfigured()) {
    return NextResponse.json({ error: 'Unavailable' }, { status: 503 });
  }
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await connectMongo();
  return NextResponse.json(await runDueMcReports());
}
