import { selectReferralCohortPayments } from '@/lib/server/dashboard/cohort-payments';
import { getReferralDesignation } from '@/lib/server/referral-designation';
import { computeCohortCloseRate } from '@/lib/server/dashboard-math';

describe('close-rate payments selected by assigned-agent referral channel', () => {
  const ahaMailboxOosAgentReferral = {
    _id: 'aha-mailbox-oos-agent-referral',
    origin: 'admin',
    assignedAgent: 'oos-agent',
    inboundEmail: { channel: 'AHA' as const, messageId: 'import-message-aha' }
  };
  const oosMailboxAhaAgentReferral = {
    _id: 'oos-mailbox-aha-agent-referral',
    origin: 'admin',
    assignedAgent: 'aha-agent',
    inboundEmail: { channel: 'AHA_OOS' as const, messageId: 'import-message' }
  };
  const ahaReferral = { _id: 'aha-referral', origin: 'admin', assignedAgent: 'aha-agent' };
  const referrals = [ahaMailboxOosAgentReferral, oosMailboxAhaAgentReferral, ahaReferral];
  const agentDesignations = new Map([['aha-agent', 'AHA' as const], ['oos-agent', 'AHA_OOS' as const]]);
  const closing = { id: 'closed-deal', agentId: 'oos-agent', referral: ahaMailboxOosAgentReferral, status: 'closed' };

  it('uses the assigned agent for both the referral denominator and its closing numerator', () => {
    const oosCohort = referrals.filter((referral) => getReferralDesignation(referral, agentDesignations) === 'AHA_OOS');
    const ahaCohort = referrals.filter((referral) => getReferralDesignation(referral, agentDesignations) === 'AHA');
    expect(oosCohort).toEqual([ahaMailboxOosAgentReferral]);
    expect(ahaCohort).toEqual([oosMailboxAhaAgentReferral, ahaReferral]);
    expect(selectReferralCohortPayments([closing], oosCohort)).toEqual([closing]);
    expect(selectReferralCohortPayments([closing], ahaCohort)).toEqual([]);
    expect(selectReferralCohortPayments([closing], referrals)).toEqual([closing]);
    expect(computeCohortCloseRate(selectReferralCohortPayments([closing], oosCohort).length, oosCohort.length)).toBe(100);
    expect(computeCohortCloseRate(selectReferralCohortPayments([closing], referrals).length, referrals.length)).toBeCloseTo(100 / 3);
  });

  it('keeps a mixed referral and both of its deals in one cohort for a consistent close rate', () => {
    const mixedReferral = { ...ahaReferral, buySideAgent: 'aha-agent', sellSideAgent: 'oos-agent' };
    const mixedDeals = [
      { id: 'buy-deal', side: 'buy', agentId: 'aha-agent', referral: mixedReferral },
      { id: 'sell-deal', side: 'sell', agentId: 'oos-agent', referral: mixedReferral },
    ];
    const ahaCohort = [mixedReferral].filter((referral) => getReferralDesignation(referral, agentDesignations) === 'AHA');
    const oosCohort = [mixedReferral].filter((referral) => getReferralDesignation(referral, agentDesignations) === 'AHA_OOS');
    expect(selectReferralCohortPayments(mixedDeals, ahaCohort)).toEqual(mixedDeals);
    expect(selectReferralCohortPayments(mixedDeals, oosCohort)).toEqual([]);
  });

  it('does not invent a cohort for missing/deleted referrals or drop separate deals from the same referral', () => {
    const payments = [closing, { ...closing, id: 'second-deal' }, { id: 'orphan', referral: { _id: 'deleted-referral' } }, { id: 'missing', referral: null }];
    expect(selectReferralCohortPayments(payments, referrals).map((payment) => payment.id)).toEqual(['closed-deal', 'second-deal']);
    expect(selectReferralCohortPayments(payments, [])).toEqual([]);
    expect(payments).toHaveLength(4);
  });
});
