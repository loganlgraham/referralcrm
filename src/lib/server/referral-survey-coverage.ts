import type { Types } from 'mongoose';

import {
  surveyOptions, type SurveyHistory, type SurveyPayment, type SurveyReferral,
} from '@/lib/server/survey-options';
import type { SurveyDeal } from '@/lib/survey-invitations';
import type { SurveyCoverage, SurveyStatus } from '@/lib/survey-status';
import { NPSToken } from '@/models/nps-token';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

const batchSize = 500;
const participantFields = 'name email ahaDesignation';

function groupByReferral<T extends { referralId: Types.ObjectId }>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = String(row.referralId);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

function transactionStatus(deal: SurveyDeal): Exclude<SurveyStatus, 'eligible'> {
  const invited = deal.recipients.filter((person) => person.sentAt || person.submittedAt);
  if (!invited.length) return deal.skippedAt ? 'skipped' : 'unsent';
  if (invited.length < deal.recipients.length) return 'partial';
  return invited.every((person) => person.submittedAt) ? 'completed' : 'awaiting';
}

/** Count transactions before paging. A referral matches once if any side or deal matches. */
export async function referralSurveyCoverage(query: Record<string, unknown>, status: SurveyStatus) {
  const coverage: SurveyCoverage = {
    eligible: 0, sent: 0, unsent: 0, partial: 0, awaiting: 0, completed: 0, skipped: 0,
  };
  const referralIds: Types.ObjectId[] = [];
  const referrals = Referral.find({ $and: [query, { origin: { $ne: 'agent' } }] })
    .select('origin status clientType buyStatus sellStatus assignedAgent buySideAgent sellSideAgent borrower.name borrower.email lender surveySkips')
    .populate('assignedAgent buySideAgent sellSideAgent lender', participantFields)
    .lean<(SurveyReferral & { _id: Types.ObjectId })[]>()
    .cursor({ batchSize });

  await referrals.eachAsync(async (batch) => {
    const filter = { referralId: { $in: batch.map((row) => row._id) } };
    // Active deals matter too. They prevent a second survey for a lost side.
    const [payments, history] = await Promise.all([
      Payment.find(filter)
        .select('referralId agentId side status usedAfc usedAfcAtClosing usedAssignedAgent agentAttribution')
        .populate('agentId', participantFields)
        .lean<(SurveyPayment & { referralId: Types.ObjectId })[]>(),
      NPSToken.find(filter)
        .select('referralId type paymentId otherPaymentId inviteKey createdAt sentAt sendingAt submitted submittedAt sendCount expiresAt')
        .sort({ createdAt: -1 })
        .lean<(SurveyHistory & { referralId: Types.ObjectId })[]>(),
    ]);
    const dealsByReferral = groupByReferral(payments);
    const historyByReferral = groupByReferral(history);
    for (const referral of batch) {
      const id = String(referral._id);
      const options = surveyOptions(referral, dealsByReferral.get(id) ?? [], historyByReferral.get(id) ?? []);
      let matches = false;
      for (const { deal } of options) {
        const stage = transactionStatus(deal);
        const transactions = deal.otherPaymentId ? 2 : 1;
        coverage.eligible += transactions;
        coverage[stage] += transactions;
        if (stage !== 'unsent' && stage !== 'skipped') coverage.sent += transactions;
        if (status === 'eligible' || status === stage) matches = true;
      }
      if (matches) referralIds.push(referral._id);
    }
  }, { batchSize });
  return { coverage, referralIds };
}
