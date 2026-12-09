import { describe, expect, it } from '@jest/globals';
import { Types } from 'mongoose';
import { mailboxRoute, referralWorkflowRoute } from '@/lib/referral-routing';
import {
  getPaymentAgentDesignation,
  getPaymentAgentId,
  getReferralDesignation,
} from '@/lib/server/referral-designation';
import type { NetworkDesignation } from '@/lib/server/referral-designation';

function oid(hex: string) {
  return new Types.ObjectId(hex.padStart(24, '0'));
}

describe('getReferralDesignation', () => {
  const aAssigned = oid('1');
  const aBuy = oid('2');
  const aSell = oid('3');
  const map = new Map<string, NetworkDesignation | null>([
    [aAssigned.toString(), 'AHA'],
    [aBuy.toString(), 'AHA_OOS'],
    [aSell.toString(), 'AGIT'],
  ]);

  it('prefers assignedAgent designation', () => {
    expect(
      getReferralDesignation(
        { assignedAgent: aAssigned, buySideAgent: aBuy, sellSideAgent: aSell },
        map
      )
    ).toBe('AHA');
  });

  it.each([
    { mailbox: 'AHA' as const, agent: aBuy, expected: 'AHA_OOS' },
    { mailbox: 'AHA_OOS' as const, agent: aAssigned, expected: 'AHA' },
    { mailbox: 'AHA_OOS' as const, agent: aSell, expected: 'AGIT' },
  ])('reports $expected when the assigned agent differs from the $mailbox mailbox', ({ mailbox, agent, expected }) => {
    const referral = {
      origin: 'admin',
      inboundEmail: { channel: mailbox, messageId: 'import-message' },
      assignedAgent: agent,
    };
    expect(getReferralDesignation(referral, map)).toBe(expected);
    expect(mailboxRoute(referral)).toBe(mailbox);
    expect(referralWorkflowRoute(referral)).toBe(mailbox);
  });

  it('uses the mailbox when assigned agents are missing or undesignated', () => {
    expect(getReferralDesignation({
      origin: 'admin',
      assignedAgent: oid('deadbeef'),
      inboundEmail: { channel: 'AHA_OOS', messageId: 'import-message' },
    }, map)).toBe('AHA_OOS');
  });

  it('does not revive a stale legacy bucket on a manual referral with an origin', () => {
    expect(getReferralDesignation({ origin: 'admin', ahaBucket: 'AHA_OOS', org: 'AHA' }, map)).toBeNull();
  });

  it('falls back to buySideAgent when assignedAgent missing/undesignated', () => {
    expect(
      getReferralDesignation(
        { assignedAgent: null, buySideAgent: aBuy, sellSideAgent: aSell },
        map
      )
    ).toBe('AHA_OOS');
  });

  it('falls back to sellSideAgent if neither prior slot is designated', () => {
    expect(
      getReferralDesignation(
        { assignedAgent: null, buySideAgent: null, sellSideAgent: aSell },
        map
      )
    ).toBe('AGIT');
  });

  it('returns null when no agent has a designation', () => {
    expect(
      getReferralDesignation(
        { assignedAgent: oid('deadbeef'), buySideAgent: null, sellSideAgent: null },
        map
      )
    ).toBeNull();
  });

  it('skips agents with a null value and continues traversal', () => {
    const nullingMap = new Map<string, NetworkDesignation | null>([
      [aAssigned.toString(), null],
      [aBuy.toString(), 'AHA_OOS'],
    ]);
    expect(
      getReferralDesignation(
        { assignedAgent: aAssigned, buySideAgent: aBuy, sellSideAgent: null },
        nullingMap
      )
    ).toBe('AHA_OOS');
  });

  it('falls back to ahaBucket=AHA_OOS when no agent is designated', () => {
    expect(
      getReferralDesignation(
        {
          assignedAgent: null,
          buySideAgent: null,
          sellSideAgent: null,
          ahaBucket: 'AHA_OOS',
          org: 'AHA',
        },
        map
      )
    ).toBe('AHA_OOS');
  });

  it('falls back to ahaBucket=AHA when no agent is designated', () => {
    expect(
      getReferralDesignation(
        { assignedAgent: null, ahaBucket: 'AHA' },
        map
      )
    ).toBe('AHA');
  });

  it('falls back to org=AHA when no agent and no ahaBucket', () => {
    expect(
      getReferralDesignation(
        { assignedAgent: null, org: 'AHA' },
        map
      )
    ).toBe('AHA');
  });

  it('prefers agent designation over stale ahaBucket', () => {
    expect(
      getReferralDesignation(
        {
          assignedAgent: aAssigned,
          ahaBucket: 'AHA_OOS',
          org: 'AHA',
        },
        map
      )
    ).toBe('AHA');
  });

  it('prefers ahaBucket=AHA_OOS over org=AHA when no agent', () => {
    expect(
      getReferralDesignation(
        { ahaBucket: 'AHA_OOS', org: 'AHA' },
        map
      )
    ).toBe('AHA_OOS');
  });
});

