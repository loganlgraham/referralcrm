import {
  renderDuplicateMcEmail,
  renderReassignmentAdminEmail,
} from '@/lib/email-templates/inbound-duplicate';

const input = {
  borrowerName: 'Sam Taylor',
  mcName: 'Jo Lewis',
  reassignmentLink: 'https://referrio.app/api/request-agent-change?token=example',
};

it('gives the MC agent details, LOS instructions and a way to request a change', () => {
  const { subject, html, text } = renderDuplicateMcEmail({
    ...input,
    agent: {
      name: 'Alex Lee',
      phone: '+1 (303) 555-0101',
      email: 'alex@example.com',
      brokerage: 'Lee & Co.',
    },
  });
  expect(subject).toContain('Sam Taylor is already paired');
  for (const message of [html, text]) {
    for (const expected of [
      'Hi Jo,',
      'Alex Lee',
      '303-555-0101',
      'alex@example.com',
      'new loan file in the LOS',
      'Request a different agent',
      input.reassignmentLink,
    ])
      expect(message).toContain(expected);
  }
  expect(text).toContain('Lee & Co.');
  expect(html).toContain('Lee &amp; Co.');
  expect(html).toContain('https://referrio.app/brand/email-wordmark.png');
});

it('avoids claiming an unassigned borrower is paired or asking the MC to enter missing details', () => {
  const { subject, html, text } = renderDuplicateMcEmail({ ...input, agent: null });
  expect(subject).toContain('already has a referral');
  for (const message of [html, text]) {
    expect(message).toContain('No agent is listed yet');
    expect(message).not.toMatch(/paired|LOS/);
    expect(message).toContain(input.reassignmentLink);
  }
});

it('sends admins back to the existing referral and escapes account and borrower data in HTML', () => {
  const referralLink = 'https://referrio.app/referrals/example';
  const { subject, html, text } = renderReassignmentAdminEmail({
    borrowerName: 'Sam\nTaylor',
    mcName: 'Jo <Lewis>',
    agentName: 'Alex Lee',
    referralLink,
  });
  expect(subject).toBe('Agent reassignment requested for Sam Taylor');
  for (const message of [html, text]) {
    expect(message).toContain('Sam Taylor would like a different agent');
    expect(message).toContain('Alex Lee');
    expect(message).toContain('existing referral');
    expect(message).toContain(referralLink);
  }
  expect(html).toContain('Jo &lt;Lewis&gt;');
  expect(html).toContain('https://referrio.app/brand/email-icon.png');
});
