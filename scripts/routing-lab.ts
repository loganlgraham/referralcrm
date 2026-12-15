import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Types } from 'mongoose';
import { VERIFIED_FUB_ACCOUNT_ID } from '../src/lib/intelligence/access-control';
import { AgentRoutingProfile } from '../src/models/agent-routing-profile';
import { Agent } from '../src/models/agent';
import { LenderMC } from '../src/models/lender';
import { IntelligenceAgentLink } from '../src/models/intelligence-link';
import { Payment } from '../src/models/payment';
import { Referral } from '../src/models/referral';

export function prepareLocalRecognizer() {
  if (process.platform !== 'darwin') return '';
  const dir = mkdtempSync(join(tmpdir(), 'referrio-vision-'));
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
  const binary = join(dir, 'vision');
  try {
    execFileSync('swiftc', ['scripts/routing-ocr.swift', '-o', binary], { timeout: 90000 });
    return binary;
  } catch {
    console.warn('Local image recognition unavailable. Text and manual entry are available.');
    return '';
  }
}

// Called only from the disposable survey lab. No real contact info or FUB accounts.
export async function seedRoutingLab(admin: Types.ObjectId, sarah: Types.ObjectId, lender: Types.ObjectId) {
  // Sample roster to exercise exact names, aliases, blanks and unmatched officers.
  const [sampleMc] = await LenderMC.create(['Jessica Taylor', 'Jaime Carreno', 'Shanna Phillips', 'Neb Ayalew', 'Isaiah Guerrero', 'Umed Yatimov']
    .map((name, i) => ({ name, email: 'example-mc-' + i + '@example.com' })));
  const leah = await Agent.create({ name: 'Leah Wells', email: 'sample-agent@example.com', ahaDesignation: 'AHA' });
  for (const [index, id] of [sarah, leah._id].entries()) {
    const fubUserId = 95000 + index;
    await IntelligenceAgentLink.create({
      organization: 'AHA', fubAccountId: VERIFIED_FUB_ACCOUNT_ID, agentId: id, fubUserId,
      audit: [{ at: new Date(), action: 'link', actorId: admin, nextPersonId: fubUserId }],
    });
    // Equivalent histories make the effect of the email note easy to isolate.
    for (let i = 0; i < (index === 0 ? 7 : 6); i++) {
      const date = new Date(Date.now() - (i + 15) * 86400000);
      const ref = await Referral.create({
        borrower: { name: 'Example ' + index + i, email: 'case' + index + i + '@example.com', phone: '720-555-0100' },
        org: 'AHA', ahaBucket: 'AHA', clientType: 'Buyer', lookingInZip: '80202',
        lender, assignedAgent: id, buySideAgent: id, status: 'Closed', buyStatus: 'Closed',
        referralDate: date, loanFileNumber: '880000000' + index + i,
      });
      await Payment.create({ referralId: ref._id, agentId: id, status: 'closed', side: 'buy', closingDate: date, expectedAmountCents: 0 });
    }
  }
  const initial = [
    { id: sarah, detail: 'First-time buyers and condo purchases', bio: 'I work with first-time buyers and condos.' },
    { id: leah._id, detail: 'Septic systems and private wells', bio: '' },
  ];
  for (const { id, detail, bio } of initial) {
    await AgentRoutingProfile.create({
      _id: id, version: 1, bio, facts: [{
        data: { kind: 'strength', side: 'buy', source: bio ? 'bio' : 'admin', detail },
        reviewedBy: admin, reviewedAt: new Date(), reviewedVersion: 1,
      }],
    });
  }
  await Referral.create({
    borrower: { name: 'Casey Morgan', email: 'casey@example.com', phone: '720-555-0129' },
    org: 'AHA', origin: 'admin', ahaBucket: 'AHA', clientType: 'Buyer', lookingInZip: '80013',
    loanType: 'FHA', estPurchasePriceCents: 45000000, lender: sampleMc._id,
    inboundEmail: { channel: 'AHA', messageId: 'routing-example', receivedAt: new Date() },
    notes: [{ authorRole: 'system', authorName: 'Inbound Email Import',
      content: 'Buyer wants an agent who knows septic systems and private wells. Flexible on closing date.' }],
  });
}
