import type { Types } from 'mongoose';

import { relationshipInsights } from '@/lib/feedback-insights';
import { toFeedbackResponse } from '@/lib/server/feedback-report';
import { LenderMC } from '@/models/lender';
import { NPSToken } from '@/models/nps-token';

type PartnerSurvey = Parameters<typeof toFeedbackResponse>[0];

/** Only ratings from partners on past closings inform an introduction. No comments or links are needed. */
export async function preferredMcs(agentId: Types.ObjectId) {
  const rows = await NPSToken.find({
    type: 'survey',
    submitted: true,
    outcome: 'closed',
    $or: [{ agentId }, { otherAgentId: agentId }],
    recipientRole: { $in: ['agent', 'mc'] },
    mcId: { $ne: null },
  })
    .select(
      'type referralId paymentId recipientName recipientRole agentId mcId agentScore mcScore submitted submittedAt createdAt willingness ' +
        'otherAgentId otherAgentScore otherWillingness recipientIsOtherAgent agentNotUsed otherAgentNotUsed mcNotUsed',
    )
    .lean<PartnerSurvey[]>();
  const names = new Map<string, string>();
  const pairs = relationshipInsights(
    rows.map((row) => toFeedbackResponse(row, names)),
    [],
  ).filter(
    ({ agent, fromAgent, fromMc, agentIntent, mcIntent }) =>
      agent.id === String(agentId) &&
      fromAgent !== null &&
      fromAgent >= 9 &&
      fromMc !== null &&
      fromMc >= 9 &&
      agentIntent === 'yes' &&
      mcIntent === 'yes',
  );
  if (!pairs.length) return [];

  const active = await LenderMC.find({
    _id: { $in: pairs.map((pair) => pair.mc.id) },
    active: { $ne: false },
  })
    .select('name')
    .lean<Array<{ _id: Types.ObjectId; name: string }>>();
  const available = new Map(active.map((mc) => [String(mc._id), mc.name]));
  return pairs
    .flatMap(({ mc, deals, agentCount, mcCount, fromAgent, fromMc }) => {
      const name = available.get(mc.id);
      if (!name || fromAgent === null || fromMc === null) return [];
      return [{ id: mc.id, name, deals, agentCount, mcCount, fromAgent, fromMc }];
    })
    .slice(0, 3);
}

export type PreferredMcList = {
  agentId: string;
  suggestions: Awaited<ReturnType<typeof preferredMcs>>;
};
