import { buildFubContactCustomFields } from '@/lib/fub/contact-custom-fields';

const mortgageConsultant = {
  name: '  Morgan   De La Cruz ',
  email: ' morgan@example.test ',
  phone: '+1 (303) 555-0101',
};
const outOfStateAgent = {
  name: ' Jordan van Buren ',
  email: ' jordan@example.test ',
  phone: '(970) 555-0142',
};

it('sends only MC fields for AHA even when an agent contact is available', () => {
  expect(buildFubContactCustomFields({ route: 'AHA', mortgageConsultant, outOfStateAgent })).toEqual({
    customMCFirst: 'Morgan',
    customMCLast: 'De La Cruz',
    customMCEmail: 'morgan@example.test',
    customMCPhone: '303-555-0101',
  });
});

it.each(['AHA_OOS', 'AGIT'] as const)('sends all eight exact FUB keys for %s while retaining compound surnames', (route) => {
  expect(buildFubContactCustomFields({ route, mortgageConsultant, outOfStateAgent })).toEqual({
    customMCFirst: 'Morgan',
    customMCLast: 'De La Cruz',
    customMCEmail: 'morgan@example.test',
    customMCPhone: '303-555-0101',
    customOOSFirst: 'Jordan',
    customOOSLast: 'van Buren',
    customOOSEmail: 'jordan@example.test',
    customOOSPhone: '970-555-0142',
  });
});

it.each(['AHA_OOS', 'AGIT'] as const)('omits unavailable values for %s so blanks cannot clear FUB data', (route) => {
  expect(buildFubContactCustomFields({
    route,
    mortgageConsultant: { name: 'Morgan', email: ' ', phone: null },
    outOfStateAgent: { name: ' ', email: 'agent@example.test' },
  })).toEqual({ customMCFirst: 'Morgan', customOOSEmail: 'agent@example.test' });
  expect(buildFubContactCustomFields({ route, mortgageConsultant: null, outOfStateAgent: null })).toEqual({});
});
