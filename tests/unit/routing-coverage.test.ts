/** @jest-environment node */
import { resolveRoutingMc } from '@/lib/routing-preview/mc';
import { routingCoverage } from '@/lib/server/routing-coverage';
import { matchProfile } from '@/lib/routing-preview/match';
import { referralNeeds } from '@/lib/routing-preview/needs';
import { routingFactKey, routingFactSchema, type RoutingFact } from '@/lib/routing-preview/types';

const routingDeal: Extract<RoutingFact, { kind: 'deal' }> = {
  source: 'screenshot', kind: 'deal', city: 'Lakewood', state: 'CO', zip: '80214',
  address: '101 Sample St Lakewood, CO 80214', date: '2026-02-01', price: 425000, loan: 'FHA', side: 'buy',
};
const strength = (detail: string): RoutingFact => ({ kind: 'strength', source: 'admin', side: 'both', detail });

it('links unique full names and approved aliases without partial surname guesses', () => {
  const mcs = [{ id: '1', name: 'Neb Ayalew' }, { id: '2', name: 'Jaime Carreño' }];
  expect(resolveRoutingMc('Nebiyu Ayalew', mcs)).toEqual(mcs[0]);
  expect(resolveRoutingMc('Carreno, Jaime', mcs)).toEqual(mcs[1]);
  expect(resolveRoutingMc('Jaime L. Carreno', mcs)).toEqual(mcs[1]);
  expect(resolveRoutingMc('Jaime C', mcs)).toBeNull();
  expect(resolveRoutingMc('Jamie Carreno', mcs)).toBeNull();
  expect(resolveRoutingMc('Jaime Carreno', [...mcs, { id: '3', name: 'Jaime Carreno' }])).toBeNull();
});

it('keeps the property city and exact ZIP, even for a ZIP shared across cities', () => {
  const expected = [{ label: 'Lakewood, CO', zipCodes: ['80214'] }];
  expect(routingCoverage([routingDeal, routingDeal])).toEqual(expected);
  expect(routingCoverage([{ ...routingDeal, zip: '' }])).toEqual(expected);
  expect(routingCoverage([strength('I cover Lakewood, CO 80214.')])).toEqual(expected);
  expect(routingCoverage([strength('Aurora, CO 80012 and 80014')])).toEqual([{ label: 'Aurora, CO', zipCodes: ['80012', '80014'] }]);
  expect(routingFactSchema.safeParse({ ...routingDeal, zip: '80631' }).success).toBe(false);
  expect(routingFactSchema.safeParse({ ...routingDeal, city: '101 Sample St' }).success).toBe(false);
  expect(routingFactKey(routingDeal)).not.toEqual(routingFactKey({ ...routingDeal, address: '102 Sample St Lakewood, CO 80214' }));
});

it('expands named Colorado markets while excluding travel origin, limitations, prices, and unrelated ZIPs', () => {
  const results = routingCoverage([
    strength('I work with buyers all over the metro area and north to Greeley, northeast to Brush, and up to the front range.'),
    { kind: 'travel', source: 'bio', side: 'buy', detail: '2 hours from 80014' },
    { kind: 'caution', source: 'admin', side: 'sell', detail: 'Limited experience in Aurora' },
    strength('I live in Boulder. Not available in Fort Collins. $80012. Loan 80501.'),
  ]);
  expect(results).toEqual([
    { label: 'Greeley, CO', zipCodes: expect.arrayContaining(['80631', '80634']) },
    { label: 'Brush, CO', zipCodes: ['80723'] },
  ]);
});

it('shows same-MC experience for the correct side only, without assigning any points for financing with that person', () => {
  const needs = referralNeeds({ side: 'buy', loanType: '', zips: [], price: null, note: '' });
  needs.mc = { id: '1', name: 'Demo MC' };
  const result = matchProfile([{ ...routingDeal, mcId: '1' }, { ...routingDeal, side: 'sell', mcId: '1' }], needs, new Date('2026-12-15'));
  expect(result).toMatchObject({ bonus: 0, geography: undefined, noteMatch: { points: 0, topics: [] } });
  expect(result.context).toEqual(['1 previous transaction with Demo MC · this referral’s MC']);
});
