import { NextRequest, NextResponse } from 'next/server';

import { connectMongo } from '@/lib/mongoose';
import { reconcileScheduledClosingTasks } from '@/lib/server/closing-task-reconciler';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Repair a bounded batch independently of the closing-reminder email job. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'Cron job not configured' }, { status: 503 });
  }
  if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await connectMongo();
    const report = await reconcileScheduledClosingTasks();
    return NextResponse.json({
      success: report.failed === 0,
      timestamp: new Date().toISOString(),
      ...report,
    });
  } catch (error) {
    console.error('[Closing Tasks] Scheduled reconciliation failed:', error);
    return NextResponse.json({ error: 'Closing task reconciliation failed' }, { status: 500 });
  }
}
