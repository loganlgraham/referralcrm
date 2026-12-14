import type { SurveyQuestions } from '@/lib/survey-questions';

export type SurveyRecipientRole = 'agent' | 'otherAgent' | 'mc' | 'client';
export interface SurveyRecipient {
  role: SurveyRecipientRole;
  name: string;
  email: string;
  disabledReason: string | null;
  includeAgent: boolean;
  includeOtherAgent?: boolean;
  includeMc: boolean;
  sentAt: string | null;
  submittedAt: string | null;
  expired: boolean;
  sendCount: number;
  sending: boolean;
  lastSentTo: string | null;
}

export interface SurveyDeal {
  id: string;
  version: string;
  label: string;
  outcome: 'closed' | 'unsuccessful';
  stage: 'closed' | 'terminated' | 'lost';
  agentName: string | null;
  otherAgentName?: string | null;
  agentSide?: 'buy' | 'sell' | 'both';
  otherAgentSide?: 'buy' | 'sell';
  agentNotUsed?: boolean;
  otherAgentNotUsed?: boolean;
  mcNotUsed?: boolean;
  otherPaymentId?: string;
  pendingOtherSide?: boolean;
  mcName: string | null;
  clientName: string;
  skippedAt: string | null;
  recipients: SurveyRecipient[];
}

export interface SurveyDelivery {
  role: SurveyRecipientRole;
  sent: boolean;
  failedCopies: string[];
  error?: string;
}

export const surveyRoleNames = { agent: 'Agent', otherAgent: 'Listing agent', mc: 'MC', client: 'Client' };

export function questionsForRecipient(deal: SurveyDeal, recipient: SurveyRecipient): SurveyQuestions {
  return {
    recipientRole: recipient.role === 'otherAgent' ? 'agent' : recipient.role,
    stage: deal.stage,
    outcome: deal.outcome,
    agentName: recipient.includeAgent && deal.agentName || undefined,
    otherAgentName: recipient.includeOtherAgent && deal.otherAgentName || undefined,
    mcName: recipient.includeMc && deal.mcName || undefined,
    agentSide: recipient.includeAgent ? deal.agentSide : undefined,
    otherAgentSide: recipient.includeOtherAgent ? deal.otherAgentSide : undefined,
    agentNotUsed: recipient.includeAgent && deal.agentNotUsed,
    otherAgentNotUsed: recipient.includeOtherAgent && deal.otherAgentNotUsed,
    mcNotUsed: recipient.includeMc && deal.mcNotUsed,
  };
}

export function surveyNames(deal: SurveyDeal, recipient: SurveyRecipient) {
  const { agentName, otherAgentName, mcName } = questionsForRecipient(deal, recipient);
  return new Intl.ListFormat('en-US').format(
    [agentName, otherAgentName, mcName].filter((name): name is string => !!name),
  );
}
export const maxSurveySubjectLength = 180;
export const maxSurveyBodyLength = 3000;
export const maxSurveyCopies = 5;

export interface SurveyEmail {
  subject: string;
  body: string;
}

// The preview and both email formats use the same invitation text.
export function surveyInvitation(
  deal: SurveyDeal,
  recipient: SurveyRecipient,
  edits?: SurveyEmail,
) {
  const { role } = recipient;
  if (edits) return { role, ...edits };
  const names = surveyNames(deal, recipient);
  const { agentNotUsed, otherAgentNotUsed, mcNotUsed } = questionsForRecipient(deal, recipient);
  const client = role === 'client';
  const greeting = `Hi ${recipient.name.split(/\s+/)[0]},`;
  const name = deal.clientName.replace(/\s+/g, ' ');
  function message(subject: string, intro: string, question: string) {
    return { role, subject, body: [greeting, intro, question].join('\n\n') };
  }
  switch (deal.stage) {
    case 'closed':
      if (client && (agentNotUsed || otherAgentNotUsed || mcNotUsed)) {
        return message('Congratulations on your closing!',
          'We hope you’re enjoying this new chapter. We’d love to hear about your experience from the first introduction onward.',
          'What mattered most as you made your decisions, and how could we have better supported you along the way?');
      }
      return client
        ? message('Congratulations on your closing!',
            `Thank you for letting us be part of your closing. How was your experience with ${names}?`,
            'From the first conversation to closing day, what went well and what could we have made easier?')
        : message(`Congratulations on closing with ${name}!`,
            `Thank you for helping ${name} get to closing. What was it like working with ${names}?`,
            'We’d love to hear what worked well between you and what we could improve about the referral process.');
    case 'terminated':
      return client
        ? message('How could we have supported you better?',
            `We’re sorry the contract didn’t work out. We know how much you put into getting this far. If you’re comfortable sharing, how was your experience with ${names} while you were under contract?`,
            'What was helpful, and was there a point when you needed more support from us?')
        : message(`What can we learn from ${name}’s contract?`,
            `Although the contract didn’t close, we’d value your perspective on working with ${names}.`,
            'What went well, what got in the way, and is there anything we could do differently next time?');
    case 'lost':
      return client
        ? message('How was your experience with our team?',
            `Thank you for connecting with us. We’d appreciate any feedback about your experience with ${names}.`,
            'What was helpful, and what could we have done to make the next step easier for you?')
        : message(`How did the introduction to ${name} go?`,
            `We’d appreciate your perspective on the introduction and any work you did with ${names}.`,
            'What helped you connect, and what could we improve about the handoff or follow-up?');
  }
}
