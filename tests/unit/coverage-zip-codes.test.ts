/** @jest-environment node */
import { NextRequest } from 'next/server';
import { lookup } from 'zipcodes';

import { POST } from '@/app/api/coverage/zip-codes/route';
import { expandZipCodesBy25Miles, inferZipCodesFromLocation } from '@/utils/location';

function request(description: string) {
  return POST(new NextRequest('https://example.org/api/coverage/zip-codes', {
    method: 'POST',
    body: JSON.stringify({ description }),
  }));
}

function completion(content: string, finish = 'stop') {
  return Response.json({ choices: [{ finish_reason: finish, message: { content } }] });
}

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, OPENAI_API_KEY: 'test-key' });
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected AI request'));
});

afterEach(() => jest.restoreAllMocks());

it('keeps all nearby ZIPs, orders by distance and excludes unverified and out-of-range ZIPs', async () => {
  const zips = await expandZipCodesBy25Miles([' 80202 ', '80202', '00000', 'not-a-zip']);
  expect(zips.slice(0, 4)).toEqual(['80202', '80256', '80266', '80259']);
  expect(zips.length).toBeGreaterThan(50);
  expect(new Set(zips).size).toBe(zips.length);
  // 80304 is 24.93 miles away. 80520 is 25.30 miles away, but zipcodes.radius rounds to 25.
  expect(zips).toContain('80304');
  for (const bad of ['80520', '80653', '80657', '00000']) expect(zips).not.toContain(bad);
  expect(zips.every(zip => /^\d{5}$/.test(zip) && lookup(zip))).toBe(true);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('keeps all origins first and avoids matching other ZIPs with missing coordinates', async () => {
  const zips = await expandZipCodesBy25Miles(['80202', '02108', '34001']);
  expect(zips.slice(0, 3)).toEqual(['80202', '02108', '34001']);
  expect(zips).toEqual(expect.arrayContaining(['80203', '02114']));
  expect(await expandZipCodesBy25Miles(['34001'])).toEqual(['34001']);
  expect(await expandZipCodesBy25Miles(['123', '00000'])).toEqual([]);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('keeps exact postal coverage separate from nearby search results without a model key', async () => {
  delete process.env.OPENAI_API_KEY;
  const response = await request('ZIP codes: 02108-1122, 02108, 80202');
  expect(response.status).toBe(200);
  const { zipCodes, locations } = await response.json();
  expect(zipCodes).toEqual(expect.arrayContaining(['02108', '02114', '80202', '80203']));
  expect(locations).toEqual([
    { label: 'Boston, MA', zipCodes: ['02108'] },
    { label: 'Denver, CO', zipCodes: ['80202'] },
  ]);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('resolves exact city and state ZIPs completely, including the last previously truncated Boulder ZIP', async () => {
  const zips = await inferZipCodesFromLocation('Boulder, Colorado');
  expect(zips).toContain('80329');
  const { locations, zipCodes } = await (await request('boulder co')).json();
  expect(locations).toEqual([{ label: 'Boulder, CO', zipCodes: zips }]);
  expect(zipCodes.length).toBeGreaterThan(zips.length);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('uses one structured model call for a free-text area, retaining only verified ZIPs under each label', async () => {
  jest.mocked(global.fetch).mockResolvedValueOnce(completion(JSON.stringify({
    locations: [
      { label: 'Denver, CO', zipCodes: ['80202', '80202', '00000', '02108', '80653'] },
      { label: 'Travis County, TX', zipCodes: ['78701', '80202'] },
    ],
  })));
  const response = await request('Downtown Denver and Travis County');
  expect(response.status).toBe(200);
  const { locations, zipCodes } = await response.json();
  expect(locations).toEqual([
    { label: 'Denver, CO', zipCodes: ['80202'] },
    { label: 'Travis County, TX', zipCodes: ['78701'] },
  ]);
  expect(zipCodes).toEqual(expect.arrayContaining(['80202', '78701', '80203']));
  expect(zipCodes).not.toContain('80653');
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const body = JSON.parse(String(jest.mocked(global.fetch).mock.calls[0][1]?.body));
  expect(body.response_format.json_schema.schema.properties.locations.items.required).toEqual(['label', 'zipCodes']);
});

it('does not cache or return partial lists when generation runs out of tokens', async () => {
  jest.mocked(global.fetch)
    .mockResolvedValueOnce(completion('80202, 8020', 'length'))
    .mockResolvedValueOnce(completion('80202, 80203, 80203, 00000'))
    .mockResolvedValueOnce(completion('{"locations":[]}', 'length'));
  const description = 'Downtown neighborhoods near Denver';
  expect(await inferZipCodesFromLocation(description)).toEqual([]);
  expect(await inferZipCodesFromLocation(description)).toEqual(['80202', '80203']);
  expect((await request(description)).status).toBe(502);
});
