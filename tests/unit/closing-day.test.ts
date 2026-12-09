import { describe, expect, it } from '@jest/globals';

import { closingDateInputToIso, formatClosingDate, operationalClosingDay } from '@/lib/closing-day';

describe('closing calendar dates', () => {
  it.each(['2027-01-20', '2027-01-20T00:00:00.000Z', new Date('2027-01-20T00:00:00.000Z')])(
    'keeps the written calendar date for a date-only import: %s',
    (value) => {
      expect(operationalClosingDay(value)).toBe('2027-01-20');
      expect(formatClosingDate(value)).toBe('Jan 20, 2027');
    }
  );

  it('uses the Mountain day for timestamped dates near midnight UTC', () => {
    expect(operationalClosingDay('2027-01-20T02:30:00.000Z')).toBe('2027-01-19');
    expect(formatClosingDate('2027-01-20T02:30:00.000Z')).toBe('Jan 19, 2027');
  });

  it.each([
    ['2027-01-20', '2027-01-20T07:00:00.000Z'],
    ['2027-07-20', '2027-07-20T06:00:00.000Z'],
    ['2027-03-14', '2027-03-14T07:00:00.000Z'],
    ['2027-03-15', '2027-03-15T06:00:00.000Z'],
    ['2027-11-07', '2027-11-07T06:00:00.000Z'],
    ['2027-11-08', '2027-11-08T07:00:00.000Z'],
    ['2028-02-29', '2028-02-29T07:00:00.000Z'],
  ])('round-trips %s at Mountain midnight independently of the execution timezone', (day, expectedIso) => {
    const saved = closingDateInputToIso(day);

    expect(saved).toBe(expectedIso);
    expect(operationalClosingDay(saved)).toBe(day);
  });

  it.each(['', '2027-02-29', '2027-04-31', '2027/01/20', 'not-a-date'])('rejects invalid input %s', (day) => {
    expect(() => closingDateInputToIso(day)).toThrow(RangeError);
  });

  it.each([null, undefined, '', 'invalid', new Date('invalid')])('shows an empty state for invalid stored date %s', (value) => {
    expect(operationalClosingDay(value)).toBeNull();
    expect(formatClosingDate(value)).toBe('—');
  });
});
