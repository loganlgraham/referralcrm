import { buildMortgageConsultantNote } from '@/lib/server/fub-mortgage-consultants';

it.each(['ChristopherL', 'ChrisL', 'Christopher Leo', 'Chris Leo'])(
  'resolves %s to the supplied full contact details', (name) => {
    expect(buildMortgageConsultantNote('referral', { name })).toMatchObject({
      key: 'referrio-mortgage-consultant:referral',
      body: 'Mortgage consultant: Chris Leo\nEmail: christopher.leo@americanfinancing.net\nPhone: 720-213-3005',
    });
  },
);

it('uses the exact source token only when no consultant is assigned', () => {
  expect(buildMortgageConsultantNote('referral', null, 'JasonCr')?.body).toContain('Jason Creech');
  expect(buildMortgageConsultantNote('referral', null, 'NebiyuA')?.body).toContain('Neb Ayalew');
  expect(buildMortgageConsultantNote('referral', null, 'Unknown')).toBeNull();
});

it('keeps an assigned unlisted consultant instead of substituting the original source', () => {
  expect(buildMortgageConsultantNote('referral', {
    name: 'Other Consultant', email: 'other@example.test ', phone: '+1 (303) 555-0101',
  }, 'JasonCr')?.body).toBe('Mortgage consultant: Other Consultant\nEmail: other@example.test\nPhone: 303-555-0101');
});

it('uses the direct number and trims sheet emails', () => {
  expect(buildMortgageConsultantNote('referral', { name: 'Jaime Carreno', phone: '555-555-5555' })?.body)
    .toBe('Mortgage consultant: Jaime Carreno\nEmail: jaime.carreno@americanfinancing.net\nPhone: 720-221-8107');
});

it('does not invent missing contact details', () => {
  expect(buildMortgageConsultantNote('referral', { name: 'Unlisted Consultant' })?.body)
    .toBe('Mortgage consultant: Unlisted Consultant\nEmail: Not provided\nPhone: Not provided');
});