describe('getPaymentAgentDesignation', () => {
  const a1 = oid('1');
  const a2 = oid('2');
  const a3 = oid('3');
  const map = new Map<string, NetworkDesignation | null>([
    [a1.toString(), 'AHA'],
    [a2.toString(), 'AGIT'],
    [a3.toString(), 'AHA_OOS'],
  ]);

  it('prefers payment.agentId over referral.assignedAgent', () => {
    expect(
      getPaymentAgentDesignation({ agentId: a2, referral: { assignedAgent: a1 } }, map)
    ).toBe('AGIT');
  });

  it('falls back to referral.assignedAgent when no payment agentId', () => {
    expect(getPaymentAgentDesignation({ referral: { assignedAgent: a1 } }, map)).toBe('AHA');
  });

  it('returns null when neither slot resolves', () => {
    expect(getPaymentAgentDesignation({ referral: { assignedAgent: null } }, map)).toBeNull();
  });

  it('uses each deal side on a mixed referral when the payment has no agent', () => {
    const referral = { clientType: 'Both', assignedAgent: a1, buySideAgent: a1, sellSideAgent: a3 };
    expect(getPaymentAgentDesignation({ side: 'buy', referral }, map)).toBe('AHA');
    expect(getPaymentAgentDesignation({ side: 'sell', referral }, map)).toBe('AHA_OOS');
    expect(getPaymentAgentId({ side: 'sell', referral })).toBe(a3.toString());
  });

  it('keeps the payment agent ahead of a different side agent', () => {
    const payment = { agentId: a2, side: 'sell', referral: { assignedAgent: a1, sellSideAgent: a3 } };
    expect(getPaymentAgentDesignation(payment, map)).toBe('AGIT');
    expect(getPaymentAgentId(payment)).toBe(a2.toString());
  });

  it('continues to the side agent when the payment agent has no designation', () => {
    const payment = { agentId: oid('deadbeef'), side: 'sell', referral: { assignedAgent: a1, sellSideAgent: a3 } };
    expect(getPaymentAgentDesignation(payment, map)).toBe('AHA_OOS');
  });

  it('continues to the assigned agent when the payment and side agents are undesignated', () => {
    const payment = { agentId: oid('deadbeef'), side: 'sell', referral: { assignedAgent: a1, sellSideAgent: oid('bad') } };
    expect(getPaymentAgentDesignation(payment, map)).toBe('AHA');
  });

  it('uses the referral side or exclusive client type for legacy payments without a side', () => {
    expect(getPaymentAgentDesignation({ referral: { dealSide: 'sell', assignedAgent: a1, sellSideAgent: a3 } }, map)).toBe('AHA_OOS');
    expect(getPaymentAgentDesignation({ referral: { clientType: 'Seller', assignedAgent: a1, sellSideAgent: a3 } }, map)).toBe('AHA_OOS');
  });

  it.each([
    { clientType: 'Seller', staleSide: 'buy', expectedAgent: a3, expectedDesignation: 'AHA_OOS' },
    { clientType: 'Buyer', staleSide: 'sell', expectedAgent: a1, expectedDesignation: 'AHA' },
  ])('uses $clientType instead of stale $staleSide metadata when the payment side is missing', ({ clientType, staleSide, expectedAgent, expectedDesignation }) => {
    const referral = { clientType, dealSide: staleSide, buySideAgent: a1, sellSideAgent: a3 };
    expect(getPaymentAgentId({ referral })).toBe(expectedAgent.toString());
    expect(getPaymentAgentDesignation({ referral }, map)).toBe(expectedDesignation);
  });

  it('preserves an explicit payment side ahead of exclusive referral client type', () => {
    const payment = { side: 'sell', referral: { clientType: 'Buyer', buySideAgent: a1, sellSideAgent: a3 } };
    expect(getPaymentAgentId(payment)).toBe(a3.toString());
    expect(getPaymentAgentDesignation(payment, map)).toBe('AHA_OOS');
  });

  it('falls back to the mailbox only when no agent designation resolves', () => {
    expect(getPaymentAgentDesignation({
      agentId: oid('deadbeef'),
      referral: { origin: 'admin', inboundEmail: { channel: 'AHA_OOS' } },
    }, map)).toBe('AHA_OOS');
  });

  it('does not display the opposite side agent when a mixed referral has no agent for this deal', () => {
    expect(getPaymentAgentId({ side: 'sell', referral: { clientType: 'Both', buySideAgent: a1 } })).toBeNull();
    expect(getPaymentAgentId({ referral: { clientType: 'Both', buySideAgent: a1, sellSideAgent: a3 } })).toBeNull();
  });

  it.each([
    { side: 'sell', otherSide: { buySideAgent: a1 }, mailbox: 'AHA_OOS' },
    { side: 'buy', otherSide: { sellSideAgent: a3 }, mailbox: 'AHA' },
  ])('uses intake for an unassigned $side deal without borrowing the opposite side classification', ({ side, otherSide, mailbox }) => {
    const referral = { clientType: 'Both', origin: 'admin', ...otherSide, inboundEmail: { channel: mailbox } };
    expect(getPaymentAgentId({ side, referral })).toBeNull();
    expect(getPaymentAgentDesignation({ side, referral }, map)).toBe(mailbox);
    expect(getPaymentAgentDesignation({ side, referral: { ...referral, inboundEmail: undefined } }, map)).toBeNull();
  });
});
