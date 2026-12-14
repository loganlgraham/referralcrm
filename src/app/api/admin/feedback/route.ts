import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getCurrentSession } from '@/lib/auth';
import { feedbackFilters, loadFeedbackReport } from '@/lib/server/feedback-report';
import { feedbackAiEnabled, feedbackReview } from '@/lib/server/feedback-review';

export const dynamic = 'force-dynamic';

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function feedback(request: NextRequest, analyze: boolean) {
  const session = await getCurrentSession();
  if (session?.user?.role !== 'admin') return reply({ error: 'Admin access required.' }, session ? 403 : 401);
  const filters = feedbackFilters.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!filters.success) return reply({ error: 'Invalid feedback filters.' }, 400);

  if (!analyze) {
    return reply({ ...(await loadFeedbackReport(filters.data)), aiEnabled: feedbackAiEnabled() });
  }

  if (!feedbackAiEnabled()) return reply({ error: 'AI review is unavailable in this environment.' }, 503);
  const body = z
    .object({ question: z.string().trim().min(1).max(500) })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return reply({ error: 'Enter a question of up to 500 characters.' }, 400);
  const report = await loadFeedbackReport(filters.data);
  try {
    return reply(await feedbackReview(report, filters.data.outcome, body.data.question));
  } catch {
    return reply({ error: 'AI review is unavailable. You can still review the original comments.' }, 502);
  }
}

export const GET = (request: NextRequest) => feedback(request, false);
export const POST = (request: NextRequest) => feedback(request, true);
