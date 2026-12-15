import { NextResponse } from 'next/server';

import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { decideInboundDuplicate } from '@/lib/server/inbound-duplicates';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (session.user.role !== 'admin') {
    return NextResponse.json({ error: 'Only admins can review duplicate referrals.' }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const decision = body?.decision;
  if (!/^[a-f\d]{24}$/i.test(params.id) || (decision !== 'accept' && decision !== 'reject')) {
    return NextResponse.json({ error: 'Invalid review or decision.' }, { status: 400 });
  }
  try {
    await connectMongo();
    const result = await decideInboundDuplicate(params.id, decision, session.user.id);
    if (!result) return NextResponse.json({ error: 'Review not found.' }, { status: 404 });
    if (result.status === 'conflict') {
      return NextResponse.json({ error: 'This duplicate is no longer pending.' }, { status: 409 });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error('Failed to review duplicate referral', { reviewId: params.id, error: (error as Error).name });
    return NextResponse.json({ error: 'Could not confirm your decision. Please try again.' }, { status: 503 });
  }
}
