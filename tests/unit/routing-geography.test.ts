/** @jest-environment node */
import type { RecordedClosing } from '@/lib/routing-preview/geography';
import { matchProfile } from '@/lib/routing-preview/match';
import { referralNeeds } from '@/lib/routing-preview/needs';
import type { RoutingFact } from '@/lib/routing-preview/types';

const today = new Date('2026-12-15T20:00:00Z');
const needs = referralNeeds({ side: 'buy', price: null, loanType: '', note: '', zips: ['80013'] });
const area: RoutingFact = { kind: 'coverage', source: 'admin', detail: 'Aurora', side: 'both' };
const screenshot: Extract<RoutingFact, { kind: 'deal' }> = {
  kind: 'deal', source: 'screenshot', date: '2026-05-11', side: 'buy',
  city: 'Aurora', zip: '80013', price: 455000, loan: 'FHA', address: '110 S Main St #7 Aurora CO 80013',
};
const native: RecordedClosing = {
  date: screenshot.date, side: 'buy', zip: '80013', city: 'Aurora', price: 454800,
  address: '110 South Main Street, Unit 7', currentReferral: false,
};

it('awards exactly one location tier from the actual property, regardless of coverage list size', () => {
  expect(matchProfile([], needs, today).bonus).toBe(0);
  expect(matchProfile([], needs, today, [], ['80013']).bonus).toBe(3);
  expect(matchProfile([area, area], needs, today, [], ['80013']).bonus).toBe(3);
  const nearby = { ...native, zip: '80012' };
  expect(matchProfile([area], needs, today, [nearby])).toMatchObject({
    bonus: 9, geography: { points: 9, reason: '1 buyer closing within 10 miles of 80013' },
  });
  expect(matchProfile([], needs, today, [{ ...native, zip: '80202' }]).bonus).toBe(0);
  expect(matchProfile([area], needs, today, [native, nearby])).toMatchObject({
    bonus: 12, geography: { points: 12, reason: '1 buyer closing in 80013' },
  });
  expect(matchProfile([{ ...screenshot, zip: '' }], needs, today).bonus).toBe(12);
  expect(matchProfile([{ ...screenshot, zip: '', address: '' }], needs, today).bonus).toBe(0);
});

it('combines both sources once per property, including the MC and comparable-deal explanation', () => {
  const uploaded = { ...screenshot, mcId: 'm' };
  const second = { ...screenshot, address: '110 S Main St Apt 8, Aurora, CO 80013' };
  const third = { ...native, address: '111 S Main St', date: '2026-10-13' };
  const pair = matchProfile([area, uploaded, second], needs, today, [native]);
  expect(pair.bonus).toBe(12);
  expect(pair.geography).toEqual({
    points: 12, reason: '2 buyer closings in 80013',
    sources: '1 from Referrio · 1 from screenshots · 1 duplicate excluded · Latest May 2026',
  });
  const three = matchProfile([uploaded, second, uploaded], { ...needs, mc: { id: 'm', name: 'Sample MC' }, loan: 'FHA' },
    today, [native, third]);
  expect(three.geography).toMatchObject({ reason: '3 buyer closings in 80013', points: 15 });
  expect(three.bonus).toBe(15);
  expect(three.noteMatch.points).toBe(0);
  expect(three.context).toEqual([expect.stringContaining('1 previous transaction'), expect.stringContaining('2 comparable transactions')]);
  expect(JSON.stringify(three)).not.toContain('Main St');
  expect(matchProfile([uploaded], needs, today, [{ ...native, currentReferral: true }]).bonus).toBe(0);
});

it('withholds a possible repeat when a Referrio sale lacks both street and price', () => {
  const incomplete = { ...native, price: null, address: undefined };
  const second = { ...screenshot, address: '111 Main St' };
  expect(matchProfile([screenshot, screenshot, second], needs, today, [incomplete])).toMatchObject({
    bonus: 12, geography: { reason: '2 buyer closings in 80013', sources: expect.stringContaining('possible repeat excluded') },
  });
});

it('uses same-side evidence from the last 24 months and skips lookalike ZIPs outside 10 miles', () => {
  const seller = { ...native, side: 'sell' as const };
  expect(matchProfile([screenshot], { ...needs, side: 'sell' }, today, [native]).bonus).toBe(0);
  expect(matchProfile([], { ...needs, side: 'sell' }, today, [seller]).geography?.reason).toBe('1 seller closing in 80013');
  expect(matchProfile([{ ...screenshot, date: '2024-12-14' }], needs, today, [
    seller, { ...native, date: '2026-12-16' }, { ...native, zip: '80138' },
  ]).bonus).toBe(0);
  expect(matchProfile([{ ...screenshot, date: '2024-12-15' }], needs, today).bonus).toBe(12);
});

it('uses recency to choose between equally strong ZIPs and never combines ZIPs to reach three', () => {
  const other = { ...native, zip: '80012', date: '2026-06-10' };
  const result = matchProfile([area], { ...needs, zips: ['80013', '80012', '80012'] }, today,
    [native, { ...native, date: '2026-05-12' }, other]);
  expect(result.bonus).toBe(12);
  expect(result.geography?.reason).toBe('1 buyer closing in 80012');
});

it('does not score a comparable sale twice or infer a target ZIP from a city', () => {
  const city = referralNeeds({ side: 'buy', price: 450000, loanType: '', note: 'Looking in Aurora', zips: [] });
  expect(matchProfile([screenshot], city, today)).toMatchObject({ bonus: 0, geography: undefined, noteMatch: { points: 0 } });
  expect(matchProfile([area], city, today).bonus).toBe(3);
});
