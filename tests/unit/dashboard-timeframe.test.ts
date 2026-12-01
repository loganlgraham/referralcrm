import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { formatInTimeZone } from 'date-fns-tz';

import {
  buildTimeframeBuckets,
  DASHBOARD_TIME_ZONE,
  getPreviousPeriodRange,
  getTimeframeBucketKey,
  groupTrendByTimeframe,
  getReferralTimeframeAnchor,
  parseTimeframe,
  isWithinTimeframe
} from '@/lib/server/dashboard/timeframe';

describe('getReferralTimeframeAnchor', () => {
  it('uses the earlier of referralDate vs createdAt', () => {
    const anchor = getReferralTimeframeAnchor({
      createdAt: new Date('2026-03-01T12:00:00Z'),
      referralDate: new Date('2026-01-15T00:00:00Z')
    });
    expect(anchor?.toISOString()).toBe('2026-01-15T00:00:00.000Z');
  });

  it('falls back to createdAt when referralDate is missing', () => {
    const anchor = getReferralTimeframeAnchor({
      createdAt: new Date('2026-02-01T00:00:00Z'),
      referralDate: null
    });
    expect(anchor?.toISOString()).toBe('2026-02-01T00:00:00.000Z');
  });
});

describe('getPreviousPeriodRange week (M-2)', () => {
  it('ends immediately before the current week starts (rolling window, not full prior calendar week)', () => {
    const timeframe = parseTimeframe('week', null, null);
    expect(timeframe.start && timeframe.end).toBeTruthy();
    const prev = getPreviousPeriodRange(timeframe);
    expect(prev).not.toBeNull();
    if (!prev || !timeframe.start) return;
    expect(prev.end.getTime()).toBeLessThan(timeframe.start.getTime());
  });
});

describe('parseTimeframe last_week / next_week / last_month', () => {
  it('last_week is the prior Monday–Sunday calendar week', () => {
    const last = parseTimeframe('last_week', null, null);
    const current = parseTimeframe('week', null, null);
    expect(last.start && last.end && current.start).toBeTruthy();
    if (!last.start || !last.end || !current.start) return;
    expect(last.end.getTime()).toBeLessThan(current.start.getTime());
    expect(formatInTimeZone(last.start, DASHBOARD_TIME_ZONE, 'i')).toBe('1');
    expect(last.label).toBe('Last Week');
  });

  it('next_week is the following Monday–Sunday calendar week', () => {
    const next = parseTimeframe('next_week', null, null);
    const current = parseTimeframe('week', null, null);
    expect(next.start && next.end && current.start).toBeTruthy();
    if (!next.start || !next.end || !current.start) return;
    expect(next.start.getTime()).toBeGreaterThan(current.start.getTime());
    expect(formatInTimeZone(next.start, DASHBOARD_TIME_ZONE, 'i')).toBe('1');
    expect(next.label).toBe('Next Week');
  });

  it('last_month is the previous calendar month', () => {
    const last = parseTimeframe('last_month', null, null);
    const current = parseTimeframe('month', null, null);
    expect(last.start && last.end && current.start).toBeTruthy();
    if (!last.start || !last.end || !current.start) return;
    expect(last.end.getTime()).toBeLessThan(current.start.getTime());
    expect(last.label).toBe('Last Month');
  });
});

describe('getPreviousPeriodRange last_week / next_week / last_month', () => {
  it('ends immediately before the selected window', () => {
    const keys = ['last_week', 'next_week', 'last_month'] as const;
    for (const key of keys) {
      const timeframe = parseTimeframe(key, null, null);
      const prev = getPreviousPeriodRange(timeframe);
      expect(prev).not.toBeNull();
      if (!prev || !timeframe.start) continue;
      expect(prev.end.getTime()).toBeLessThan(timeframe.start.getTime());
    }
  });
});


describe('custom report boundaries', () => {
  it('preserves exact Mountain-time instants supplied by report sections', () => {
    const timeframe = parseTimeframe('custom', '2026-11-23T07:00:00.000Z', '2026-11-30T06:59:59.999Z');
    expect(timeframe.start?.toISOString()).toBe('2026-11-23T07:00:00.000Z');
    expect(timeframe.end?.toISOString()).toBe('2026-11-30T06:59:59.999Z');
    expect(isWithinTimeframe(new Date('2026-11-23T06:59:59.999Z'), timeframe)).toBe(false);
    expect(isWithinTimeframe(new Date('2026-11-30T06:59:59.999Z'), timeframe)).toBe(true);
    expect(isWithinTimeframe(new Date('2026-11-30T07:00:00.000Z'), timeframe)).toBe(false);
  });

  it('continues expanding date-only dashboard custom ranges to full days', () => {
    const timeframe = parseTimeframe('custom', '2026-11-23', '2026-11-29');
    expect(timeframe.start?.toISOString()).toBe('2026-11-23T07:00:00.000Z');
    expect(timeframe.end?.toISOString()).toBe('2026-11-30T06:59:59.999Z');
  });
});


