/** @jest-environment node */
import { extractRoutingDraft } from '@/lib/server/routing-extraction';
import { routingCoverage } from '@/lib/server/routing-coverage';
import { splitCoverageList } from '@/lib/server/routing-list';
import { matchProfile } from '@/lib/routing-preview/match';
import { referralNeeds } from '@/lib/routing-preview/needs';

const regions = {
  "Northern Colorado": "Fort Collins|Loveland|Windsor|Timnath|Severance|Greeley|Evans|Johnstown|Milliken|Berthoud|Mead|Platteville|LaSalle|Gilcrest|Kersey|Eaton|Ault|Hudson|Keenesburg|Fort Lupton|Firestone|Frederick|Dacono",
  "Boulder and surrounding areas": "Boulder|Longmont|Erie|Lafayette|Louisville|Superior|Broomfield",
  "Denver metro area": "Denver|Aurora|Thornton|Northglenn|Westminster|Federal Heights|Commerce City|Brighton|Henderson|Arvada|Wheat Ridge|Edgewater|Lakewood|Englewood|Sheridan|Littleton|Centennial|Greenwood Village|Cherry Hills Village|Glendale|Foxfield",
  "South Denver and Douglas County": "Highlands Ranch|Lone Tree|Parker|Castle Pines|Castle Rock|Franktown|Sedalia|Larkspur|The Pinery|Louviers|Roxborough Park",
  "Colorado Springs and surrounding areas": "Colorado Springs|Monument|Palmer Lake|Woodmoor|Gleneagle|Black Forest|Falcon|Peyton|Calhan|Ellicott|Ramah",
  "Eastern plains": "Bennett|Strasburg|Byers|Deer Trail|Agate|Limon|Simla|Matheson|Kiowa|Elizabeth|Elbert|Wiggins|Fort Morgan|Brush|Log Lane Village|Weldona|Orchard|Goodrich|Roggen|Hoyt|Prospect Valley|Orchard Valley"
};
const cities = Object.values(regions).flatMap(region => region.split('|'));
const pasted = [
  'here are the cities I feel confident covering. Thanks!',
  ...Object.entries(regions).flatMap(([title, places]) => [
    '### ' + title, ...places.split('|').map(city => '* ' + city),
  ]),
].join('\n\n');

it('handles the full 95-city paste before free-form extraction and preserves cities sharing a ZIP', async () => {
  const output = await extractRoutingDraft({ source: 'admin', text: pasted }, 'Sample Agent');
  expect(cities).toHaveLength(95);
  expect(output.facts).toEqual(cities.slice(0, -1).map(city => ({
    source: 'admin', kind: 'coverage', side: 'both', detail: city === 'LaSalle' ? 'La Salle' : city,
  })));
  expect(output.warnings).toEqual([expect.stringContaining('Orchard Valley')]);
  const coverage = routingCoverage(output.facts);
  expect(coverage).toHaveLength(94);
  const byCity = new Map(coverage.map(area => [area.label, area.zipCodes]));
  expect(byCity.get('Louisville, CO')).toContain('80027');
  expect(byCity.get('Superior, CO')).toContain('80027');
  expect(byCity.get('Weldona, CO')).toContain('80653');
  expect(byCity.get('Goodrich, CO')).toContain('80653');
  expect(byCity.get('Brush, CO')).toContain('80723');
  expect(byCity.get('The Pinery, CO')).toContain('80134');
  expect(byCity.get('La Salle, CO')).toContain('80645');
  expect(byCity.get('Orchard Valley, CO')).toBeUndefined();
  expect(new Set(coverage.flatMap(area => area.zipCodes)).size).toBeGreaterThan(200);
});

it('normalizes escaped Markdown, numbered bullets, Unicode bullets, aliases and plain lists', () => {
  const escaped = pasted.replace(/([*#])/g, '\\$1').replaceAll('\n', '\\\r\n');
  expect(splitCoverageList(escaped, 'admin')).toEqual(splitCoverageList(pasted, 'admin'));
  const input = '### Denver metro area\n* LaSalle\n• La Salle\n1. **Parker**\n- Superior\n+ Edgewater';
  const expected = ['La Salle', 'Parker', 'Superior', 'Edgewater'];
  for (const sample of [input, expected.join('\n')]) {
    expect(splitCoverageList(sample, 'bio').facts.map(row => row.detail)).toEqual(expected);
  }
});

it('respects exclusions, keeps unrelated prose, and counts an overlapping target once for the requested side', async () => {
  const output = await extractRoutingDraft({ source: 'bio', text: [
    '### Buyers', '* Edgewater', '* Lakewood', '### Areas I do not cover', '- Brush',
    '### Other experience', '* I work with first-time buyers.',
  ].join('\n') }, 'Sample Agent');
  expect(output.facts).toEqual([
    { kind: 'coverage', source: 'bio', side: 'buy', detail: 'Edgewater' },
    { kind: 'coverage', source: 'bio', side: 'buy', detail: 'Lakewood' },
    { kind: 'strength', source: 'bio', side: 'buy', detail: 'I work with first-time buyers.' },
  ]);
  const needs = referralNeeds({ note: '', loanType: '', zips: ['80214'], price: null, side: 'buy' });
  expect(matchProfile(output.facts, needs, new Date())).toMatchObject({
    bonus: 3, geography: { points: 3 }, noteMatch: { points: 0 },
  });
  expect(matchProfile(output.facts, { ...needs, side: 'sell' }, new Date()).bonus).toBe(0);
});

it('keeps incomplete names out of the postal index rather than matching a partial city', () => {
  const output = splitCoverageList('### Eastern plains\n* Orchard Valley', 'admin');
  expect(output.facts).toHaveLength(0);
  expect(output.remainder).toBe('');
  expect(output.warnings[0]).toContain('Orchard Valley');
});

it('keeps excluded cities and office ZIPs out of coverage without losing other bulleted notes', () => {
  const list = splitCoverageList([
    'I do not cover these cities', '* Denver', '* Brush', 'Office:', '80014',
    '### Service areas', '* Superior', '### Other experience', '* Down payment programs',
  ].join('\n'), 'admin');
  expect(list.facts.map(fact => fact.detail)).toEqual(['Superior']);
  expect(list.warnings).toEqual([]);
  expect(list.remainder).toBe('Down payment programs');
});
