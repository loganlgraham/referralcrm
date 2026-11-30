import { selectReferralCohortPayments } from '@/lib/server/dashboard/cohort-payments';
import { getReferralDesignation } from '@/lib/server/referral-designation';
import { computeCohortCloseRate } from '@/lib/server/dashboard-math';

describe('close-rate payments selected by referral channel', () => {
  const ahaOosReferral = {
    _id: 'aha-oos-referral',
    origin: 'admin',
    assignedAgent: 'aha-agent',
    inboundEmail: { channel: 'AHA_OOS' as const, messageId: 'import-message' }
  };
  const ahaReferral = { _id: 'aha-referral', origin: 'admin', assignedAgent: 'aha-agent' };
  const referrals = [ahaOosReferral, ahaReferral];
  const agentDesignations = new Map([['aha-agent', 'AHA' as const]]);
  const closing = { id: 'closed-deal', agentId: 'aha-agent', referral: ahaOosReferral, status: 'closed' };

  it('credits AHA OOS intake closed by an AHA-designated agent to the AHA OOS cohort and all-channel total', () => {
    const oosCohort = referrals.filter((referral) => getReferralDesignation(referral, agentDesignations) === 'AHA_OOS');
    const ahaCohort = referrals.filter((referral) => getReferralDesignation(referral, agentDesignations) === 'AHA');
    expect(oosCohort).toEqual([ahaOosReferral]);
    expect(ahaCohort).toEqual([ahaReferral]);
    expect(selectReferralCohortPayments([closing], oosCohort)).toEqual([closing]);
    expect(selectReferralCohortPayments([closing], ahaCohort)).toEqual([]);
    expect(selectReferralCohortPayments([closing], referrals)).toEqual([closing]);
    expect(computeCohortCloseRate(selectReferralCohortPayments([closing], oosCohort).length, oosCohort.length)).toBe(100);
    expect(computeCohortCloseRate(selectReferralCohortPayments([closing], referrals).length, referrals.length)).toBe(50);
  });

  it('does not invent a cohort for missing/deleted referrals or drop separate deals from the same referral', () => {
    const payments = [closing, { ...closing, id: 'second-deal' }, { id: 'orphan', referral: { _id: 'deleted-referral' } }, { id: 'missing', referral: null }];
    expect(selectReferralCohortPayments(payments, referrals).map((payment) => payment.id)).toEqual(['closed-deal', 'second-deal']);
    expect(selectReferralCohortPayments(payments, [])).toEqual([]);
    expect(payments).toHaveLength(4);
  });
});
