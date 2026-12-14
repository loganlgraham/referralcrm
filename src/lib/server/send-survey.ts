import { z } from 'zod';

import { sendTransactionalEmail } from '@/lib/email';
import { renderSurveyInvitation } from '@/lib/email-templates/survey-invitation';
import { getReferralAppBaseUrl } from '@/lib/referral-links';
import { logReferralActivity } from '@/lib/server/activities';
import { generateNPSToken } from '@/lib/server/nps';
import { invitationKey, type SurveyOption } from '@/lib/server/survey-options';
import {
  maxSurveyCopies,
  maxSurveySubjectLength,
  maxSurveyBodyLength,
  surveyInvitation,
  surveyNames,
  surveyRoleNames,
  type SurveyDelivery,
  type SurveyEmail,
  type SurveyRecipient,
} from '@/lib/survey-invitations';
import { NPSToken } from '@/models/nps-token';
import { Referral } from '@/models/referral';

const recipientSchema = z.object({
  role: z.enum(['agent', 'otherAgent', 'mc', 'client']),
  includeAgent: z.boolean().optional(),
  includeOtherAgent: z.boolean().optional(),
  includeMc: z.boolean().optional(),
  resend: z.boolean().default(false),
  emailDraft: z.object({
    subject: z.string().min(1).max(maxSurveySubjectLength).regex(/^[^\r\n]+$/).trim().min(1),
    body: z.string().max(maxSurveyBodyLength).trim().min(1).transform((body) => body.replace(/\r\n?/g, '\n')),
  }).strict().optional(),
  cc: z.array(z.string().trim().email().max(254).toLowerCase()).max(maxSurveyCopies).default([]),
}).strict();

export const sendSurveySchema = z.object({
  dealId: z.string().min(1),
  version: z.string().min(1),
  recipients: z.array(recipientSchema).min(1).max(4).refine(
    (rows) => new Set(rows.map((row) => row.role)).size === rows.length,
  ),
}).strict();

type Selection = z.infer<typeof recipientSchema>;
type SendRequest = z.infer<typeof sendSurveySchema>;

export function resolveSurveySelection(option: SurveyOption, input: Selection) {
  const recipient = option.deal.recipients.find((entry) => entry.role === input.role);
  if (!recipient || recipient.disabledReason || !!recipient.sentAt !== input.resend) return null;
  const includeAgent = input.includeAgent ?? recipient.includeAgent;
  const includeOtherAgent = input.includeOtherAgent ?? recipient.includeOtherAgent ?? false;
  const includeMc = input.includeMc ?? recipient.includeMc;
  if (!includeAgent && !includeOtherAgent && !includeMc) return null;
  if (includeAgent && !option.agentId || includeOtherAgent && !option.otherAgentId || includeMc && !option.mcId) return null;
  // Partner surveys have a fixed list. Only clients may have rating targets customized.
  if (input.role !== 'client' && (includeAgent !== recipient.includeAgent ||
      includeOtherAgent !== !!recipient.includeOtherAgent || includeMc !== recipient.includeMc)) return null;
  const cc = [...new Set(input.cc)].filter((address) => address !== recipient.email.toLowerCase());
  return { ...recipient, includeAgent, includeOtherAgent, includeMc, cc, emailDraft: input.emailDraft };
}

