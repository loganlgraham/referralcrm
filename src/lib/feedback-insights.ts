import { calculateNPS, overallNps } from '@/lib/nps-scores';

export type Participant = {
  id: string;
  name: string;
  side?: 'buy' | 'sell' | 'both';
  notUsed?: boolean;
  skipped?: boolean;
  limitedContact?: boolean;
};
export type SurveyRole = 'agent' | 'mc' | 'client';
export type SurveyOutcome = 'closed' | 'unsuccessful';
export type Willingness = 'yes' | 'maybe' | 'no';
export type FeedbackResponse = {
  id: string;
  referralId: string;
  dealId: string;
  submittedAt: string;
  role: SurveyRole;
  respondent: string;
  agent: Participant | null;
  otherAgent?: Participant | null;
  recipientIsOtherAgent?: boolean;
  mc: Participant | null;
  agentScore: number | null;
  otherAgentScore?: number | null;
  mcScore: number | null;
  companyScore: number | null;
  willingness: Willingness | null;
  otherWillingness?: Willingness | null;
  feedback: string;
  agentFeedback?: string;
  otherAgentFeedback?: string;
  mcFeedback?: string;
};

export const participantSlots = ['agent', 'otherAgent', 'mc'] as const;

/** Keep every answer on the original response, even when one client discusses several people. */
export function writtenFeedback(row: FeedbackResponse) {
  return [row.feedback, row.agentFeedback, row.otherAgentFeedback, row.mcFeedback].filter(Boolean).join('\n');
}

const patterns = [
  [
    'First contact',
    /\b(intro(?:duction)?s?|first (contact|call)|hand ?off|handover|reach(?:ed)? out)\b/i,
    'Include the next contact’s name and expected call time in the introduction.',
  ],
  [
    'Communication',
    /\b(communicat\w*|updat\w*|heard|status|informed|in the loop|calls?|texts?|emails?)\b/i,
    'Agree on an update schedule and a point of contact at the first call.',
  ],
  [
    'Responsiveness',
    /\b(respon\w*|repl\w*|available|availability|weekends?|quick\w*|slow\w*|waiting|waited|returned)\b/i,
    'Review unanswered calls and agree on a backup contact for time-sensitive questions.',
  ],
  [
    'Paperwork',
    /\b(paperwork|document\w*|forms?|uploads?|signatures?|resubmit\w*|files?)\b/i,
    'Give clients a single document checklist and confirm receipt of each item.',
  ],
  [
    'Pre-approval',
    /\b(pre[ -]?approv\w*|pre[ -]?qualif\w*)\b/i,
    'Clarify what is needed for the letter and when the client can expect it.',
  ],
  [
    'Closing & timing',
    /\b(clos(?:ed|ing|ings)|timeline|timing|deadlines?|extensions?)\b/i,
    'Review milestone dates with the team and flag delays before the next deadline.',
  ],
  [
    'Teamwork',
    /\b(coordinat\w*|team\w*|together|collaborat\w*|partners?\w*)\b/i,
    'Name one owner for each handoff and confirm the next step with both partners.',
  ],
  [
    'Expectations',
    /\b(explain\w*|expect\w*|clear|clarity|confus\w*|transparent|transparency|surpris\w*)\b/i,
    'Walk through the next step and ask the client what is still unclear.',
  ],
  [
    'Technology',
    /\b(portal|app|log[ -]?in|system|website|platform|technology|software)\b/i,
    'Repeat the reported steps in the client portal and identify where users get stuck.',
  ],
  [
    'Service',
    /\b(service|friendly|professional\w*|knowledge\w*|helpful|kind|rude|patient|support\w*)\b/i,
    'Review the interaction with the team and agree on one change to the client experience.',
  ],
] as const;
const praise =
  /\b(excellen\w*|great|fantastic|helpful|easy|fast|friendly|professional|smooth\w*|knowledgeable|clear|prompt\w*|responsi(?:ve|veness)|timely|quick\w*|amazing|happy|love\w*|good|kept (me|us) (updated|informed)|on time|no (issues|delays|problems))\b/i;
const issue =
  /\b(never|didn['’]?t|couldn['’]?t|wasn['’]?t|wouldn['’]?t|poor|missing|late|confus\w*|delay\w*|unclear|waited|waiting|rude|slow\w*|difficult|frustrat\w*|repeated\w*|again|twice|unresponsive|lack\w*|wish|improve\w*|inconsistent|had to|lost|no (?:response|contact|updates?|communication|one)|not (?:clear|great|helpful|responsive|good|easy|happy))\b/i;
