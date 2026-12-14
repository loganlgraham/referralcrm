import { NextRequest, NextResponse } from 'next/server';

import { connectMongo } from '@/lib/mongoose';
import { NPSToken } from '@/models/nps-token';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { Referral } from '@/models/referral';
import { logReferralActivity } from '@/lib/server/activities';
import { createAdminNotifications } from '@/lib/server/notifications';
import { updateNPSScore } from '@/lib/server/nps';
import {
  legacyResponse,
  parseSurveyResponse,
  publicQuestions,
  type Invitation,
} from '@/lib/server/survey-response';

const invalid = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const input = await request.json().catch(() => null);
  const token = input?.token;
  if (typeof token !== 'string' || !token || token.length > 128)
    return invalid('Invalid survey link');

  await connectMongo();
  const invite = await NPSToken.findOne({ token }).lean<Invitation | null>();
  if (!invite) return invalid('Invalid survey link', 404);
  if (invite.submitted) return invalid('Survey already submitted');
  if (invite.expiresAt <= new Date()) return invalid('Survey link has expired');

  let values: Record<string, unknown>;
  let content: string;
  const targets: Array<['agent' | 'lender', string]> = [];
  if (invite.type === 'survey') {
    const questions = publicQuestions(invite);
    if (!questions) return invalid('Invalid survey link');
    const parsed = parseSurveyResponse(questions, input);
    if (!parsed.success)
      return invalid('Please answer the questions on this survey.');
    values = parsed.data;
    const { agentScore, otherAgentScore, mcScore } = parsed.data;
    const labels: string[] = [];
    if (agentScore != null && invite.agentId) {
      labels.push(`${invite.agentName} ${agentScore}/10`);
      if (invite.outcome === 'closed')
        targets.push(['agent', String(invite.agentId)]);
    }
    if (otherAgentScore != null && invite.otherAgentId) {
      labels.push(`${invite.otherAgentName} ${otherAgentScore}/10`);
      if (invite.outcome === 'closed')
        targets.push(['agent', String(invite.otherAgentId)]);
    }
    if (mcScore != null && invite.mcId) {
      labels.push(`${invite.mcName} ${mcScore}/10`);
      if (invite.outcome === 'closed')
        targets.push(['lender', String(invite.mcId)]);
    }
    content = `Survey completed by ${invite.recipientName}${labels.length ? ' · ' + labels.join(', ') : ''}.`;
  } else {
    const parsed = legacyResponse.safeParse(input);
    if (!parsed.success || !invite.targetId)
      return invalid('Invalid survey response');
    const { score } = parsed.data;
    values = { score };
    const agent = invite.type === 'agent';
    const person = agent
      ? await Agent.findById(invite.targetId)
          .select('name')
          .lean<{ name: string } | null>()
      : await LenderMC.findById(invite.targetId)
          .select('name')
          .lean<{ name: string } | null>();
    if (agent) targets.push(['agent', String(invite.targetId)]);
    const role = agent ? 'agent' : 'mortgage consultant';
    content = `Satisfaction rating received for ${role} ${person?.name ?? 'Unknown'}: ${score}/10.`;
  }

  // Resending rotates the token. A stale form or a second click must not record another response.
  const now = new Date();
  const saved = await NPSToken.findOneAndUpdate(
    {
      _id: invite._id,
      token,
      submitted: false,
      expiresAt: { $gt: now },
      sendingAt: null,
    },
    { $set: { ...values, submitted: true, submittedAt: now } },
  );
  if (!saved) return invalid('This survey link is no longer available.', 409);

  const notify = async () => {
    const referral = await Referral.findById(invite.referralId)
      .select('borrower.name')
      .lean<{ borrower?: { name?: string } } | null>();
    await createAdminNotifications({
      type: 'nps_survey_completed',
      referralId: invite.referralId,
      borrowerName: referral?.borrower?.name || 'Unknown',
      actorRole: invite.recipientRole ?? 'Survey respondent',
      actorName: invite.recipientName ?? 'Survey respondent',
      content,
    });
  };
  // The submission is final even if an auxiliary notification fails.
  const tasks = await Promise.allSettled([
    notify(),
    logReferralActivity({
      referralId: invite.referralId,
      actorRole: 'system',
      actorId: null,
      channel: 'update',
      content,
    }),
    ...targets.map(([role, id]) => updateNPSScore(role, id)),
  ]);
  for (const task of tasks) {
    if (task.status === 'rejected')
      console.error(
        'Failed to process completed survey',
        invite._id,
        task.reason,
      );
  }
  return NextResponse.json({ success: true });
}
