import { subDays, startOfDay } from 'date-fns';
import { utcToZonedTime, zonedTimeToUtc } from 'date-fns-tz';
import { Types } from 'mongoose';
import { z } from 'zod';

import { connectMongo } from '@/lib/mongoose';
import { NPSToken } from '@/models/nps-token';
import { Agent } from '@/models/agent';
import { Referral } from '@/models/referral';
import {
  individualInsights,
  programInsights,
  relationshipInsights,
  type FeedbackResponse,
  type Participant,
  type SurveyRole,
  type Willingness,
} from '@/lib/feedback-insights';

const id = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .optional();
export const feedbackFilters = z.object({
  days: z.enum(['30', '90', '365', 'all']).default('90'),
  outcome: z.enum(['closed', 'unsuccessful']).default('closed'),
  source: z.enum(['client', 'agent', 'mc', 'all']).default('all'),
  network: z.enum(['AHA', 'AHA_OOS', 'all']).default('all'),
  agentId: id,
  mcId: id,
  referralId: id,
});

type Token = {
  _id: Types.ObjectId;
  referralId: Types.ObjectId;
  paymentId?: Types.ObjectId;
  type: 'agent' | 'lender' | 'survey';
  recipientName: string;
  recipientRole?: SurveyRole;
  includeAgent?: boolean;
  includeOtherAgent?: boolean;
  includeMc?: boolean;
  agentId?: Types.ObjectId;
  agentName?: string;
  agentSide?: Participant['side'];
  agentNotUsed?: boolean;
  agentFeedback?: string;
  agentLimitedContact?: boolean;
  otherAgentId?: Types.ObjectId;
  otherAgentName?: string;
  otherAgentSide?: Participant['side'];
  otherAgentNotUsed?: boolean;
  otherAgentScore?: number;
  otherAgentFeedback?: string;
  otherAgentLimitedContact?: boolean;
  recipientIsOtherAgent?: boolean;
  otherWillingness?: Willingness;
  mcId?: Types.ObjectId;
  mcName?: string;
  mcNotUsed?: boolean;
  mcFeedback?: string;
  targetId?: Types.ObjectId;
  score?: number;
  agentScore?: number;
  mcScore?: number;
  submittedAt?: Date;
  sentAt?: Date;
  createdAt: Date;
  submitted: boolean;
  willingness?: Willingness;
  feedback?: string;
  inviteKey?: string;
};

export function toFeedbackResponse(row: Token, agentNames: Map<string, string>): FeedbackResponse {
  const agentId = row.type === 'agent' ? row.targetId : row.agentId;
  const otherAgentId =
    row.otherAgentId && String(row.otherAgentId) !== String(agentId) ? row.otherAgentId : null;
  const legacyCompany = row.type === 'lender';
  const role = row.recipientRole ?? (legacyCompany ? 'agent' : 'client');
  return {
    id: String(row._id),
    referralId: String(row.referralId),
    dealId: row.paymentId
      ? String(row.paymentId)
      : String(row.referralId) + (row.inviteKey?.includes(':lost-sell:') ? ':sell' : ':buy'),
    submittedAt: (row.submittedAt ?? row.createdAt).toISOString(),
    role,
    respondent: row.recipientName,
    recipientIsOtherAgent: row.recipientIsOtherAgent,
    agent: agentId
      ? {
          id: String(agentId),
          name: row.agentName || agentNames.get(String(agentId)) || 'Agent',
          side: row.agentSide,
          notUsed: row.agentNotUsed,
          limitedContact:
            role === 'client' && row.includeAgent && row.agentNotUsed && row.agentLimitedContact,
          skipped: row.includeAgent && !row.agentNotUsed && row.agentScore == null,
        }
      : null,
    otherAgent: otherAgentId
      ? {
          id: String(otherAgentId),
          name: row.otherAgentName || 'Agent',
          side: row.otherAgentSide,
          notUsed: row.otherAgentNotUsed,
          limitedContact:
            role === 'client' &&
            row.includeOtherAgent &&
            row.otherAgentNotUsed &&
            row.otherAgentLimitedContact,
          skipped: row.includeOtherAgent && !row.otherAgentNotUsed && row.otherAgentScore == null,
        }
      : null,
    mc: row.mcId
      ? {
          id: String(row.mcId),
          name: row.mcName || 'Mortgage consultant',
          notUsed: row.mcNotUsed,
          skipped: row.includeMc && !row.mcNotUsed && row.mcScore == null,
        }
      : null,
    agentScore: row.agentNotUsed ? null : ((row.type === 'agent' ? row.score : row.agentScore) ?? null),
    otherAgentScore: otherAgentId && !row.otherAgentNotUsed ? (row.otherAgentScore ?? null) : null,
    mcScore: row.mcNotUsed ? null : (row.mcScore ?? null),
    companyScore: legacyCompany ? (row.score ?? null) : null,
    willingness: row.willingness ?? null,
    otherWillingness: row.otherWillingness ?? null,
    feedback: row.feedback?.trim() ?? '',
    agentFeedback: row.agentFeedback?.trim(),
    otherAgentFeedback: row.otherAgentFeedback?.trim(),
    mcFeedback: row.mcFeedback?.trim(),
  };
}

