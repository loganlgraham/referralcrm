import { describe, expect, it } from '@jest/globals';
import { formatInTimeZone } from 'date-fns-tz';

import { closingTaskDueAt, isClosingTaskApplicable } from '@/lib/closing-task-schedule';
import { CLOSING_TASK_RULES, type TaskRuleDefinition } from '@/lib/server/admin-task-rules';

function ruleFor(key: string): TaskRuleDefinition {
  const rule = CLOSING_TASK_RULES.find((candidate) => candidate.ruleKey === key);
  if (!rule) throw new Error(`Missing closing task rule: ${key}`);
  return rule;
}

const documents = ruleFor('uc_confirm_cda_w9_wiring');
const confirmation = ruleFor('uc_call_confirm_closing');
const markClosed = ruleFor('uc_change_deal_closed');
const congratulations = ruleFor('uc_congrats_call_post_closing');
const fee = ruleFor('uc_confirm_referral_fee');
const contractEntry = new Date('2026-08-01T19:00:00.000Z');
const unpaidDeal = {
  status: 'under_contract',
  usedAssignedAgent: true,
  expectedAmountCents: 250_000,
  receivedAmountCents: 0,
  referralFeeBasisPoints: 2500,
};

describe('closingTaskDueAt', () => {
  it.each([
    ['uc_confirm_cda_w9_wiring', '2026-09-08'],
    ['uc_call_confirm_closing', '2026-09-12'],
    ['uc_change_deal_closed', '2026-09-16'],
    ['uc_update_49_agents_map', '2026-09-16'],
    ['uc_congrats_call_post_closing', '2026-09-16'],
    ['uc_confirm_referral_fee', '2026-09-25'],
    ['aha_closed_congrats_survey', '2026-09-16'],
  ])('schedules %s at 8 AM Mountain on %s', (key, expectedDay) => {
    const due = closingTaskDueAt(ruleFor(key), '2026-09-15T06:00:00.000Z', contractEntry);

    expect(formatInTimeZone(due, 'America/Denver', 'yyyy-MM-dd HH:mm')).toBe(`${expectedDay} 08:00`);
  });

  it('moves the deadline by the closing-date change instead of the original contract timeline', () => {
    const original = closingTaskDueAt(documents, '2026-09-15', contractEntry);
    const pushedBack = closingTaskDueAt(documents, '2026-09-25', contractEntry);
    const movedEarlier = closingTaskDueAt(documents, '2026-09-10', contractEntry);

    expect(original.toISOString()).toBe('2026-09-08T14:00:00.000Z');
    expect(pushedBack.toISOString()).toBe('2026-09-18T14:00:00.000Z');
    expect(movedEarlier.toISOString()).toBe('2026-09-03T14:00:00.000Z');
  });

  it('keeps 8 AM Mountain on both sides of the spring daylight-saving change', () => {
    expect(closingTaskDueAt(documents, '2026-03-10', contractEntry).toISOString())
      .toBe('2026-03-03T15:00:00.000Z');
    expect(closingTaskDueAt(congratulations, '2026-03-07', contractEntry).toISOString())
      .toBe('2026-03-08T14:00:00.000Z');
  });

  it('keeps 8 AM Mountain on both sides of the fall daylight-saving change', () => {
    expect(closingTaskDueAt(documents, '2026-11-03', contractEntry).toISOString())
      .toBe('2026-10-27T14:00:00.000Z');
    expect(closingTaskDueAt(congratulations, '2026-10-31', contractEntry).toISOString())
      .toBe('2026-11-01T15:00:00.000Z');
  });

  it('preserves the written day of a UTC-midnight date imported from a spreadsheet', () => {
    const due = closingTaskDueAt(documents, new Date('2026-06-15T00:00:00.000Z'), contractEntry);

    expect(due.toISOString()).toBe('2026-06-08T14:00:00.000Z');
  });

  it('uses the Mountain calendar day for a timestamp that falls on the prior local day', () => {
    const due = closingTaskDueAt(documents, '2026-06-15T05:30:00.000Z', contractEntry);

    expect(due.toISOString()).toBe('2026-06-07T14:00:00.000Z');
  });

  it.each([null, undefined, 'invalid', new Date('invalid')])(
    'retains the contract-relative fallback when closing date is %s',
    (closingDate) => {
      const due = closingTaskDueAt(documents, closingDate, new Date('2026-01-01T19:00:00.000Z'));

      expect(due.toISOString()).toBe('2026-01-24T15:00:00.000Z');
    }
  );

  it('applies the fallback to the Mountain contract-entry day across a UTC date boundary', () => {
    const due = closingTaskDueAt(documents, null, new Date('2026-07-01T05:30:00.000Z'));

    expect(due.toISOString()).toBe('2026-07-23T14:00:00.000Z');
  });

  it('handles year boundaries and leap days as calendar dates', () => {
    expect(closingTaskDueAt(documents, '2027-01-03', contractEntry).toISOString())
      .toBe('2026-12-27T15:00:00.000Z');
    expect(closingTaskDueAt(congratulations, '2028-02-28', contractEntry).toISOString())
      .toBe('2028-02-29T15:00:00.000Z');
  });
});