async function deliver(
  referralId: string,
  adminId: string,
  option: SurveyOption,
  recipient: SurveyRecipient & { cc: string[]; emailDraft?: SurveyEmail },
): Promise<SurveyDelivery> {
  const { deal, previous, paymentId, agentId, otherAgentId, mcId } = option;
  const { role, email, name, includeAgent, includeOtherAgent, includeMc } = recipient;
  const prior = previous[role];
  const result: SurveyDelivery = { role, sent: false, failedCopies: [] };
  const token = generateNPSToken();
  const inviteKey = invitationKey(referralId, deal.id, role);
  const sendingAt = new Date();
  const expiresAt = new Date(sendingAt.getTime() + 30 * 24 * 60 * 60_000);
  const data = {
    referralId, paymentId, otherPaymentId: deal.otherPaymentId ?? null, agentId, otherAgentId, mcId, inviteKey, token, expiresAt,
    type: 'survey', recipientRole: role === 'otherAgent' ? 'agent' : role, recipientIsOtherAgent: role === 'otherAgent',
    recipientEmail: email, recipientName: name,
    agentName: deal.agentName, otherAgentName: deal.otherAgentName, mcName: deal.mcName,
    outcome: deal.outcome, stage: deal.stage, includeAgent, includeOtherAgent, includeMc,
    agentSide: deal.agentSide, otherAgentSide: deal.otherAgentSide ?? null,
    agentNotUsed: deal.agentNotUsed, otherAgentNotUsed: deal.otherAgentNotUsed, mcNotUsed: deal.mcNotUsed,
  };
  // A unique invitation key protects first sends. A conditional lock protects resends
  // against simultaneous sends or submissions. Retain the old token until delivery succeeds.
  const reserved = prior
    ? await NPSToken.findOneAndUpdate({
        _id: prior._id, submitted: false, sentAt: prior.sentAt ?? null, sendingAt: prior.sendingAt ?? null,
      }, { $set: { sendingAt } })
    : await NPSToken.create({ ...data, sendingAt });
  if (!reserved) return { ...result, error: 'The invitation changed. Reopen surveys to check its status.' };

  const lock = { _id: reserved._id, sendingAt, submitted: false };
  const invitation = surveyInvitation(deal, recipient, recipient.emailDraft);
  const context = { referralId, agentId: role === 'otherAgent' ? otherAgentId : agentId, lenderId: mcId };
  const url = `${getReferralAppBaseUrl()}/nps/survey?token=${token}`;
  try {
    // Another admin may have skipped the transaction while this form was open.
    if (!await Referral.exists({
      _id: referralId, deletedAt: null, origin: { $ne: 'agent' },
      'surveySkips.dealId': { $nin: deal.otherPaymentId ? [deal.id, deal.otherPaymentId] : [deal.id] },
    })) return { ...result, error: 'This referral is no longer available for surveys.' };
    result.sent = await sendTransactionalEmail({
      to: [email], context, ...renderSurveyInvitation(invitation, url),
    });
  } finally {
    if (!result.sent) {
      if (prior) await NPSToken.updateOne(lock, { $unset: { sendingAt: 1 } });
      else await NPSToken.deleteOne(lock);
    }
  }
  if (!result.sent) return { ...result, error: 'Email could not be sent. Check the address and try again.' };

  const saved = await NPSToken.updateOne(lock, {
    $set: { ...data, sentAt: new Date(), sentBy: adminId, sendCount: recipient.sendCount + 1 },
    $unset: { sendingAt: 1, targetId: 1 },
  });
  if (saved.modifiedCount !== 1) return { ...result, error: 'Email sent, but the link could not be activated.' };

  const copy = renderSurveyInvitation(invitation, null);
  for (const address of recipient.cc) {
    // Separate messages protect the survey link and keep copy recipients private.
    const copied = await sendTransactionalEmail({ to: [address], context, ...copy }).catch(() => false);
    if (!copied) result.failedCopies.push(address);
  }
  const targets = surveyNames(deal, recipient);
  const copiedTo = recipient.cc.filter((address) => !result.failedCopies.includes(address));
  await logReferralActivity({
    referralId, actorId: adminId, actorRole: 'admin', channel: 'email',
    content: `${surveyRoleNames[role]} survey ${recipient.sentAt ? 'resent' : 'sent'} to ${name} for feedback on ${targets}. ${deal.label}.` +
      (copiedTo.length ? ` Copies without survey links sent to ${copiedTo.join(', ')}.` : ''),
  }).catch((error) => console.error('Could not record survey activity', error));
  return result;
}

export async function sendSelectedSurveys(
  referralId: string,
  adminId: string,
  option: SurveyOption,
  input: SendRequest,
) {
  const selected = input.recipients.map((item) => resolveSurveySelection(option, item));
  if (selected.some((entry) => !entry)) return null;
  const results: SurveyDelivery[] = [];
  for (const recipient of selected) {
    if (!recipient) continue;
    try {
      results.push(await deliver(referralId, adminId, option, recipient));
    } catch {
      // Never log token-bearing database errors. Let other recipients finish independently.
      results.push({ role: recipient.role, sent: false, failedCopies: [],
        error: 'Unable to confirm delivery. Check the survey status before trying again.' });
    }
  }
  return results;
}