const zone = 'America/Denver';
export function feedbackWindow(days: string, now: Date) {
  const localToday = startOfDay(utcToZonedTime(now, zone));
  const since = (n: number) => zonedTimeToUtc(subDays(localToday, n - 1), zone);
  return days === 'all'
    ? { start: null, previous: null }
    : { start: since(Number(days)), previous: since(Number(days) * 2) };
}

export async function loadFeedbackReport(filters: z.infer<typeof feedbackFilters>) {
  await connectMongo();
  const { start, previous } = feedbackWindow(filters.days, new Date());
  const conditions: object[] = [
    filters.outcome === 'closed' ? { outcome: { $ne: 'unsuccessful' } } : { outcome: 'unsuccessful' },
    { $or: [{ submitted: true }, { sentAt: { $type: 'date' } }, { type: { $in: ['agent', 'lender'] } }] },
  ];
  if (filters.source !== 'all') {
    const legacy = filters.source === 'agent' ? 'lender' : filters.source === 'client' ? 'agent' : null;
    conditions.push({ $or: [{ recipientRole: filters.source }, ...(legacy ? [{ type: legacy }] : [])] });
  }
  let selectedAgents: Set<string> | undefined;
  if (filters.agentId || filters.network !== 'all') {
    const ids =
      filters.network === 'all'
        ? [filters.agentId]
        : await Agent.distinct('_id', {
            ahaDesignation: filters.network,
            ...(filters.agentId ? { _id: filters.agentId } : {}),
          });
    selectedAgents = new Set(ids.map(String));
    conditions.push({
      $or: [
        { agentId: { $in: ids } },
        { otherAgentId: { $in: ids } },
        { type: 'agent', targetId: { $in: ids } },
      ],
    });
  }
  if (filters.mcId) conditions.push({ mcId: filters.mcId });
  if (filters.referralId) conditions.push({ referralId: filters.referralId });
  if (previous)
    conditions.push({
      $or: [
        { submittedAt: { $gte: previous } },
        { sentAt: { $gte: start } },
        { createdAt: { $gte: previous } },
      ],
    });
  // Only return normalized responses; invitations, copy addresses and private tokens stay on the server.
  const rows = await NPSToken.find({ $and: conditions })
    .select(
      'type referralId paymentId inviteKey score targetId recipientName recipientRole submitted submittedAt createdAt sentAt willingness feedback ' +
        'includeAgent includeOtherAgent includeMc agentId agentName agentSide agentNotUsed agentScore agentFeedback mcId mcName mcNotUsed mcScore mcFeedback ' +
        'agentLimitedContact otherAgentLimitedContact ' +
        'otherAgentId otherAgentName otherAgentSide otherAgentNotUsed otherAgentScore otherAgentFeedback otherWillingness recipientIsOtherAgent',
    )
    .sort({ submittedAt: -1 })
    .lean<Token[]>();
  const legacyIds = rows.filter((row) => row.type === 'agent' && row.targetId).map((row) => row.targetId);
  const agents = legacyIds.length
    ? await Agent.find({ _id: { $in: legacyIds } })
        .select('name')
        .lean<{ _id: Types.ObjectId; name: string }[]>()
    : [];
  const names = new Map(agents.map((a) => [String(a._id), a.name]));
  const responses: FeedbackResponse[] = [];
  const prior: FeedbackResponse[] = [];
  let sent = 0,
    returned = 0;
  for (const row of rows) {
    // Response counts use submission dates. Completion rate follows invitations sent in the window.
    if (!start || (row.sentAt ?? row.createdAt) >= start) {
      sent += 1;
      if (row.submitted) returned += 1;
    }
    if (!row.submitted) continue;
    const date = row.submittedAt ?? row.createdAt;
    if (!start || date >= start) responses.push(toFeedbackResponse(row, names));
    else if (previous && date >= previous) prior.push(toFeedbackResponse(row, names));
  }
  const selected = (agentId: string) => !selectedAgents || selectedAgents.has(agentId);
  const ids = new Set<string>();
  for (const row of responses) {
    if (!row.mc || row.mc.notUsed) continue;
    for (const agent of [row.agent, row.otherAgent]) {
      if (agent && !agent.notUsed && selected(agent.id)) ids.add(agent.id);
    }
  }
  const introductions =
    ids.size && filters.outcome === 'closed'
      ? await Referral.aggregate<{
          _id: { agent: Types.ObjectId; mc: Types.ObjectId | null };
          count: number;
        }>([
          {
            $match: {
              origin: 'agent',
              assignedAgent: { $in: Array.from(ids, (value) => new Types.ObjectId(value)) },
              deletedAt: null,
            },
          },
          { $group: { _id: { agent: '$assignedAgent', mc: '$lender' }, count: { $sum: 1 } } },
        ])
      : [];
  const closed = filters.outcome === 'closed';
  return {
    responses,
    sent,
    returned,
    program: programInsights(responses, prior),
    people: closed
      ? individualInsights(responses).filter((person) => person.role === 'mc' || selected(person.id))
      : [],
    relationships: closed
      ? relationshipInsights(
          responses,
          introductions.map(({ _id, count }) => ({
            agentId: String(_id.agent),
            mcId: _id.mc ? String(_id.mc) : null,
            count,
          })),
        ).filter((pair) => selected(pair.agent.id))
      : [],
  };
}
export type FeedbackReport = Awaited<ReturnType<typeof loadFeedbackReport>>;
