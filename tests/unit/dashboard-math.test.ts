import { endOfMonth, startOfMonth } from 'date-fns';
import { describe, expect, it } from '@jest/globals';
import {
  clampPercent,
  computeCohortCloseRate,
  isClosingInNonTerminatedMonth,
  isDealClosedInWindow,
  isTotalFutureClosingStatus,
  resolveDealClosingDate,
  safePercent,
  summarizeAttachRate
} from '@/lib/server/dashboard-math';

describe('computeCohortCloseRate', () => {
  it('returns 0 when cohort is empty', () => {
    expect(computeCohortCloseRate(3, 0)).toBe(0);
  });

  it('returns 0 when closed count is zero', () => {
    expect(computeCohortCloseRate(0, 10)).toBe(0);
  });

  it('returns percentage in [0, 100] for valid inputs', () => {
    expect(computeCohortCloseRate(2, 8)).toBe(25);
    expect(computeCohortCloseRate(7, 10)).toBe(70);
    expect(computeCohortCloseRate(10, 10)).toBe(100);
  });

  it('guards NaN / Infinity inputs', () => {
    expect(computeCohortCloseRate(Number.NaN, 5)).toBe(0);
    expect(computeCohortCloseRate(2, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('treats negative cohort and negative closed as zero', () => {
    expect(computeCohortCloseRate(-1, 10)).toBe(0);
    expect(computeCohortCloseRate(3, -2)).toBe(0);
  });
});

describe('safePercent', () => {
  it('returns 0 for zero denominator', () => {
    expect(safePercent(5, 0)).toBe(0);
  });

  it('computes percentage', () => {
    expect(safePercent(3, 4)).toBe(75);
  });
});

describe('summarizeAttachRate', () => {
  it('separates confirmed outside choices from missing information', () => {
    expect(summarizeAttachRate([true, false, true, null, undefined])).toEqual({
      eligibleDeals: 5,
      attachedDeals: 2,
      outsideDeals: 1,
      missingInformationDeals: 2,
      rate: (2 / 3) * 100
    });
  });

  it('distinguishes no known outcomes from a genuine zero percent rate', () => {
    expect(summarizeAttachRate([]).rate).toBeNull();
    expect(summarizeAttachRate([null, undefined]).rate).toBeNull();
    expect(summarizeAttachRate([false]).rate).toBe(0);
  });
});

describe('clampPercent', () => {
  it('clamps out-of-range values to [0, 100]', () => {
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(105)).toBe(100);
    expect(clampPercent(50)).toBe(50);
  });

  it('returns 0 for NaN', () => {
    expect(clampPercent(Number.NaN)).toBe(0);
  });
});

describe('isTotalFutureClosingStatus', () => {
  it('counts pre-close pipeline statuses', () => {
    expect(isTotalFutureClosingStatus('under_contract')).toBe(true);
    expect(isTotalFutureClosingStatus('past_inspection')).toBe(true);
    expect(isTotalFutureClosingStatus('clear_to_close')).toBe(true);
  });

  it('excludes closed, payment_sent, paid, and terminated', () => {
    expect(isTotalFutureClosingStatus('closed')).toBe(false);
    expect(isTotalFutureClosingStatus('payment_sent')).toBe(false);
    expect(isTotalFutureClosingStatus('paid')).toBe(false);
    expect(isTotalFutureClosingStatus('terminated')).toBe(false);
  });

  it('excludes payment_received for forward compatibility', () => {
    expect(isTotalFutureClosingStatus('payment_received')).toBe(false);
  });
});

describe('isClosingInNonTerminatedMonth', () => {
  const monthStart = startOfMonth(new Date(2026, 3, 1));
  const monthEnd = endOfMonth(new Date(2026, 3, 1));
  const closingInMonth = new Date(2026, 3, 15);

  it('returns true for closed with closingDate in range', () => {
    expect(
      isClosingInNonTerminatedMonth('closed', closingInMonth, monthStart, monthEnd)
    ).toBe(true);
  });

  it('returns true for under_contract with closingDate in range', () => {
    expect(
      isClosingInNonTerminatedMonth('under_contract', closingInMonth, monthStart, monthEnd)
    ).toBe(true);
  });

  it('excludes terminated even when date would be in range', () => {
    expect(
      isClosingInNonTerminatedMonth('terminated', closingInMonth, monthStart, monthEnd)
    ).toBe(false);
  });

  it('returns false when closingDate is missing', () => {
    expect(
      isClosingInNonTerminatedMonth('under_contract', null, monthStart, monthEnd)
    ).toBe(false);
  });

  it('returns false when closingDate is outside range', () => {
    expect(
      isClosingInNonTerminatedMonth('closed', new Date(2026, 4, 1), monthStart, monthEnd)
    ).toBe(false);
  });
});

describe('resolveDealClosingDate', () => {
  it('uses the closing date ahead of a later paid date', () => {
    expect(
      resolveDealClosingDate({
        status: 'paid',
        closingDate: '2026-09-18T14:00:00.000Z',
        paidDate: '2026-10-04T14:00:00.000Z'
      })
    ).toEqual(new Date('2026-09-18T06:00:00.000Z'));
  });

  it('does not substitute another deal’s close, payment, invoice or edit date for a missing close date', () => {
    expect(
      resolveDealClosingDate({
        status: 'paid',
        lastClosedAt: '2026-09-30T12:00:00.000Z',
        paidDate: new Date(2026, 9, 4),
        invoiceDate: new Date(2026, 9, 2),
        updatedAt: new Date(2026, 9, 5)
      })
    ).toBeNull();

    expect(
      resolveDealClosingDate({
        status: 'paid',
        paidDate: new Date(2026, 9, 4),
        invoiceDate: new Date(2026, 8, 1)
      })
    ).toBeNull();

    expect(
      resolveDealClosingDate({
        status: 'closed',
        invoiceDate: new Date(2026, 9, 2),
        updatedAt: new Date(2026, 9, 5)
      })
    ).toBeNull();
  });

  it('preserves the calendar month for date-only imports at UTC midnight', () => {
    expect(resolveDealClosingDate({ closingDate: '2026-01-01T00:00:00.000Z' }))
      .toEqual(new Date('2026-01-01T07:00:00.000Z'));
    expect(isDealClosedInWindow(
      { closingDate: '2026-01-01T00:00:00.000Z' },
      new Date('2026-01-01T07:00:00.000Z'),
      new Date('2026-02-01T06:59:59.999Z')
    )).toBe(true);
    expect(resolveDealClosingDate({ closingDate: 'invalid' })).toBeNull();
  });
});

describe('isDealClosedInWindow', () => {
  const octoberStart = startOfMonth(new Date(2026, 9, 1));
  const octoberEnd = endOfMonth(new Date(2026, 9, 1));

  it('keeps a September close out of October when it was marked paid in October', () => {
    expect(
      isDealClosedInWindow(
        {
          status: 'paid',
          closingDate: new Date(2026, 8, 18),
          paidDate: new Date(2026, 9, 4)
        },
        octoberStart,
        octoberEnd
      )
    ).toBe(false);
  });

  it('keeps an October close in October when it is marked paid in November', () => {
    expect(
      isDealClosedInWindow(
        {
          status: 'paid',
          closingDate: new Date(2026, 9, 9),
          paidDate: new Date(2026, 10, 2)
        },
        octoberStart,
        octoberEnd
      )
    ).toBe(true);
  });

  it('returns false when no closing date can be resolved', () => {
    expect(isDealClosedInWindow({ status: 'closed' }, octoberStart, octoberEnd)).toBe(false);
  });
});
