import { NextResponse } from 'next/server';
import { z } from 'zod';

import { requireAdmin } from '@/lib/auth';
import { isTransactionalEmailConfigured } from '@/lib/email';
import { connectMongo } from '@/lib/mongoose';
import { sendSelectedSurveys, sendSurveySchema } from '@/lib/server/send-survey';
import { resolveSurveyTask } from '@/lib/server/survey-task';
import {
  surveyOptions, type SurveyHistory, type SurveyPayment, type SurveyReferral,
} from '@/lib/server/survey-options';
import { NPSToken } from '@/models/nps-token';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

type Params = { params: { id: string } };
export const dynamic = 'force-dynamic';

async function loadOptions(referralId: string) {
  if (!/^[a-f\d]{24}$/i.test(referralId)) return null;
  await connectMongo();
  const fields = 'name email ahaDesignation';
  const referral = await Referral.findOne({ _id: referralId, deletedAt: null })
    .select('origin status clientType buyStatus sellStatus assignedAgent buySideAgent sellSideAgent borrower lender surveySkips')
    .populate('assignedAgent buySideAgent sellSideAgent lender', fields)
    .lean<SurveyReferral | null>();
  if (!referral) return null;
  const [payments, history] = await Promise.all([
    Payment.find({ referralId })
      .select('agentId side status propertyAddress usedAfc usedAfcAtClosing usedAssignedAgent agentAttribution closingDate terminatedAt')
      .populate('agentId', fields)
      .sort({ createdAt: -1 })
      .lean<SurveyPayment[]>(),
    NPSToken.find({ referralId })
      .select('type paymentId otherPaymentId inviteKey createdAt sentAt sendingAt submitted submittedAt sendCount expiresAt includeAgent includeOtherAgent includeMc recipientEmail')
      .sort({ createdAt: -1 })
      .lean<SurveyHistory[]>(),
  ]);
  return surveyOptions(referral, payments, history);
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

function surveyError(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status === 401 || status === 403) return fail('Admin access required.', status);
  return fail('Could not load survey information. Reopen surveys to check the latest status.', 500);
}

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAdmin();
    const options = await loadOptions(params.id);
    if (!options) return fail('Referral not found.', 404);
    return NextResponse.json({ deals: options.map(({ deal }) => deal) });
  } catch (error) {
    return surveyError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAdmin();
    const parsed = sendSurveySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail('Check the recipients, addresses, subjects and messages.', 400);
    const options = await loadOptions(params.id);
    if (!options) return fail('Referral not found.', 404);
    const option = options.find(({ deal }) => deal.id === parsed.data.dealId);
    if (!option || option.deal.skippedAt || option.deal.version !== parsed.data.version) {
      return fail('The referral or survey status changed. Reopen surveys to review it.', 409);
    }
    if (!isTransactionalEmailConfigured()) return fail('Email service is unavailable.', 503);
    const results = await sendSelectedSurveys(params.id, session.user.id, option, parsed.data);
    if (!results) return fail('Check the selected participants and survey status.', 409);
    if (option.deal.outcome === 'closed' && results.every((result) => result.sent)) {
      const { id, otherPaymentId } = option.deal;
      await Promise.all((otherPaymentId ? [id, otherPaymentId] : [id]).map((dealId) =>
        resolveSurveyTask({ referralId: params.id, dealId, actorId: session.user.id, action: 'sent' })));
    }
    const updated = await loadOptions(params.id);
    return NextResponse.json({ results, deals: updated?.map(({ deal }) => deal) ?? [] });
  } catch (error) {
    return surveyError(error);
  }
}

const skipSchema = z.object({ dealId: z.string(), version: z.string(), skip: z.boolean() }).strict();

export async function PATCH(request: Request, { params }: Params) {
  try {
    const session = await requireAdmin();
    const parsed = skipSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail('Choose a transaction.', 400);
    const { dealId, version, skip } = parsed.data;
    const options = await loadOptions(params.id);
    if (!options) return fail('Referral not found.', 404);
    const deal = options.find((entry) => entry.deal.id === dealId)?.deal;
    if (!deal || deal.version !== version || !!deal.skippedAt === skip ||
        (skip && deal.recipients.some((row) => row.sentAt || row.sending))) {
      return fail('Only transactions without invitations can be skipped. Reopen surveys to review.', 409);
    }
    const dealIds = deal.otherPaymentId ? [dealId, deal.otherPaymentId] : [dealId];
    const skippedAt = new Date();
    const updated = await Referral.updateOne(
      { _id: params.id, 'surveySkips.dealId': skip ? { $nin: dealIds } : { $all: dealIds } },
      skip
        ? { $push: { surveySkips: { $each: dealIds.map((id) => ({ dealId: id, skippedAt, skippedBy: session.user.id })) } } }
        : { $pull: { surveySkips: { dealId: { $in: dealIds } } } },
    );
    if (!updated.modifiedCount) return fail('Reopen surveys to review the latest status.', 409);
    const reloaded = await loadOptions(params.id);
    if (skip && reloaded?.some(({ deal: current }) =>
      dealIds.includes(current.id) && current.recipients.some((row) => row.sentAt || row.sending))) {
      await Referral.updateOne({ _id: params.id }, { $pull: { surveySkips: { dealId: { $in: dealIds }, skippedAt } } });
      return fail('A survey was already started. Reopen surveys to check its status.', 409);
    }
    if (deal.outcome === 'closed') {
      await Promise.all(dealIds.map((id) => resolveSurveyTask({
        referralId: params.id, dealId: id, actorId: session.user.id, action: skip ? 'skipped' : 'restored',
      })));
    }
    return NextResponse.json({ deals: reloaded?.map(({ deal }) => deal) ?? [] });
  } catch (error) {
    return surveyError(error);
  }
}
