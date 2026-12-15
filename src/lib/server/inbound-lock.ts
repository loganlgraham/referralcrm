import { createHash, randomUUID } from 'node:crypto';
import { Schema, model, models } from 'mongoose';

// Referrals cannot have a unique email index: admins can explicitly accept two
// transfers. Serialize the lookup and insert across webhook workers instead.
const lockSchema = new Schema({
  _id: String,
  owner: String,
  expiresAt: { type: Date, expires: 0 },
}, { versionKey: false });
const InboundLock = models.InboundLock || model('InboundLock', lockSchema);

export async function acquireInboundLock(address: string) {
  const _id = createHash('sha256').update(address.trim().toLowerCase()).digest('hex');
  const owner = randomUUID();
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await InboundLock.updateOne(
        { _id, expiresAt: { $lte: new Date() } },
        { $set: { owner, expiresAt: new Date(Date.now() + 120_000) } },
        { upsert: true },
      );
    } catch (error) {
      // An unexpired lock fails the upsert on _id. The webhook can retry
      // later if a different worker is still busy or was interrupted.
      if ((error as { code?: number }).code !== 11000) throw error;
      await new Promise(resolve => setTimeout(resolve, 150));
      continue;
    }
    return () => InboundLock.deleteOne({ _id, owner });
  }
  throw new Error('Another import is in progress. Please retry.');
}
