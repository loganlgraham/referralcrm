/** @jest-environment node */

import { ObjectId, type MongoClient } from 'mongodb';
import { authOptions } from '@/lib/auth-config';
import { connectMongo } from '@/lib/mongoose';

jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/models/user', () => ({ User: {} }));
jest.mock('@/lib/server/agent-activity', () => ({ recordAgentLoginEvent: jest.fn() }));
jest.mock('next-auth/providers/email', () => ({ __esModule: true, default: jest.fn(() => ({ id: 'email' })) }));

const connect = jest.mocked(connectMongo);
const adapter = authOptions.adapter!;
let callsDuringImport = 0;

beforeAll(async () => {
  // Include thenable assimilation microtasks, which made the previous adapter eager.
  await new Promise<void>(resolve => setImmediate(resolve));
  callsDuringImport = connect.mock.calls.length;
});

beforeEach(() => connect.mockReset());

function useClient(client: MongoClient) {
  connect.mockResolvedValue({ connection: { getClient: () => client } } as never);
}

function clientWithUser(name: string) {
  const state = { closed: false };
  const findOne = jest.fn(async () => {
    if (state.closed) throw new Error('Old client is closed');
    return { _id: new ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa'), email: 'fixture@example.test', emailVerified: null, name };
  });
  const client = { db: () => ({ collection: () => ({ findOne }) }) } as unknown as MongoClient;
  return { client, state, findOne };
}

it('loads the real auth adapter without starting a database connection', () => {
  expect(callsDuringImport).toBe(0);
});

it('retries the shared connection on the next operation after a transient failure', async () => {
  connect.mockRejectedValueOnce(new Error('Temporary connection failure'));
  await expect(adapter.getUserByEmail!('fixture@example.test')).rejects.toThrow('Temporary connection failure');
  useClient(clientWithUser('Recovered').client);
  await expect(adapter.getUserByEmail!('fixture@example.test')).resolves.toMatchObject({ name: 'Recovered' });
  expect(connect).toHaveBeenCalledTimes(2);
});

it('uses the replacement client after Mongoose recovery closes the original', async () => {
  const old = clientWithUser('Original');
  useClient(old.client);
  await expect(adapter.getUserByEmail!('fixture@example.test')).resolves.toMatchObject({ name: 'Original' });
  old.state.closed = true;
  const replacement = clientWithUser('Replacement');
  useClient(replacement.client);
  await expect(adapter.getUserByEmail!('fixture@example.test')).resolves.toMatchObject({ name: 'Replacement' });
  expect(old.findOne).toHaveBeenCalledTimes(1);
  expect(replacement.findOne).toHaveBeenCalledTimes(1);
});

it('returns a MongoDB 6 verification-token document exactly once', async () => {
  const token = { identifier: 'fixture@example.test', token: 'fixture-token', expires: new Date('2026-12-31T00:00:00Z') };
  const findOneAndDelete = jest.fn()
    .mockResolvedValueOnce({ _id: new ObjectId(), ...token })
    .mockResolvedValueOnce(null);
  const collection = jest.fn(() => ({ findOneAndDelete }));
  useClient({ db: () => ({ collection }) } as unknown as MongoClient);
  const query = { identifier: token.identifier, token: token.token };
  await expect(adapter.useVerificationToken!(query)).resolves.toEqual(token);
  await expect(adapter.useVerificationToken!(query)).resolves.toBeNull();
  expect(collection).toHaveBeenCalledWith('verification_tokens');
  expect(findOneAndDelete).toHaveBeenNthCalledWith(1, query);
});
