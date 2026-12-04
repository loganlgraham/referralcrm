import {
  buildFubIntakeFields,
  buildFubIntakeSummary,
  mergeEmptyFubFields,
  resolveVerifiedAgentMapping,
  resolveOosFubMapping,
} from '@/lib/fub/fub-send-policy';

describe('mock FUB send policy', () => {
  it('resolves only Kristen for OOS and rejects missing, invalid, or ambiguous matches', () => {
    expect(resolveOosFubMapping([{ id: 10, name: 'Other Agent' }, { id: 72, name: ' KRISTEN  TRUONG ' }])).toEqual({ state: 'ready', fubUserId: 72 });
    expect(resolveOosFubMapping([{ id: 10, name: 'Other Agent' }])).toEqual({ state: 'missing' });
    expect(resolveOosFubMapping([{ id: 0, name: 'Kristen Truong' }])).toEqual({ state: 'missing' });
    expect(resolveOosFubMapping([{ id: 71, name: 'Kristen Truong' }, { id: 72, name: 'Kristen Truong' }])).toEqual({ state: 'ambiguous' });
  });
  it('requires one audited mapping that is not claimed by another agent', () => {
    const ready = resolveVerifiedAgentMapping(
      [
        { agentId: 'agent-1', fubUserId: 71, auditedFubUserId: 71 },
        { agentId: 'agent-2', fubUserId: 72, auditedFubUserId: 72 },
      ],
      'agent-1',
    );
    expect(ready).toEqual({ state: 'ready', fubUserId: 71 });

    expect(resolveVerifiedAgentMapping([], 'agent-1')).toEqual({ state: 'missing' });
    expect(
      resolveVerifiedAgentMapping(
        [{ agentId: 'agent-1', fubUserId: 71, auditedFubUserId: null }],
        'agent-1',
      ),
    ).toEqual({ state: 'missing' });
    expect(
      resolveVerifiedAgentMapping(
        [
          { agentId: 'agent-1', fubUserId: 71, auditedFubUserId: 71 },
          { agentId: 'agent-2', fubUserId: 71, auditedFubUserId: 71 },
        ],
        'agent-1',
      ),
    ).toEqual({ state: 'ambiguous' });
    expect(
      resolveVerifiedAgentMapping(
        [{ agentId: 'agent-1', fubUserId: 71, auditedFubUserId: 70 }],
        'agent-1',
      ),
    ).toEqual({ state: 'missing' });
  });

  it('maps the allowlisted intake fields and fills only empty FUB fields', () => {
    const incoming = buildFubIntakeFields({
      source: 'KarimL',
      loanFileNumber: '12345678901',
      lookingInZip: '80014',
      lookingInZips: ['80014', '80231'],
      borrowerCurrentAddress: '1 Existing Way',
      loanType: 'Conventional',
      stageOnTransfer: 'Pre-approved',
    });

    expect(
      mergeEmptyFubFields(
        {
          referrioSource: 'Keep this source',
          referrioLoanFileNumber: '',
        },
        incoming,
      ),
    ).toMatchObject({
      referrioSource: 'Keep this source',
      referrioLoanFileNumber: '12345678901',
      referrioLookingInZip: '80014',
      referrioLookingInZips: '80014, 80231',
    });
  });

  it('builds a readable intake summary without duplicate agent or ZIP rows', () => {
    const fields = {
      firstName: 'Taylor', lastName: 'Client', borrowerEmail: 'taylor@example.test',
      borrowerPhone: '+1 (303) 555-0100', endorser: 'Homebot', clientType: 'Seller',
      timeline: 'not_specified', agent: 'Old Agent', estimatedPurchasePrice: '525000', preApprovalAmount: '0',
      referrioSource: 'Homebot', referrioLoanFileNumber: 'n/a', referrioLookingInZip: '01234',
      referrioLookingInZips: '01234, 27401, 01234', referrioBorrowerCurrentAddress: '123 Example Drive',
      referrioLoanType: 'n/a', referrioStageOnTransfer: 'Pre-approval TBD',
    };
    const note = buildFubIntakeSummary({
      referralId: 'ref-1',
      customerName: 'Taylor Client',
      selectedAgentName: 'Avery Agent',
      selectionSource: 'manual',
      fields,
    });

    expect(note.key).toBe('referrio-aha-intake:ref-1');
    expect(note.label).toBe('Referrio AHA intake summary');
    expect(note.referralUrl).toBe('https://referrio.app/referrals/ref-1');
    expect(note.body).toBe([
      'Customer: Taylor Client',
      'Assigned Agent: Avery Agent',
      'First Name: Taylor',
      'Last Name: Client',
      'Borrower Email: taylor@example.test',
      'Borrower Phone: 303-555-0100',
      'Client Type: Seller',
      'Timeline: Not specified',
      'Source: Homebot',
      'Endorser: Homebot',
      'Estimated Purchase Price: $525,000',
      'Pre-Approval Amount: $0',
      'Loan File Number: N/A',
      'Looking in Zip: 01234, 27401',
      'Borrower Current Address: 123 Example Drive',
      'Loan Type: N/A',
      'Stage on Transfer: Pre-approval TBD',
    ].join('\n'));
    expect(fields.referrioLookingInZips).toBe('01234, 27401, 01234');
    expect(fields.agent).toBe('Old Agent');
  });
});
