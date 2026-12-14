import type { Types } from 'mongoose';
import { NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { preferredMcs } from '@/lib/server/preferred-mcs';
import { Referral } from '@/models/referral';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  try {
    await requireAdmin();
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status !== 401 && status !== 403) throw error;
    return NextResponse.json({ error: 'Admin access required.' }, { status });
  }
  if (!/^[a-f\d]{24}$/i.test(params.id)) return NextResponse.json({ error: 'Invalid referral.' }, { status: 400 });
  await connectMongo();
  const referral = await Referral.findOne({
    _id: params.id, deletedAt: null, origin: 'agent', clientType: { $ne: 'Seller' },
  }).select('buySideAgent assignedAgent').lean<{
    buySideAgent?: Types.ObjectId; assignedAgent?: Types.ObjectId;
  } | null>();
  const agentId = referral?.buySideAgent ?? referral?.assignedAgent;
  if (!agentId) return NextResponse.json({ error: 'No agent introduction found.' }, { status: 404 });
  return NextResponse.json(
    { agentId: String(agentId), suggestions: await preferredMcs(agentId) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
