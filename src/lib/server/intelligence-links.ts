import { Types } from 'mongoose';
import { IntelligenceAccess, IntelligenceAgentLink, IntelligenceLink } from '@/models/intelligence-link';
import { setAgentLink, setCustomerLink, type AgentLink, type CustomerLink, type LinkRepository } from '@/lib/intelligence/links';
import type { IntelligenceOrg } from '@/lib/intelligence/panel';
import { VERIFIED_FUB_ACCOUNT_ID, VERIFIED_FUB_ORGANIZATION } from '@/lib/intelligence/access-control';
import { queueFubBuyerStage } from '@/lib/server/fub-stage-sync';

export async function readCustomerLink(input: {
  organization: IntelligenceOrg;
  fubAccountId: string;
  referralId: string;
  participantKey: string;
}): Promise<CustomerLink | null> {
  const doc = await IntelligenceLink.findOne({
    organization: input.organization,
    fubAccountId: input.fubAccountId,
    referralId: new Types.ObjectId(input.referralId),
    participantKey: input.participantKey,
  }).lean<{
    _id: Types.ObjectId;
    fubPersonId: number | null;
    audit?: CustomerLink['audit'];
    stageSyncDueAt?: Date;
    stageSyncLeaseUntil?: Date;
    stageSyncAttempts?: number;
    stageSyncSharedContact?: boolean;
    stageSyncConfirmed?: { stage: string; at: Date };
  } | null>();
  if (!doc) return null;
  let stageSync: CustomerLink['stageSync'];
  if (doc.stageSyncDueAt) {
    stageSync = { state: doc.stageSyncAttempts && !doc.stageSyncLeaseUntil ? 'retry' : 'pending' };
  } else if (doc.stageSyncSharedContact) {
    stageSync = { state: 'shared' };
  } else if (doc.stageSyncConfirmed?.at && Date.now() - doc.stageSyncConfirmed.at.getTime() < 5 * 60_000) {
    stageSync = { state: 'confirmed', stage: doc.stageSyncConfirmed.stage, at: doc.stageSyncConfirmed.at.toISOString() };
  }
  return {
    stageSync,
    id: String(doc._id),
    organization: input.organization,
    fubAccountId: input.fubAccountId,
    referralId: input.referralId,
    participantKey: input.participantKey,
    fubPersonId: doc.fubPersonId,
    audit: (doc.audit ?? []).map((entry) => {
      const at = new Date(entry.at).toISOString();
      return entry.actorId === null ? { ...entry, at } : { ...entry, actorId: String(entry.actorId), at };
    }),
  };
}

export async function writeCustomerLink(input: {
  organization: IntelligenceOrg;
  fubAccountId: string;
  referralId: string;
  participantKey: unknown;
  personId: unknown;
  actorId: string;
  at: string;
}): Promise<{ ok: true; link: CustomerLink } | { ok: false; reason: 'participant' | 'person' | 'actor' }> {
  const existing = typeof input.participantKey === 'string'
    ? await readCustomerLink({
      organization: input.organization,
      fubAccountId: input.fubAccountId,
      referralId: input.referralId,
      participantKey: input.participantKey,
    })
    : null;
  const memory = memoryFrom(existing);
  const result = setCustomerLink(memory, input);
  if (!result.ok) return result;
  const changed = existing?.fubPersonId !== result.link.fubPersonId;
  await IntelligenceLink.findOneAndUpdate(
    {
      organization: input.organization,
      fubAccountId: input.fubAccountId,
      referralId: new Types.ObjectId(input.referralId),
      participantKey: result.link.participantKey,
    },
    {
      ...(changed ? { $unset: {
        stageSyncDueAt: 1, stageSyncLeaseUntil: 1, stageSyncVersion: 1, stageSyncAttempts: 1,
        stageSyncConfirmed: 1, stageSyncSharedContact: 1,
      } } : {}),
      $set: { fubPersonId: result.link.fubPersonId, audit: result.link.audit.map((entry) => ({ ...entry, at: new Date(entry.at), actorId: entry.actorId === null ? null : new Types.ObjectId(entry.actorId) })) },
    },
    { upsert: true, new: true },
  );
  if (result.link.fubPersonId && result.link.participantKey === 'borrower' &&
      input.organization === VERIFIED_FUB_ORGANIZATION && input.fubAccountId === VERIFIED_FUB_ACCOUNT_ID) {
    await queueFubBuyerStage(input.referralId, result.link.fubPersonId);
  }
  return result;
}

export async function readAgentLink(input: {
  organization: IntelligenceOrg;
  fubAccountId: string;
  agentId: string;
}): Promise<AgentLink | null> {
  if (!Types.ObjectId.isValid(input.agentId)) return null;
  const doc = await IntelligenceAgentLink.findOne({
    organization: input.organization,
    fubAccountId: input.fubAccountId,
    agentId: new Types.ObjectId(input.agentId),
  }).lean<{ _id: Types.ObjectId; fubUserId: number; audit?: AgentLink['audit'] } | null>();
  if (!doc) return null;
  return {
    id: String(doc._id),
    organization: input.organization,
    fubAccountId: input.fubAccountId,
    agentId: input.agentId,
    fubUserId: doc.fubUserId,
    audit: doc.audit ?? [],
  };
}

export async function writeAgentLink(input: {
  organization: IntelligenceOrg;
  fubAccountId: string;
  agentId: string;
  fubUserId: unknown;
  actorId: string;
  at: string;
}): Promise<{ ok: true; link: AgentLink } | { ok: false; reason: 'user' | 'actor' | 'agent' }> {
  const existing = await readAgentLink(input);
  let current = existing;
  const result = setAgentLink({
    findCustomer: () => null,
    saveCustomer: () => undefined,
    listCustomers: () => [],
    findAgent: () => current,
    saveAgent: (link) => {
      current = link;
    },
  }, input);
  if (!result.ok) return result;
  await IntelligenceAgentLink.findOneAndUpdate(
    {
      organization: input.organization,
      fubAccountId: input.fubAccountId,
      agentId: new Types.ObjectId(input.agentId),
    },
    {
      $set: {
        fubUserId: result.link.fubUserId,
        audit: result.link.audit.map((entry) => ({ ...entry, at: new Date(entry.at), actorId: new Types.ObjectId(entry.actorId) })),
      },
    },
    { upsert: true, new: true },
  );
  return result;
}

export async function readAccessGrant(input: {
  organization: IntelligenceOrg;
  fubAccountId: string;
  userId: string;
}): Promise<{ organization: IntelligenceOrg; fubAccountId: string; userId: string; revokedAt: string | null } | null> {
  if (!Types.ObjectId.isValid(input.userId)) return null;
  const doc = await IntelligenceAccess.findOne({
    organization: input.organization,
    fubAccountId: input.fubAccountId,
    userId: new Types.ObjectId(input.userId),
  }).lean<{ userId: Types.ObjectId; revokedAt?: Date | null } | null>();
  if (!doc) return null;
  return {
    organization: input.organization,
    fubAccountId: input.fubAccountId,
    userId: input.userId,
    revokedAt: doc.revokedAt ? new Date(doc.revokedAt).toISOString() : null,
  };
}

function memoryFrom(existing: CustomerLink | null): LinkRepository {
  let current = existing;
  return {
    findCustomer() {
      return current;
    },
    saveCustomer(link) {
      current = link;
    },
    listCustomers() {
      return current ? [current] : [];
    },
    findAgent() {
      return null;
    },
    saveAgent() {
      return undefined;
    },
  };
}
