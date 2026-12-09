import { NextRequest } from 'next/server';

import { GET } from '@/app/api/cron/closing-tasks/route';
import { connectMongo } from '@/lib/mongoose';
import { reconcileScheduledClosingTasks } from '@/lib/server/closing-task-reconciler';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      json: async () => body,
    }),
  },
}));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/server/closing-task-reconciler', () => ({ reconcileScheduledClosingTasks: jest.fn() }));

const mockedConnectMongo = jest.mocked(connectMongo);
const mockedReconcile = jest.mocked(reconcileScheduledClosingTasks);
const originalSecret = process.env.CRON_SECRET;
const request = (authorization: string | null = 'Bearer cron-test-secret') => ({
  headers: { get: (name: string) => name === 'authorization' ? authorization : null },
}) as NextRequest;

describe('closing task reconciliation cron', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CRON_SECRET = 'cron-test-secret';
    mockedConnectMongo.mockResolvedValue(undefined);
    mockedReconcile.mockResolvedValue({ processed: 12, failed: 0 });
  });

  afterAll(() => {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  });

  it('requires a configured secret before connecting to the database', async () => {
    delete process.env.CRON_SECRET;
    expect((await GET(request())).status).toBe(503);
    expect(mockedConnectMongo).not.toHaveBeenCalled();
    expect(mockedReconcile).not.toHaveBeenCalled();
  });

  it.each([null, 'Bearer wrong-secret', 'cron-test-secret'])('rejects invalid authorization %s', async (authorization) => {
    expect((await GET(request(authorization))).status).toBe(401);
    expect(mockedConnectMongo).not.toHaveBeenCalled();
    expect(mockedReconcile).not.toHaveBeenCalled();
  });

  it('connects before reconciling and reports the batch outcome', async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      timestamp: expect.any(String),
      processed: 12,
      failed: 0,
    });
    expect(mockedReconcile).toHaveBeenCalledTimes(1);
    expect(mockedConnectMongo.mock.invocationCallOrder[0]).toBeLessThan(mockedReconcile.mock.invocationCallOrder[0]);
  });

  it('exposes partial failures in the report', async () => {
    mockedReconcile.mockResolvedValue({ processed: 10, failed: 2 });
    const response = await GET(request());
    expect(await response.json()).toEqual(expect.objectContaining({ success: false, processed: 10, failed: 2 }));
  });

  it('returns an error and does not run the batch when the database is unavailable', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedConnectMongo.mockRejectedValueOnce(new Error('Database unavailable'));
    try {
      expect((await GET(request())).status).toBe(500);
      expect(mockedReconcile).not.toHaveBeenCalled();
    } finally {
      errorLog.mockRestore();
    }
  });

  it('returns an error when loading the batch fails', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedReconcile.mockRejectedValueOnce(new Error('Query failed'));
    try {
      const response = await GET(request());
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Closing task reconciliation failed' });
    } finally {
      errorLog.mockRestore();
    }
  });
});
