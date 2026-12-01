import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  formatDateInput,
  getDashboardDisplayRange,
  getPresetRange
} from '@/components/dashboard/timeframe-controls';

afterEach(() => jest.useRealTimers());

describe('dashboard calendar dates', () => {
  it('keeps November selected until midnight Mountain time, even when UTC is in December', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T00:11:00.000Z'));
    expect(getPresetRange('month')).toEqual({ start: '2026-11-01', end: '2026-11-30' });
    expect(getPresetRange('day')).toEqual({ start: '2026-11-30', end: '2026-11-30' });
    expect(getPresetRange('next_month')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    jest.setSystemTime(new Date('2026-12-01T07:00:00.000Z'));
    expect(getPresetRange('month')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });

  it('uses the Mountain calendar during daylight saving time too', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-01T05:59:59.999Z'));
    expect(getPresetRange('month')).toEqual({ start: '2026-06-01', end: '2026-06-30' });
    jest.setSystemTime(new Date('2026-07-01T06:00:00.000Z'));
    expect(getPresetRange('month')).toEqual({ start: '2026-07-01', end: '2026-07-31' });
  });

  it('preserves synthetic calendar dates without a timezone shift', () => {
    expect(formatDateInput(new Date(2026, 10, 30))).toBe('2026-11-30');
  });
});

describe('dashboard range heading', () => {
  const november = { start: '2026-11-01', end: '2026-11-30' };

  it('formats the actual API dates in Mountain time after a preset refresh', () => {
    expect(getDashboardDisplayRange('month', november, {
      key: 'month', start: '2026-12-01T07:00:00.000Z', end: '2027-01-01T06:59:59.999Z'
    })).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });

  it('does not show another preset’s response while the new selection loads', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T00:11:00.000Z'));
    expect(getDashboardDisplayRange('day', november, {
      key: 'month', start: '2026-11-01T06:00:00.000Z', end: '2026-12-01T06:59:59.999Z'
    })).toEqual({ start: '2026-11-30', end: '2026-11-30' });
  });

  it('keeps newly selected custom dates while an earlier custom response is present', () => {
    expect(getDashboardDisplayRange('custom', november, {
      key: 'custom', start: '2026-10-01T06:00:00.000Z', end: '2026-11-01T05:59:59.999Z'
    })).toEqual(november);
  });
});
