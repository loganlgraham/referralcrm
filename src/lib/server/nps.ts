import crypto from 'crypto';
import { Types } from 'mongoose';

import { calculateNPS, overallNps } from '@/lib/nps-scores';
import { NPSToken } from '@/models/nps-token';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';

export function generateNPSToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** Only completed closings measure individual NPS. Old lender links rated the company. */
export async function updateNPSScore(type: 'agent' | 'lender', targetId: string): Promise<void> {
  const isAgent = type === 'agent';
  const id = new Types.ObjectId(targetId);
  const closing = { type: 'survey', outcome: 'closed' };
  const numeric = { $type: 'number' };
  const scores = await NPSToken.find({
    submitted: true,
    $or: isAgent
      ? [
          { type: 'agent', targetId: id },
          { ...closing, agentId: id, agentScore: numeric, agentNotUsed: { $ne: true } },
          { ...closing, otherAgentId: id, otherAgentScore: numeric, otherAgentNotUsed: { $ne: true } },
        ]
      : [{ ...closing, mcId: id, mcScore: numeric, mcNotUsed: { $ne: true } }],
  })
    .select('score agentScore otherAgentId otherAgentScore mcScore recipientRole type')
    .lean<
      {
        type: string;
        score?: number;
        agentScore?: number;
        otherAgentId?: Types.ObjectId;
        otherAgentScore?: number;
        mcScore?: number;
        recipientRole?: string;
      }[]
    >();
  const client: number[] = [];
  const partner: number[] = [];
  for (const row of scores) {
    const agentScore = row.otherAgentId?.equals(id) ? row.otherAgentScore : row.agentScore;
    const value = row.type === 'agent' ? row.score : isAgent ? agentScore : row.mcScore;
    if (typeof value !== 'number' || value < 0 || value > 10) continue;
    const bucket = row.type === 'agent' || row.recipientRole === 'client' ? client : partner;
    bucket.push(value);
  }
  const npsScore = overallNps(calculateNPS(client), calculateNPS(partner));
  if (npsScore === null) return;
  if (isAgent) await Agent.findByIdAndUpdate(id, { npsScore });
  else await LenderMC.findByIdAndUpdate(id, { npsScore });
}
