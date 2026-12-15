import { escapeHtml } from '@/lib/email-templates/escape';
import { renderEmailHtml, renderEmailText } from '@/lib/email-templates/layout';
import {
  emailButton,
  emailCard,
  emailMetaRows,
  emailParagraph,
} from '@/lib/email-templates/primitives';
import { getReferralAppBaseUrl } from '@/lib/referral-links';
import { formatPhoneNumber } from '@/utils/formatters';
import { normalizePhoneNumber } from '@/utils/phone-utils';

export function renderDuplicateMcEmail({
  borrowerName,
  mcName,
  agent,
  reassignmentLink,
}: {
  borrowerName: string;
  mcName: string;
  agent: { name: string; phone?: string; email?: string; brokerage?: string } | null;
  reassignmentLink: string;
}) {
  const greeting = `Hi ${mcName.trim().split(/\s+/)[0] || 'there'},`;
  const borrower = borrowerName.trim().replace(/\s+/g, ' ') || 'This borrower';
  const heading = agent ? 'Agent details for the new loan file' : 'We have this referral on file';
  const summary = agent
    ? `${borrower} is already paired with ${agent.name}. Please enter the agent’s information below into the new loan file in the LOS.`
    : `${borrower} already has a referral in Referrio. No agent is listed yet. Our referral team will review it.`;
  const rows = agent
    ? [
        { label: 'Name', value: agent.name },
        {
          label: 'Phone',
          value: formatPhoneNumber(normalizePhoneNumber(agent.phone)) || 'Not on file',
        },
        { label: 'Email', value: agent.email?.trim() || 'Not on file' },
        { label: 'Brokerage', value: agent.brokerage?.trim() || 'Not on file' },
      ]
    : [];
  const prompt = agent
    ? 'If the borrower would like a different agent, confirm the request below so our referral team can follow up.'
    : 'If the borrower needs help finding an agent, let our referral team know.';
  const action = agent ? 'Request a different agent' : 'Request an agent';
  const html = renderEmailHtml({
    assetOrigin: getReferralAppBaseUrl(),
    preheader: summary,
    heading,
    bodyHtml: [
      emailParagraph(escapeHtml(greeting)),
      emailParagraph(escapeHtml(summary)),
      agent
        ? emailCard(
            'Assigned agent',
            `<div style="overflow-wrap:anywhere;">${emailMetaRows(rows)}</div>`,
          )
        : '',
      emailParagraph(prompt),
      emailButton(reassignmentLink, action),
    ].join(''),
  });
  const text = renderEmailText(
    [
      greeting,
      summary,
      rows.map(({ label, value }) => `${label} — ${value}`).join('\n'),
      prompt,
      `${action}\n${reassignmentLink}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  );
  return {
    subject: agent
      ? `${borrower} is already paired with an agent`
      : `${borrower} already has a referral`,
    html,
    text,
  };
}

export function renderReassignmentAdminEmail({
  borrowerName,
  mcName,
  agentName,
  referralLink,
}: {
  borrowerName: string;
  mcName: string;
  agentName: string;
  referralLink: string;
}) {
  const borrower = borrowerName.trim().replace(/\s+/g, ' ') || 'the borrower';
  const heading = agentName ? 'Agent reassignment requested' : 'Agent requested';
  const summary = `${mcName || 'The mortgage consultant'} let us know that ${borrower} would like ${agentName ? 'a different agent' : 'an agent'}.`;
  const instruction =
    'Please follow up with the borrower and update the existing referral. This request did not create a new transfer or change the assignment.';
  const action = 'Review the referral';
  const html = renderEmailHtml({
    assetOrigin: getReferralAppBaseUrl(),
    preheader: summary,
    heading,
    bodyHtml: [
      emailParagraph(escapeHtml(summary)),
      agentName
        ? emailParagraph(`The current agent is <strong>${escapeHtml(agentName)}</strong>.`)
        : '',
      emailParagraph(instruction),
      emailButton(referralLink, action),
    ].join(''),
  });
  const text = renderEmailText(
    [
      summary,
      agentName ? `The current agent is ${agentName}.` : '',
      instruction,
      `${action}\n${referralLink}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  );
  return { subject: `${heading} for ${borrower}`, html, text };
}
