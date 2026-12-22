import { formatPhoneNumber } from '@/utils/formatters';
import { normalizePhoneNumber } from '@/utils/phone-utils';

// Use the original digits in both the preview and the confirmed import.
export function importPhone(value: string): string {
  const digits = normalizePhoneNumber(value);
  return digits?.length === 10 ? formatPhoneNumber(digits) : value;
}
