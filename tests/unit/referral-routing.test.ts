import { fubReferralRoute, referralWorkflowRoute, routingAgent } from '@/lib/referral-routing';

const local = { ahaDesignation: 'AHA' };
const oos = { ahaDesignation: 'AHA_OOS' };
const agit = { ahaDesignation: 'AGIT' };

describe('outbound FUB routing', () => {
  it.each([local, oos, agit])('uses $ahaDesignation even for imported and agent-created referrals', (agent) => {
    for (const channel of ['AHA', 'AHA_OOS']) {
      const referral = { inboundEmail: { channel }, assignedAgent: agent };
      expect(fubReferralRoute(referral)).toBe(agent.ahaDesignation);
      expect(referralWorkflowRoute(referral)).toBe(channel);
    }
    expect(fubReferralRoute({ origin: 'agent', buySideAgent: agent })).toBe(agent.ahaDesignation);
  });

  it('uses the correct side and never guesses a destination from an intake or opposite agent', () => {
    expect(fubReferralRoute({ clientType: 'Seller', assignedAgent: local, sellSideAgent: agit })).toBe('AGIT');
    expect(fubReferralRoute({ clientType: 'Both', buySideAgent: oos, sellSideAgent: local })).toBe('AHA_OOS');
    expect(fubReferralRoute({ clientType: 'Both', assignedAgent: local, sellSideAgent: local })).toBeNull();
    expect(fubReferralRoute({ inboundEmail: { channel: 'AHA' } })).toBeNull();
    expect(fubReferralRoute({ assignedAgent: { ahaDesignation: null }, inboundEmail: { channel: 'AHA' } })).toBeNull();
  });
});

describe('referral workflow routing', () => {
  it('keeps the import mailbox when the assigned agent is from another network', () => {
    expect(referralWorkflowRoute({ inboundEmail: { channel: 'AHA_OOS' }, ahaBucket: 'AHA', buySideAgent: local })).toBe('AHA_OOS');
    expect(referralWorkflowRoute({ inboundEmail: { channel: 'AHA' }, assignedAgent: oos })).toBe('AHA');
    expect(referralWorkflowRoute({ inboundEmail: { routeHint: 'ahaoos' } })).toBe('AHA_OOS');
  });

  it('routes a manually entered file using its current assignment, including old AFC-coded files', () => {
    expect(referralWorkflowRoute({ origin: 'admin', ahaBucket: null, buySideAgent: local })).toBe('AHA');
    expect(referralWorkflowRoute({ origin: 'mc', ahaBucket: 'AHA', assignedAgent: oos })).toBe('AHA_OOS');
    expect(referralWorkflowRoute({ origin: 'admin', ahaBucket: 'AHA' })).toBeNull();
    expect(referralWorkflowRoute({ assignedAgent: { ahaDesignation: 'AGIT' } })).toBeNull();
  });

  it('respects the assigned side and keeps agent-to-lender introductions separate', () => {
    expect(routingAgent({ clientType: 'Seller', sellSideAgent: oos, assignedAgent: local })).toBe(oos);
    expect(routingAgent({ clientType: 'Both', buySideAgent: local, sellSideAgent: oos })).toBe(local);
    expect(routingAgent({ clientType: 'Both', assignedAgent: oos, sellSideAgent: oos })).toBeNull();
    expect(referralWorkflowRoute({ origin: 'agent', buySideAgent: local })).toBeNull();
  });
});