describe('Mountain-time dashboard calendar', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-01T00:10:00Z'));
  });

  afterEach(() => jest.useRealTimers());

  it('keeps November selected after UTC enters December', () => {
    const month = parseTimeframe('month', null, null);
    expect(month.start?.toISOString()).toBe('2026-11-01T06:00:00.000Z');
    expect(month.end?.toISOString()).toBe('2026-12-01T06:59:59.999Z');
    expect(isWithinTimeframe(new Date('2026-11-30T19:00:00Z'), month)).toBe(true);
    expect(isWithinTimeframe(new Date('2026-12-01T06:59:59.999Z'), month)).toBe(true);
    expect(isWithinTimeframe(new Date('2026-12-01T07:00:00Z'), month)).toBe(false);
    expect(parseTimeframe(null, null, null)).toEqual(month);

    const lastMonth = parseTimeframe('last_month', null, null);
    expect(lastMonth.start?.toISOString()).toBe('2026-10-01T06:00:00.000Z');
    expect(lastMonth.end?.toISOString()).toBe('2026-11-01T05:59:59.999Z');
    const nextMonth = parseTimeframe('next_month', null, null);
    expect(nextMonth.start?.toISOString()).toBe('2026-12-01T07:00:00.000Z');
  });

  it('switches the month at Mountain midnight', () => {
    jest.setSystemTime(new Date('2026-12-01T07:00:00Z'));
    expect(parseTimeframe('month', null, null).start?.toISOString()).toBe('2026-12-01T07:00:00.000Z');
  });

  it('keeps today and all-time end on the current Mountain date', () => {
    const day = parseTimeframe('day', null, null);
    expect(day.start?.toISOString()).toBe('2026-11-30T07:00:00.000Z');
    expect(day.end?.toISOString()).toBe('2026-12-01T06:59:59.999Z');
    expect(parseTimeframe('all', null, null).end).toEqual(day.end);
  });

  it('keeps the previous week on Sunday evening when UTC is already Monday', () => {
    jest.setSystemTime(new Date('2026-11-30T00:10:00Z'));
    const week = parseTimeframe('week', null, null);
    expect(week.start?.toISOString()).toBe('2026-11-23T07:00:00.000Z');
    expect(week.end?.toISOString()).toBe('2026-11-30T06:59:59.999Z');
    expect(parseTimeframe('last_week', null, null).start?.toISOString()).toBe('2026-11-16T07:00:00.000Z');
    expect(parseTimeframe('next_week', null, null).start?.toISOString()).toBe('2026-11-30T07:00:00.000Z');
  });

  it('keeps year-to-date in the current Mountain year on New Year’s Eve', () => {
    jest.setSystemTime(new Date('2027-01-01T00:10:00Z'));
    const year = parseTimeframe('ytd', null, null);
    expect(year.start?.toISOString()).toBe('2026-01-01T07:00:00.000Z');
    expect(year.end?.toISOString()).toBe('2027-01-01T06:59:59.999Z');
  });

  it('uses a calendar year for the last 12 months across differing DST dates', () => {
    jest.setSystemTime(new Date('2026-03-08T18:00:00Z'));
    const year = parseTimeframe('year', null, null);
    expect(year.start?.toISOString()).toBe('2025-03-08T19:00:00.000Z');
    expect(year.end?.toISOString()).toBe('2026-03-09T05:59:59.999Z');
  });

  it.each([
    ['2026-03-08', '2026-03-08T07:00:00.000Z', '2026-03-09T05:59:59.999Z', 23],
    ['2026-11-01', '2026-11-01T06:00:00.000Z', '2026-11-02T06:59:59.999Z', 25]
  ])('uses the actual length of Mountain DST day %s', (date, start, end, hours) => {
    const custom = parseTimeframe('custom', date, date);
    expect(custom.start?.toISOString()).toBe(start);
    expect(custom.end?.toISOString()).toBe(end);
    expect(custom.end!.getTime() - custom.start!.getTime() + 1).toBe(Number(hours) * 60 * 60 * 1000);
    jest.setSystemTime(new Date(`${date}T18:00:00Z`));
    const day = parseTimeframe('day', null, null);
    expect(day.start).toEqual(custom.start);
    expect(day.end).toEqual(custom.end);
  });

  it('keeps full-day boundaries when the custom dates are reversed', () => {
    const range = parseTimeframe('custom', '2026-11-29', '2026-11-23');
    expect(range.start?.toISOString()).toBe('2026-11-23T07:00:00.000Z');
    expect(range.end?.toISOString()).toBe('2026-11-30T06:59:59.999Z');
    expect(range.label).toBe('Custom (Nov 23, 2026 – Nov 29, 2026)');
  });

  it('keeps November events in November trend buckets after UTC midnight', () => {
    const event = new Date('2026-12-01T00:10:00Z');
    const yearly = parseTimeframe('ytd', null, null);
    expect(getTimeframeBucketKey(event, yearly)).toBe('2026-11');
    expect(groupTrendByTimeframe([event], yearly)).toEqual([
      { key: '2026-11', label: 'Nov 26', value: 1 }
    ]);
    expect(buildTimeframeBuckets(yearly).at(-1)?.key).toBe('2026-11');
    const daily = parseTimeframe('day', null, null);
    expect(getTimeframeBucketKey(event, daily)).toBe('2026-11-30-17');
    expect(buildTimeframeBuckets(daily)).toHaveLength(24);
    expect(buildTimeframeBuckets(daily)[0].key).toBe('2026-11-30-00');
    expect(groupTrendByTimeframe([event], daily)[0].key).toBe('2026-11-30-17');
  });

  it('keeps Sunday events in the correct day and week buckets', () => {
    jest.setSystemTime(new Date('2026-11-30T00:10:00Z'));
    const event = new Date();
    const week = parseTimeframe('week', null, null);
    expect(getTimeframeBucketKey(event, week)).toBe('2026-11-29');
    expect(buildTimeframeBuckets(week).at(-1)?.key).toBe('2026-11-29');
    const month = parseTimeframe('month', null, null);
    const grouped = groupTrendByTimeframe([event], month)[0];
    expect(grouped.label).toBe('Nov 23');
    expect(getTimeframeBucketKey(event, month)).toBe(grouped.key);
    expect(buildTimeframeBuckets(month).some((bucket) => bucket.key === grouped.key)).toBe(true);
  });

  it('derives custom bucket granularity from Mountain calendar days', () => {
    const range = parseTimeframe('custom', '2026-10-26', '2026-11-02');
    const event = new Date('2026-11-03T01:00:00Z');
    expect(getTimeframeBucketKey(event, range)).toBe('2026-11-02');
    expect(groupTrendByTimeframe([event], range)[0].key).toBe('2026-11-02');
    expect(buildTimeframeBuckets(range)).toHaveLength(8);
  });

  it('skips the missing spring hour and combines both repeated fall hours', () => {
    const spring = parseTimeframe('custom', '2026-03-08', '2026-03-08');
    const springBuckets = buildTimeframeBuckets(spring);
    expect(springBuckets).toHaveLength(23);
    expect(springBuckets.some((bucket) => bucket.key === '2026-03-08-02')).toBe(false);
    const fall = parseTimeframe('custom', '2026-11-01', '2026-11-01');
    const fallBuckets = buildTimeframeBuckets(fall);
    expect(fallBuckets).toHaveLength(24);
    expect(fallBuckets.filter((bucket) => bucket.key === '2026-11-01-01')).toHaveLength(1);
    expect(groupTrendByTimeframe([
      new Date('2026-11-01T07:30:00Z'), new Date('2026-11-01T08:30:00Z')
    ], fall)).toEqual([{ key: '2026-11-01-01', label: '1AM', value: 2 }]);
  });

  it('uses Mountain calendar boundaries for the previous month', () => {
    const previous = getPreviousPeriodRange(parseTimeframe('month', null, null));
    expect(previous?.start.toISOString()).toBe('2026-10-01T06:00:00.000Z');
    expect(previous?.end.toISOString()).toBe('2026-11-01T05:59:59.999Z');
  });

  it('uses Mountain calendar boundaries for the previous day across DST', () => {
    jest.setSystemTime(new Date('2026-03-09T18:00:00Z'));
    const previous = getPreviousPeriodRange(parseTimeframe('day', null, null));
    expect(previous?.start.toISOString()).toBe('2026-03-08T07:00:00.000Z');
    expect(previous?.end.toISOString()).toBe('2026-03-09T05:59:59.999Z');
  });

  it('compares the same number of calendar days across the fall-back weekend', () => {
    jest.setSystemTime(new Date('2026-11-08T18:00:00Z'));
    const previous = getPreviousPeriodRange(parseTimeframe('week', null, null));
    expect(previous?.start.toISOString()).toBe('2026-10-26T06:00:00.000Z');
    expect(previous?.end.toISOString()).toBe('2026-11-02T06:59:59.999Z');
  });
});
