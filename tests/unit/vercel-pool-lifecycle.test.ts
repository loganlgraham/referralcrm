/** @jest-environment node */

import { EventEmitter } from 'node:events';

const contextKey = Symbol.for('@vercel/request-context');
const globals = globalThis as unknown as Record<symbol, unknown>;
const previousContext = globals[contextKey];
const previousEnv = process.env;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-01T00:00:00Z'));
  process.env = { ...previousEnv, VERCEL_URL: 'fixture.example.test', VERCEL_REGION: 'iad1' };
});

afterEach(() => {
  jest.useRealTimers();
  process.env = previousEnv;
  if (previousContext === undefined) delete globals[contextKey];
  else globals[contextKey] = previousContext;
});

it('lets an old warm instance drain idle sockets using the current request deadline', async () => {
  const waitUntil = jest.fn();
  let pool!: EventEmitter;
  jest.isolateModules(() => {
    const { attachDatabasePool } = require('@vercel/functions/db-connections') as typeof import('@vercel/functions');
    pool = Object.assign(new EventEmitter(), { options: { maxIdleTimeMS: 10_000 } });
    attachDatabasePool(pool);
  });
  jest.setSystemTime(new Date('2026-12-01T01:00:00Z'));
  globals[contextKey] = { get: () => ({ waitUntil, deadline: Date.now() + 60_000 }) };
  pool.emit('connectionCheckedOut');
  expect(waitUntil).toHaveBeenCalledTimes(1);
  let drained = false;
  const waiting = waitUntil.mock.calls[0][0] as Promise<void>;
  void waiting.then(() => { drained = true; });
  await jest.advanceTimersByTimeAsync(10_000);
  expect(drained).toBe(false);
  await jest.advanceTimersByTimeAsync(100);
  expect(drained).toBe(true);
});