type Tone = 'praise' | 'concern' | 'review';

// Local labels are suggestions. Never turn a comment's tone into a score or assign blame.
export function feedbackMentions(text: string) {
  const mentions = new Map<string, Set<Tone>>();
  for (const part of text.split(/[.!?;\n]|\b(?:but|however|although|yet)\b/i)) {
    if (!part.trim()) continue;
    const matches = patterns.filter(([, pattern]) => pattern.test(part));
    const negative = issue.test(part.replace(/\b(?:no delays|work (?:with .+ |together )?again)\b/gi, ''));
    const positive = praise.test(part);
    const tone = negative === positive ? 'review' : negative ? 'concern' : 'praise';
    const labels = matches.length ? matches.map(([label]) => label) : ['Other'];
    for (const label of labels) {
      const tones = mentions.get(label) ?? new Set<Tone>();
      tones.add(tone);
      mentions.set(label, tones);
    }
  }
  return mentions;
}

export function responseMentions(row: FeedbackResponse) {
  const mentions = feedbackMentions(writtenFeedback(row));
  // Choice prompts supply context even when a client never names the service in their answer.
  if (row.agentFeedback || row.otherAgentFeedback) mentions.set('Choosing an agent', new Set(['review']));
  if (row.mcFeedback) mentions.set('Choosing a lender', new Set(['review']));
  return mentions;
}

function collectThemes(responses: FeedbackResponse[]) {
  const written = new Set<string>();
  const themes = new Map<string, Record<Tone, Set<string>>>();
  for (const response of responses) {
    if (!writtenFeedback(response).trim()) continue;
    written.add(response.dealId);
    for (const [label, tones] of responseMentions(response)) {
      const counts = themes.get(label) ?? {
        praise: new Set<string>(),
        concern: new Set<string>(),
        review: new Set<string>(),
      };
      for (const tone of tones) counts[tone].add(response.dealId);
      themes.set(label, counts);
    }
  }
  return { themes, written: written.size };
}

export function programInsights(current: FeedbackResponse[], previous: FeedbackResponse[]) {
  const now = collectThemes(current);
  const then = collectThemes(previous);
  const names = new Set([...now.themes.keys(), ...then.themes.keys()]);
  const themes = [...names]
    .map((name) => {
      const metrics = now.themes.get(name);
      const concern = metrics?.concern.size ?? 0;
      const previousConcern = then.themes.get(name)?.concern.size ?? 0;
      const change =
        now.written && then.written
          ? Math.round((concern / now.written - previousConcern / then.written) * 1000) / 10
          : null;
      return {
        name,
        concern,
        previousConcern,
        change,
        praise: metrics?.praise.size ?? 0,
        review: metrics?.review.size ?? 0,
        action:
          patterns.find(([label]) => label === name)?.[2] ??
          'Read the original comments and identify the step that needs attention.',
      };
    })
    .sort((a, b) => b.concern - a.concern || b.praise - a.praise || b.review - a.review);
  return { themes, written: now.written, previousWritten: then.written };
}

type Individual = Participant & {
  role: 'agent' | 'mc';
  clients: number[];
  partners: number[];
  sources: string[];
  feedbackSources: string[];
  limitedContactSources: string[];
};

export function individualInsights(responses: FeedbackResponse[]) {
  const people = new Map<string, Individual>();
  for (const response of responses) {
    for (const slot of participantSlots) {
      const person = response[slot];
      if (!person) continue;
      const role = slot === 'mc' ? 'mc' : 'agent';
      const rating = person.notUsed ? null : response[`${slot}Score`];
      const comment = response[`${slot}Feedback`] || (rating != null && response.feedback);
      if (rating == null && !comment && !person.limitedContact) continue;
      const key = role + person.id;
      const item: Individual = people.get(key) ?? {
        id: person.id,
        name: person.name,
        role,
        clients: [],
        partners: [],
        sources: [],
        feedbackSources: [],
        limitedContactSources: [],
      };
      if (rating != null) {
        (response.role === 'client' ? item.clients : item.partners).push(rating);
        item.sources.push(response.id);
      }
      if (comment) item.feedbackSources.push(response.id);
      if (person.limitedContact) item.limitedContactSources.push(response.id);
      people.set(key, item);
    }
  }
  return [...people.values()]
    .map(({ clients, partners, ...person }) => {
      const client = calculateNPS(clients);
      const partner = calculateNPS(partners);
      return {
        ...person,
        client,
        partner,
        overall: overallNps(client, partner),
        clientCount: clients.length,
        partnerCount: partners.length,
      };
    })
    .sort((a, b) => b.sources.length - a.sources.length || a.name.localeCompare(b.name));
}

