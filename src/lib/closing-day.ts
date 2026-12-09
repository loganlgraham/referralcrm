import { formatInTimeZone, zonedTimeToUtc } from 'date-fns-tz';

const CLOSING_TIME_ZONE = 'America/Denver';
const DAY_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Preserve date-only imports; interpret timestamped closing dates in Mountain time. */
export function operationalClosingDay(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0) {
    return date.toISOString().slice(0, 10);
  }
  return formatInTimeZone(date, CLOSING_TIME_ZONE, 'yyyy-MM-dd');
}

/** Display the same calendar day used by closing tasks, including UTC-midnight imports. */
export function formatClosingDate(value: Date | string | null | undefined): string {
  const day = operationalClosingDay(value);
  if (!day) return '—';
  return formatInTimeZone(new Date(`${day}T12:00:00.000Z`), 'UTC', 'MMM d, yyyy');
}

/** Store a date input at Mountain midnight regardless of the browser's timezone. */
export function closingDateInputToIso(day: string): string {
  const calendarDate = new Date(`${day}T12:00:00.000Z`);
  if (
    !DAY_INPUT_PATTERN.test(day) || Number.isNaN(calendarDate.getTime()) ||
    calendarDate.toISOString().slice(0, 10) !== day
  ) {
    throw new RangeError('Enter a valid closing date.');
  }
  return zonedTimeToUtc(`${day}T00:00:00`, CLOSING_TIME_ZONE).toISOString();
}
