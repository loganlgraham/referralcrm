import { Types } from 'mongoose';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { buildAhaRouting, type AhaRoutingReferral } from '@/lib/server/aha-routing';
import { authorizeRoutingUser, routingJson } from '@/lib/server/routing-access';
import { isSurveySandbox } from '@/lib/server/survey-sandbox';
import { Referral } from '@/models/referral';

const inputSchema = z.object({
  testNote: z.string().max(4000).optional(),
  testZip: z.string().regex(/^\d{5}$/).optional(),
}).strict();

// POST keeps unsaved test notes out of URLs. This handler only reads local data.
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await authorizeRoutingUser(request, 'admin');
    if ('error' in auth) return auth.error;
    const input = inputSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return routingJson({ error: 'Check the test note and try again.' }, 400);
    if (input.data.testZip && (!isSurveySandbox() || process.env.ROUTING_LAB !== '1')) {
      return routingJson({ error: 'Test ZIPs are available only in the local routing lab.' }, 400);
    }
    const referral = Types.ObjectId.isValid(params.id) ? await Referral.findOne({
      _id: params.id, deletedAt: null, org: 'AHA', ahaBucket: 'AHA', origin: 'admin',
      'inboundEmail.channel': 'AHA', 'inboundEmail.messageId': { $exists: true, $ne: '' },
    }).select('org ahaBucket clientType lookingInZip lookingInZips lender loanType estPurchasePriceCents notes inboundEmail.messageId')
      .lean<AhaRoutingReferral | null>() : null;
    if (!referral) return routingJson({ error: 'Open an AHA email referral to compare matches.' }, 404);
    const { comparison } = await buildAhaRouting(referral, input.data);
    return routingJson(comparison);
  } catch {
    return routingJson({ error: 'Unable to load the routing preview. Try again.' }, 503);
  }
}
