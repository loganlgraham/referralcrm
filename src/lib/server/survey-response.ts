import type { Types } from 'mongoose';
import { z } from 'zod';
import type { SurveyQuestions } from '@/lib/survey-questions';

export interface Invitation extends SurveyQuestions {
  _id: Types.ObjectId;
  type: 'agent' | 'lender' | 'survey';
  referralId: Types.ObjectId;
  recipientName: string;
  targetId?: Types.ObjectId;
  agentId?: Types.ObjectId;
  otherAgentId?: Types.ObjectId;
  mcId?: Types.ObjectId;
  includeMc?: boolean;
  includeAgent?: boolean;
  includeOtherAgent?: boolean;
  recipientIsOtherAgent?: boolean;
  submitted: boolean;
  expiresAt: Date;
  sentAt?: Date;
  sendingAt?: Date;
}

export function publicQuestions(invite: Invitation): SurveyQuestions | null {
  const { recipientRole, includeAgent, includeOtherAgent, includeMc } = invite;
  const agentResponding = recipientRole === 'agent';
  const selfRating =
    agentResponding &&
    (invite.recipientIsOtherAgent ? includeOtherAgent : includeAgent);
  const feedbackOnlySide =
    (includeAgent && invite.agentNotUsed) ||
    (includeOtherAgent && invite.otherAgentNotUsed) ||
    (includeMc && invite.mcNotUsed);
  if (
    !invite.sentAt ||
    invite.sendingAt ||
    !invite.outcome ||
    (!includeAgent && !includeOtherAgent && !includeMc) ||
    (includeAgent && !(invite.agentId && invite.agentName)) ||
    (includeOtherAgent && !(invite.otherAgentId && invite.otherAgentName)) ||
    (includeMc && !(invite.mcId && invite.mcName)) ||
    (invite.otherAgentId &&
      String(invite.otherAgentId) === String(invite.agentId)) ||
    (invite.recipientIsOtherAgent &&
      (!agentResponding || !invite.otherAgentId)) ||
    (recipientRole === 'mc' && includeMc) ||
    selfRating ||
    (feedbackOnlySide && recipientRole !== 'client') ||
    !['client', 'mc', 'agent'].includes(recipientRole)
  )
    return null;
  return {
    outcome: invite.outcome,
    stage: invite.stage ?? undefined,
    recipientRole,
    ...(includeAgent && {
      agentName: invite.agentName,
      agentSide: invite.agentSide ?? undefined,
      agentNotUsed: invite.agentNotUsed || undefined,
    }),
    ...(includeOtherAgent && {
      otherAgentName: invite.otherAgentName,
      otherAgentSide: invite.otherAgentSide ?? undefined,
      otherAgentNotUsed: invite.otherAgentNotUsed || undefined,
    }),
    ...(includeMc && {
      mcName: invite.mcName,
      mcNotUsed: invite.mcNotUsed || undefined,
    }),
  };
}

const rating = z.number().int().min(0).max(10);
const token = z.string().min(1).max(128);
export const legacyResponse = z.object({ token, score: rating }).strict();

const willingness = z.enum(['yes', 'maybe', 'no']).optional();
const sideFeedback = z.string().trim().max(2000).optional();
const limitedContact = z.boolean().optional();

export function parseSurveyResponse(
  questions: SurveyQuestions,
  input: unknown,
) {
  // Validate only what was shown. Null is an explicit skip, never a zero.
  const agent = questions.agentName && !questions.agentNotUsed;
  const otherAgent = questions.otherAgentName && !questions.otherAgentNotUsed;
  const mc = questions.mcName && !questions.mcNotUsed;
  const { recipientRole } = questions;
  const clientClosing = recipientRole === 'client' && questions.outcome === 'closed';
  const schema = z
    .object({
      token,
      agentScore: agent ? rating.nullable() : z.undefined(),
      otherAgentScore: otherAgent ? rating.nullable() : z.undefined(),
      mcScore: mc ? rating.nullable() : z.undefined(),
      agentFeedback: questions.agentNotUsed ? sideFeedback : z.undefined(),
      otherAgentFeedback: questions.otherAgentNotUsed
        ? sideFeedback
        : z.undefined(),
      mcFeedback: questions.mcNotUsed ? sideFeedback : z.undefined(),
      agentLimitedContact:
        clientClosing && questions.agentName && questions.agentNotUsed
          ? limitedContact
          : z.undefined(),
      otherAgentLimitedContact:
        clientClosing && questions.otherAgentName && questions.otherAgentNotUsed
          ? limitedContact
          : z.undefined(),
      willingness,
      otherWillingness: willingness,
      feedback: z.string().trim().max(4000).optional(),
    })
    .strict()
    .refine((response) => {
      // Ask about future work only for the specific agent/MC pairing rated.
      const ratedPartner =
        (recipientRole === 'agent' && response.mcScore != null) ||
        (recipientRole === 'mc' && response.agentScore != null);
      const ratedOtherPartner =
        recipientRole === 'mc' && response.otherAgentScore != null;
      if (
        ratedPartner !== !!response.willingness ||
        ratedOtherPartner !== !!response.otherWillingness
      )
        return false;
      if (agent || otherAgent || mc) return true;
      return !!(
        response.feedback ||
        response.agentLimitedContact ||
        response.otherAgentLimitedContact ||
        response.agentFeedback ||
        response.otherAgentFeedback ||
        response.mcFeedback
      );
    })
    .transform(({ token: _token, ...answers }) => answers);
  return schema.safeParse(input);
}
