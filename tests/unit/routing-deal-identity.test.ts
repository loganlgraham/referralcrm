import { propertyZip, sameClosing, type DealIdentity } from '@/lib/routing-preview/deal-identity';

const sale: DealIdentity = {
  side: 'buy', date: '2026-06-30', price: 455000, city: 'Aurora', zip: '80014',
};

function check(left: Partial<DealIdentity>, right: Partial<DealIdentity>, expected: boolean) {
  const a = { ...sale, ...left };
  const b = { ...sale, ...right };
  expect(sameClosing(a, b)).toBe(expected);
  expect(sameClosing(b, a)).toBe(expected);
}

describe('propertyZip', () => {
  it('prefers explicit property ZIPs, strips ZIP+4, and preserves leading zeroes', () => {
    expect(propertyZip(' 01001-2345 ', '555 Example St, Denver CO 80205')).toBe('01001');
    expect(propertyZip(null, '555 Example St, Aurora CO 80014-1000')).toBe('80014');
    expect(propertyZip('unknown', '555 Example St Aurora, CO 80014, USA ')).toBe('80014');
    expect(propertyZip(undefined, 'Aurora CO 80014')).toBe('80014');
  });

  it('does not take house, unit or road numbers as postal codes', () => {
    expect(propertyZip()).toBe('');
    expect(propertyZip('1234', '80014 E Example St')).toBe('');
    expect(propertyZip(null, '555 Example St, Apt 80014')).toBe('');
    expect(propertyZip(null, '555 Example St # 80014')).toBe('');
    expect(propertyZip(null, '12 County Road 80014')).toBe('');
    expect(propertyZip(null, '555 Example St, Denver 80205 pending')).toBe('');
  });
});

describe('sameClosing for one agent', () => {
  const full = { address: '555 South Example Street, Apt. #4B, Aurora, CO 80014-2000' };

  it('requires a known shared closing day and side, even at the same property', () => {
    check(full, { ...full, date: '2026-07-01' }, false);
    check(full, { ...full, side: 'sell' }, false);
    check({ date: '' }, { date: '' }, false);
  });

  it('matches a full address to the same numbered street and unit despite changes to price', () => {
    check(full, { address: '555 S. Example St Unit 4b', price: null }, true);
    check(full, { address: '555 S Example St #4B Aurora CO 80014', price: 430000 }, true);
    check(full, { address: '555 S Example St, Apartment 4B', price: 455499 }, true);
    check({ address: '15 Northeast 7th Avenue Aurora, CO 80014' },
      { address: '15 N.E. 7th Ave', price: null }, true);
    check({ address: '11 North West Sample Boulevard, Suite 101' },
      { address: '11 NW Sample Blvd Ste 101', price: 460000 }, true);
  });

  it.each([
    '556 S Example St #4B', '555 S Other St #4B', '555 N Example St #4B',
    '555 S Example Ct #4B', '555 S Example St Unit 4C', '555 S Example St Apt. 14B',
  ])('keeps different properties separate at the same price and ZIP (%s)', address => {
    check(full, { address }, false);
  });

  it('requires corroboration when only one unit number is present', () => {
    check(full, { address: '555 S Example St' }, true);
    check(full, { address: '555 S Example St', price: null }, false);
    check(full, { address: '555 S Example St', price: 650000 }, false);
  });

  it('preserves road names that are also the name of the municipality', () => {
    check({ address: '123 S Aurora St' }, { address: '123 S Aurora Rd' }, false);
    check({ address: '123 S Aurora St' }, { address: '123 South Aurora Street, Aurora, CO', price: null }, true);
  });

  it('vetoes conflicting ZIPs, including disagreement within one record', () => {
    check(full, { address: '555 S Example St #4B', zip: '80013' }, false);
    check(full, { address: '555 S Example St #4B Aurora CO 80013', zip: '' }, false);
    check(full, { address: '555 S Example St #4B Aurora CO 80013' }, false);
    check({ zip: '', address: '15 Main Street' }, { city: 'Parker', address: '15 Main St' }, false);
  });

  it('recognizes postal city differences with the same ZIP and canonical property address', () => {
    check({ city: 'Lakewood', address: '99 Main Street Lakewood, CO 80214', zip: '' },
      { city: 'Denver', address: '99 Main St', zip: '80214-1234', price: null }, true);
  });

  it('requires shared ZIP and compatible price for sparse address evidence', () => {
    check({}, { ...full, zip: '' }, true);
    check({}, { price: null }, false);
    check({}, { price: 0 }, false);
    check({}, { zip: '' }, false);
    check({}, { address: 'Aurora CO 80014', price: 454800 }, true);
    check({}, { price: 455499 }, true);
    check({}, { price: 455500 }, false);
    check({ price: 454800 }, { price: 454900 }, false);
  });

  it('matches repeated city-only uploads only on exact positive prices', () => {
    check({ zip: '' }, { zip: '', city: ' AURORA ' }, true);
    check({ zip: '' }, { zip: '', price: 455001 }, false);
    check({ zip: '', price: null }, { zip: '', price: null }, false);
    check({ zip: '' }, { zip: '', city: 'Parker' }, false);
    check({ zip: '', city: '' }, { zip: '', city: '' }, false);
    check({ zip: '' }, { zip: '', address: '100 Sample Rd' }, false);
  });
});
