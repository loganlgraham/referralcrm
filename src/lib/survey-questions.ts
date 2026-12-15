type AgentSide = 'buy' | 'sell' | 'both';

export const limitedContactLabel = 'I had little or no contact with this agent.';

export interface SurveyQuestions {
  recipientRole: 'client' | 'agent' | 'mc';
  outcome: 'closed' | 'unsuccessful';
  stage?: 'closed' | 'terminated' | 'lost';
  agentName?: string;
  otherAgentName?: string;
  mcName?: string;
  agentSide?: AgentSide;
  otherAgentSide?: AgentSide;
  agentNotUsed?: boolean;
  otherAgentNotUsed?: boolean;
  mcNotUsed?: boolean;
}

function agentRole(side?: AgentSide) {
  switch (side) {
    case 'buy':
      return 'the buyer’s agent';
    case 'sell':
      return 'the listing agent';
    case 'both':
      return 'the agent for both the purchase and the sale';
    case undefined:
      return 'the real estate agent';
  }
}

function agentChoice(side?: AgentSide) {
  switch (side) {
    case 'buy':
      return 'an agent for your purchase';
    case 'sell':
      return 'an agent for your sale';
    case 'both':
      return 'an agent for your purchase and sale';
    case undefined:
      return 'a real estate agent';
  }
}

function decisionFeedback(name: string, choice: string) {
  return `What mattered most to you when choosing ${choice}? How did your experience with ${name} shape your decision?`;
}

export function surveyPrompts(questions: SurveyQuestions) {
  const {
    recipientRole,
    outcome,
    stage,
    agentName,
    otherAgentName,
    mcName,
    agentSide,
    otherAgentSide,
    agentNotUsed,
    otherAgentNotUsed,
    mcNotUsed,
  } = questions;
  const client = recipientRole === 'client';
  const unsuccessful = outcome === 'unsuccessful';
  const audience = client
    ? 'a friend or family member'
    : 'a client or colleague';
  const recommend = (name: string, role: string) =>
    `How likely are you to recommend ${name}, ${role}, to ${audience}?`;
  const workAgain = (name: string) =>
    `Would you like to work with ${name} again on future referrals?`;

  const intro =
    stage === 'terminated' && client
      ? 'We’re sorry this contract didn’t work out. We know how much goes into getting this far, and we appreciate anything you feel comfortable sharing.'
      : unsuccessful
        ? 'Thank you for taking the time to tell us about your experience. Your feedback helps us support people better from the start.'
        : null;
  const agent =
    agentName && !agentNotUsed
      ? recommend(agentName, agentRole(agentSide))
      : null;
  const otherAgent =
    otherAgentName && !otherAgentNotUsed
      ? recommend(otherAgentName, agentRole(otherAgentSide))
      : null;
  const mc =
    mcName && !mcNotUsed ? recommend(mcName, 'the mortgage consultant') : null;

  return {
    intro,
    agent,
    otherAgent,
    mc,
    agentFeedback:
      client && agentName && agentNotUsed
        ? decisionFeedback(agentName, agentChoice(agentSide))
        : null,
    otherAgentFeedback:
      client && otherAgentName && otherAgentNotUsed
        ? decisionFeedback(otherAgentName, agentChoice(otherAgentSide))
        : null,
    mcFeedback:
      client && mcName && mcNotUsed
        ? decisionFeedback(mcName, 'a lender')
        : null,
    partnership:
      recipientRole === 'agent' && mc
        ? `Would you feel comfortable introducing one of your own buyers to ${mcName} for financing?`
        : recipientRole === 'mc' && agent && agentName
          ? workAgain(agentName)
          : null,
    otherPartnership:
      recipientRole === 'mc' && otherAgent && otherAgentName
        ? workAgain(otherAgentName)
        : null,
    feedback: unsuccessful
      ? 'What worked well, what got in the way, and what could we have done differently?'
      : client
        ? 'Thinking about your experience from start to finish, what went well and what could we have made easier for you?'
        : 'Thinking about your entire experience, what went well and what could we do better?',
    hint: client
      ? 'Feel free to share anything about the people you worked with, communication, paperwork, timing, or any other part of your experience.'
      : 'We’d love to hear about the people you worked with, communication, the referral process, or anything else that could help us improve.',
  };
}