describe('isClosingTaskApplicable', () => {
  it.each(['under_contract', 'past_inspection', 'past_appraisal', 'clear_to_close'])(
    'keeps the closing checklist while the deal is %s',
    (status) => {
      for (const rule of CLOSING_TASK_RULES) {
        expect(isClosingTaskApplicable(rule, { ...unpaidDeal, status }, false)).toBe(true);
      }
    }
  );

  it.each(['closed', 'payment_sent', 'paid'])(
    'retains post-closing work but removes obsolete pre-closing work when %s',
    (status) => {
      const deal = { ...unpaidDeal, status };

      expect(isClosingTaskApplicable(documents, deal, false)).toBe(false);
      expect(isClosingTaskApplicable(confirmation, deal, false)).toBe(false);
      expect(isClosingTaskApplicable(markClosed, deal, false)).toBe(false);
      expect(isClosingTaskApplicable(congratulations, deal, false)).toBe(true);
      expect(isClosingTaskApplicable(ruleFor('aha_closed_congrats_survey'), deal, false)).toBe(true);
    }
  );

  it('keeps fee follow-up on a paid-status deal with a remaining balance', () => {
    expect(isClosingTaskApplicable(fee, {
      ...unpaidDeal,
      status: 'paid',
      receivedAmountCents: 100_000,
    }, false)).toBe(true);
  });

  it.each([250_000, 300_000])('removes fee follow-up after receiving %s cents', (receivedAmountCents) => {
    expect(isClosingTaskApplicable(fee, {
      ...unpaidDeal,
      status: 'paid',
      receivedAmountCents,
    }, false)).toBe(false);
  });

  it('does not invent fees for an explicit zero fee, a zero balance, or an agent-created referral', () => {
    expect(isClosingTaskApplicable(fee, { ...unpaidDeal, referralFeeBasisPoints: 0 }, false)).toBe(false);
    expect(isClosingTaskApplicable(fee, { ...unpaidDeal, expectedAmountCents: 0 }, false)).toBe(false);
    expect(isClosingTaskApplicable(fee, unpaidDeal, true)).toBe(false);
    expect(isClosingTaskApplicable(congratulations, unpaidDeal, true)).toBe(true);
  });

  it.each(['terminated', 'unknown'])(
    'removes all closing tasks when the deal is %s',
    (status) => {
      for (const rule of CLOSING_TASK_RULES) {
        expect(isClosingTaskApplicable(rule, { ...unpaidDeal, status }, false)).toBe(false);
      }
    }
  );

  it.each([
    { usedAssignedAgent: false },
    { agentAttribution: 'OUTSIDE_AGENT' },
  ])('removes all closing tasks for outside-agent attribution %s', (outsideAgent) => {
    for (const rule of CLOSING_TASK_RULES) {
      expect(isClosingTaskApplicable(rule, { ...unpaidDeal, ...outsideAgent }, false)).toBe(false);
    }
  });
});
