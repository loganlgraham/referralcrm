import type { FubReferralRoute } from '@/lib/referral-routing';
import { formatPhoneNumber } from '@/utils/formatters';

// Exact API names verified against AHA's existing FUB text-field definitions.
export const FUB_CONTACT_CUSTOM_FIELD_NAMES = [
  'customMCFirst',
  'customMCLast',
  'customMCPhone',
  'customMCEmail',
  'customOOSFirst',
  'customOOSLast',
  'customOOSPhone',
  'customOOSEmail',
] as const;

export type FubContactCustomField = (typeof FUB_CONTACT_CUSTOM_FIELD_NAMES)[number];
export type FubContactCustomFields = Partial<Record<FubContactCustomField, string>>;

type ContactDetails = {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
};

export function isFubContactCustomField(key: string): key is FubContactCustomField {
  return FUB_CONTACT_CUSTOM_FIELD_NAMES.some((name) => name === key);
}

function contactFields(prefix: 'MC' | 'OOS', contact?: ContactDetails | null): FubContactCustomFields {
  if (!contact) return {};
  const [first = '', ...last] = (contact.name?.trim() ?? '').split(/\s+/);
  const rawPhone = contact.phone?.trim() ?? '';
  const digits = rawPhone.replace(/\D/g, '');
  const phone = formatPhoneNumber(digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : rawPhone);
  const fields: FubContactCustomFields = {};
  const values = { First: first, Last: last.join(' '), Phone: phone, Email: contact.email?.trim() ?? '' };
  for (const [suffix, value] of Object.entries(values)) {
    const key = `custom${prefix}${suffix}`;
    if (value && isFubContactCustomField(key)) fields[key] = value;
  }
  return fields;
}

/** Missing values are omitted so a handoff never clears saved contact details. */
export function buildFubContactCustomFields(input: {
  route: FubReferralRoute;
  mortgageConsultant?: ContactDetails | null;
  outOfStateAgent?: ContactDetails | null;
}): FubContactCustomFields {
  return {
    ...contactFields('MC', input.mortgageConsultant),
    // Kristen owns both routes in FUB. The OOS fields identify the Referrio agent.
    ...(input.route === 'AHA_OOS' || input.route === 'AGIT' ? contactFields('OOS', input.outOfStateAgent) : {}),
  };
}
