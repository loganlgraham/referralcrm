import type { MockFubNoteInput } from '@/lib/fub/fub-send-policy';

// Source: user-supplied MC Emails(Sheet1).csv. Direct numbers are used for handoffs.
const contacts = [
  {
    name: 'Allan Tamez',
    email: 'allan.tamez@americanfinancing.net',
    phone: '303-557-4240',
    aliases: ['AllanT'],
  },
  {
    name: 'Chris Leo',
    email: 'christopher.leo@americanfinancing.net',
    phone: '720-213-3005',
    aliases: ['ChristopherL', 'ChrisL', 'Christopher Leo'],
  },
  {
    name: 'Cindy Sotelo',
    email: 'cindy.sotelo@americanfinancing.net',
    phone: '303-557-4239',
    aliases: ['CindyS'],
  },
  {
    name: 'Jaime Carreno',
    email: 'jaime.carreno@americanfinancing.net',
    phone: '720-221-8107',
    aliases: ['JaimeC'],
  },
  {
    name: 'Jason Creech',
    email: 'jason.creech@americanfinancing.net',
    phone: '303-557-4287',
    aliases: ['JasonCr', 'JasonC'],
  },
  {
    name: 'Jason Roe',
    email: 'jason.roe@americanfinancing.net',
    phone: '303-695-5940',
    aliases: ['JasonR'],
  },
  {
    name: 'Jessica Taylor',
    email: 'jessica.taylor@americanfinancing.net',
    phone: '303-695-7052',
    aliases: ['JessicaT'],
  },
  {
    name: 'Umed Yatimov',
    email: 'umed.yatimov@americanfinancing.net',
    phone: '303-557-4207',
    aliases: ['UmedY'],
  },
  {
    name: 'Neb Ayalew',
    email: 'nebiyu.ayalew@americanfinancing.net',
    phone: '303-557-4257',
    aliases: ['NebA', 'NebiyuA', 'Nebiyu Ayalew'],
  },
] as const;

type Consultant = {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
};
const normalize = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, '');

function resolveMortgageConsultant(
  consultant: Consultant | null | undefined,
  source?: string | null,
): { name: string; email: string; phone: string } | null {
  const name = consultant?.name?.trim() || '';
  const email = consultant?.email?.trim() || '';
  // An assigned consultant takes precedence over the historical intake source.
  const identity = name || email ? [name, email] : [source?.trim() || ''];
  const matches = contacts.filter((contact) =>
    identity.some(
      (value) =>
        value &&
        [contact.name, contact.email, ...contact.aliases].some(
          (candidate) => normalize(candidate) === normalize(value),
        ),
    ),
  );
  const contact = matches.length === 1 ? matches[0] : null;
  if (!contact && !name && !email) return null;
  const digits = (contact?.phone || consultant?.phone || '')
    .replace(/\D/g, '')
    .replace(/^1(?=\d{10}$)/, '');
  const phone =
    digits.length === 10
      ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
      : '';
  return { name: contact?.name || name || 'Not provided', email: contact?.email || email || 'Not provided', phone: phone || 'Not provided' };
}

export function buildMortgageConsultantNote(
  referralId: string,
  consultant: Consultant | null | undefined,
  source?: string | null,
): MockFubNoteInput | null {
  const contact = resolveMortgageConsultant(consultant, source);
  if (!contact) return null;
  return {
    key: `referrio-mortgage-consultant:${referralId}`,
    label: 'Mortgage consultant contact information',
    body: `Mortgage consultant: ${contact.name}\nEmail: ${contact.email}\nPhone: ${contact.phone}`,
  };
}

export function buildFubReengagementNote(
  referralId: string,
  firstName: string,
  consultant: Consultant | null | undefined,
  source?: string | null,
): MockFubNoteInput | null {
  const contact = resolveMortgageConsultant(consultant, source);
  if (!contact || !firstName.trim() || Object.values(contact).includes('Not provided')) return null;
  return {
    key: `referrio-reengagement:${referralId}`,
    label: 'Reengaged with AFC',
    body: `Reengaged with AFC - back on the scene! Reach out to the MC to touch base before following up with ${firstName.trim()}. The MC is ${contact.name}, ${contact.email}, ${contact.phone}`,
  };
}
