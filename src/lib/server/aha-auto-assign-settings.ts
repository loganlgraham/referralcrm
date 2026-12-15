import { Types } from 'mongoose';
import { storedAccountStatus } from '@/lib/intelligence/access-control';
import { liveFubEnabled } from '@/lib/server/live-fub-handoff';
import { ACCOUNT_OWNER_KEY, AccountOwner } from '@/models/account-owner';
import { User } from '@/models/user';

async function readSetting() {
  const account = await AccountOwner.findOne({ key: ACCOUNT_OWNER_KEY })
    .select('ownerUserId ahaAutoAssign')
    .lean<{
      ownerUserId?: Types.ObjectId;
      ahaAutoAssign?: { enabled?: boolean; changedBy?: Types.ObjectId; changedAt?: Date };
    } | null>();
  if (!account?.ownerUserId) return null;
  const ownerId = String(account.ownerUserId);
  // A new owner must opt in themselves.
  const enabled = account.ahaAutoAssign?.enabled === true && String(account.ahaAutoAssign.changedBy) === ownerId;
  return { ownerId, enabled, changedAt: account.ahaAutoAssign?.changedAt };
}

async function isActiveAdmin(userId: string) {
  const user = await User.collection.findOne<{
    role?: string;
    disabled?: boolean;
    active?: boolean;
    status?: string;
  }>(
    { _id: new Types.ObjectId(userId) },
    { projection: { role: 1, disabled: 1, active: 1, status: 1 } },
  );
  return user?.role === 'admin' && storedAccountStatus(user) === 'active';
}

/** Inbound mail has no user session. Recheck the owner's authority on each lead. */
export async function readAhaAutoAssignOwner(receivedAt?: Date): Promise<string | null> {
  const setting = await readSetting();
  if (!setting?.enabled) return null;
  // Delayed deliveries from before this switch-on remain manual.
  if (receivedAt && !(setting.changedAt && receivedAt >= setting.changedAt)) return null;
  return (await isActiveAdmin(setting.ownerId)) ? setting.ownerId : null;
}

export async function manageAhaAutoAssign(actorId: string, enabled?: boolean) {
  const setting = await readSetting();
  if (setting?.ownerId !== actorId || !(await isActiveAdmin(actorId))) {
    return { error: 'Only the account owner can manage auto-assignment.', status: 403 } as const;
  }

  // Preview deployments can share the production database. Never write from them.
  const production = process.env.VERCEL_ENV === 'production';
  const live = liveFubEnabled();
  if (enabled !== undefined) {
    if (!production) return { error: 'Open referrio.app to change this setting.', status: 403 } as const;
    if (enabled && !live) return { error: 'Follow Up Boss is unavailable.', status: 409 } as const;
    if (enabled !== setting.enabled) {
      const result = await AccountOwner.updateOne(
        { key: ACCOUNT_OWNER_KEY, ownerUserId: actorId, 'ahaAutoAssign.changedAt': setting.changedAt ?? null },
        { $set: { ahaAutoAssign: { enabled, changedBy: actorId, changedAt: new Date() } } },
      );
      if (result.matchedCount !== 1) {
        return { error: 'Settings changed. Refresh and try again.', status: 409 } as const;
      }
    }
  }
  return { enabled: enabled ?? setting.enabled, production, live };
}