export type Introductions = { agentId: string; mcId: string | null; count: number };
const average = (scores: number[]) =>
  scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;

function relationshipStatus(
  agent: number | null,
  mc: number | null,
  agentIntent: Willingness | null,
  mcIntent: Willingness | null,
  allIntros: number,
  pairedIntros: number,
) {
  if (agentIntent === 'no' || mcIntent === 'no' || (agent !== null && agent < 7) || (mc !== null && mc < 7))
    return 'Review feedback';
  if (agent === null || mc === null) return 'Awaiting both ratings';
  if (agent >= 9 && mc >= 9 && agentIntent === 'yes' && mcIntent === 'yes') {
    if (allIntros === 0) return 'Reach out';
    if (pairedIntros >= 2) return 'Established';
  }
  if ((agent >= 9 && mc < 9) || (mc >= 9 && agent < 9)) return 'Mixed ratings';
  return 'Developing';
}

export function relationshipInsights(responses: FeedbackResponse[], introductions: Introductions[]) {
  const groups = new Map<string, FeedbackResponse[]>();
  const totals = new Map<string, number>();
  const byPair = new Map<string, number>();
  for (const item of introductions) {
    totals.set(item.agentId, (totals.get(item.agentId) ?? 0) + item.count);
    byPair.set(item.agentId + ':' + item.mcId, item.count);
  }
  for (const response of responses) {
    if (!response.mc || response.mc.notUsed) continue;
    // Only expand the pair calculation. An agent rates the MC on their own behalf,
    // while an MC or client can answer separately about each agent.
    for (const slot of ['agent', 'otherAgent'] as const) {
      const agent = response[slot];
      if (!agent || agent.notUsed) continue;
      const second = slot === 'otherAgent';
      if (second && agent.id === response.agent?.id) continue;
      const agentScore = response[`${slot}Score`] ?? null;
      if (
        response.role === 'agent' &&
        (second !== !!response.recipientIsOtherAgent || response.mcScore == null)
      )
        continue;
      if (response.role === 'mc' && agentScore === null) continue;
      if (response.role === 'client' && agentScore === null && response.mcScore === null) continue;
      const key = agent.id + ':' + response.mc.id;
      const group = groups.get(key) ?? [];
      group.push({
        ...response,
        agent,
        agentScore,
        willingness:
          second && response.role === 'mc' ? (response.otherWillingness ?? null) : response.willingness,
      });
      groups.set(key, group);
    }
  }
  return [...groups]
    .map(([key, rows]) => {
      rows.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      const agent = rows[0].agent!;
      const mc = rows[0].mc!;
      const agentRows = rows.filter((r) => r.role === 'agent' && r.mcScore !== null);
      const mcRows = rows.filter((r) => r.role === 'mc' && r.agentScore !== null);
      const clientRows = rows.filter((r) => r.role === 'client');
      const fromAgent = average(agentRows.map((r) => r.mcScore!));
      const fromMc = average(mcRows.map((r) => r.agentScore!));
      const agentIntent = agentRows.find((r) => r.willingness)?.willingness ?? null;
      const mcIntent = mcRows.find((r) => r.willingness)?.willingness ?? null;
      const total = totals.get(agent.id) ?? 0;
      const paired = byPair.get(key) ?? 0;
      return {
        agent,
        mc,
        fromAgent,
        fromMc,
        agentIntent,
        mcIntent,
        total,
        paired,
        status: relationshipStatus(fromAgent, fromMc, agentIntent, mcIntent, total, paired),
        deals: new Set(rows.map((r) => r.dealId)).size,
        agentCount: agentRows.length,
        mcCount: mcRows.length,
        clientNpsForAgent: calculateNPS(
          clientRows.flatMap((r) => (r.agentScore === null ? [] : [r.agentScore])),
        ),
        clientNpsForMc: calculateNPS(clientRows.flatMap((r) => (r.mcScore === null ? [] : [r.mcScore]))),
        sources: rows.map((r) => r.id),
      };
    })
    .sort((a, b) => Number(b.status === 'Reach out') - Number(a.status === 'Reach out') || b.deals - a.deals);
}
