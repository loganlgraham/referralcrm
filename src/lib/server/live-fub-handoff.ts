import { createHmac } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { getVercelOidcToken } from '@vercel/functions/oidc';

import type { AutomationList, FubEnrollment } from '@/lib/fub/automations';
import { fubAssignmentTags } from '@/lib/fub/fub-send-policy';
import type { FubContactCustomFields } from '@/lib/fub/contact-custom-fields';
import { confirmsBuyerStage, type FubBuyerStage } from '@/lib/fub/buyer-stage';
import { cleanFubIntakeBody } from '@/lib/fub/intake-note';
import { VERIFIED_FUB_ACCOUNT_ID } from '@/lib/intelligence/access-control';
import { trustedIntelligenceUrl } from '@/lib/intelligence/remote';
import {
  MockFubOperationError,
  type MockFubClient,
} from '@/lib/fub/mock-fub-orchestrator';
import { InboundReferralMessage } from '@/models/inbound-referral-message';

export function liveFubEnabled() {
  return (
    process.env.VERCEL_ENV === 'production' &&
    process.env.REFERRIO_FUB_ACCOUNT_ID === VERIFIED_FUB_ACCOUNT_ID &&
    Boolean(
      process.env.REFERRIO_INTEGRATION_SECRET &&
        trustedIntelligenceUrl(process.env.REFERRIO_INTELLIGENCE_URL ?? ''),
    )
  );
}

async function perform<T>(operation: string, input: unknown): Promise<T> {
  const previewRead = operation === 'automation_list' && process.env.VERCEL_ENV === 'preview'
    && process.env.REFERRIO_FUB_ACCOUNT_ID === VERIFIED_FUB_ACCOUNT_ID;
  const origin = trustedIntelligenceUrl(
    process.env.REFERRIO_INTELLIGENCE_URL ?? '',
  );
  const secret = process.env.REFERRIO_INTEGRATION_SECRET;
  if ((!liveFubEnabled() && !previewRead) || !origin || !secret)
    throw new Error('Follow Up Boss is unavailable.');
  const body = JSON.stringify({
    operation,
    input,
    account: VERIFIED_FUB_ACCOUNT_ID,
    organization: 'AHA',
  });
  const time = String(Date.now());
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-referrio-time': time,
    'x-referrio-signature': createHmac('sha256', secret)
      .update('handoff-v1\n' + time + '\n' + body)
      .digest('hex'),
  };
  const oidc = await getVercelOidcToken().catch(() => null);
  if (oidc) headers['x-vercel-trusted-oidc-idp-token'] = oidc;
  const res = await fetch(
    new URL('/api/integration/referrio/handoff', origin),
    {
      method: 'POST',
      headers,
      body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
    },
  );
  const result = await res.json().catch(() => null);
  if (!res.ok || !result) {
    const code = operation === 'automation_list' && res.status === 403
      && result?.code === 'fub_automations_restricted'
      ? 'fub_automations_restricted'
      : 'fub_handoff_incomplete';
    throw new MockFubOperationError(
      result?.uncertain === false ? 'definitive' : 'ambiguous',
      code,
      result?.error ?? 'Follow Up Boss did not confirm the operation.',
      res.ok ? 502 : res.status,
    );
  }
  return result as T;
}
export function readFubAutomations(personId: number, includeChoices: boolean) {
  return perform<AutomationList>('automation_list', { personId, includeChoices });
}

export async function updateFubBuyerStage(personId: number, stage: FubBuyerStage) {
  const receipt = await perform<{ personId: number; stage: string; changed: boolean }>(
    'update_stage', { personId, stage },
  );
  if (receipt.personId !== personId || typeof receipt.changed !== 'boolean' ||
      !confirmsBuyerStage(stage, receipt.stage, receipt.changed)) {
    throw new MockFubOperationError('ambiguous', 'stage_unconfirmed', 'Follow Up Boss could not confirm the buyer stage.');
  }
  return receipt;
}

export function startFubAutomation(personId: number, automationId: number, previousId: number) {
  return perform<{ personId: number; enrollment: FubEnrollment }>('automation_start', { personId, automationId, previousId });
}

export async function getFubAgentChoices() {
  const result = await perform<{ users: Array<{ id: number; name: string }> }>(
    'agent_choices',
    {},
  );
  return result.users;
}

export function createLiveFubClient(fubUserId: number): MockFubClient {
  let nextNoteAt = 0;
  return {
    updateContact: async (input) => {
      const result = await perform<{ personId: number; assignedUserId: number; tags?: string[]; customFields: FubContactCustomFields }>('update_contact', input);
      const requiredTags = input.intakeRoute === 'AHA_OOS'
        ? [...fubAssignmentTags(input.route), ...(input.mcTag ? [input.mcTag] : [])]
        : input.route === 'AGIT' ? ['AGIT'] : [];
      if (result.personId !== input.personId || result.assignedUserId !== (input.transferToUserId ?? input.expectedOwnerId)
        || requiredTags.some(tag => !result.tags?.includes(tag))
        || Object.entries(input.customFields).some(([key, value]) => result.customFields?.[key as keyof FubContactCustomFields] !== value)) {
        throw new MockFubOperationError('ambiguous', 'update_unconfirmed', 'Check the customer in FUB. The update could not be confirmed.');
      }
    },
    resolveCustomer: async (input) => {
      const result = await perform<{ personId: number; created: boolean; source?: string }>('resolve_customer', { ...input, fubUserId });
      const expectedSource = input.earlyRoute && input.earlyRoute !== 'AHA' ? 'Referrio' : input.leadSource;
      if (!Number.isSafeInteger(result.personId) || result.personId <= 0 || typeof result.created !== 'boolean') {
        throw new MockFubOperationError('ambiguous', 'customer_unconfirmed', 'Check the FUB record. The customer ID could not be confirmed.');
      }
      if (expectedSource && result.created && result.source !== expectedSource) {
        throw new MockFubOperationError('ambiguous', 'fub_source_unconfirmed', `The customer may have been created, but Follow Up Boss did not confirm ${expectedSource} as the lead source. Check the FUB contact before retrying.`);
      }
      return result;
    },
    assignAgent: async (input) => {
      const result = await perform<{ previousUserId: number | null; assignedUserId: number; tags?: string[]; assignedLenderId?: number | null; assignmentPreserved?: boolean }>('assign_agent', input);
      if (input.preserveExistingAssignment && result.assignmentPreserved === true) {
        if (!Number.isSafeInteger(result.assignedUserId) || result.assignedUserId <= 0 || result.previousUserId !== result.assignedUserId)
          throw new MockFubOperationError('ambiguous', 'fub_assignment_unconfirmed', 'Follow Up Boss did not confirm the current agent. Check the contact before retrying.');
        return result;
      }
      if (result.assignedUserId !== input.fubUserId) {
        throw new MockFubOperationError('ambiguous', 'fub_assignment_unconfirmed', 'Check the FUB agent before continuing.');
      }
      if (input.tags?.some((tag) => !result.tags?.includes(tag))) {
        throw new MockFubOperationError('definitive', 'fub_tags_unconfirmed', 'Follow Up Boss did not confirm the referral tag. Retry the send.');
      }
      if (input.assignedLenderId && result.assignedLenderId !== input.assignedLenderId) {
        throw new MockFubOperationError('definitive', 'fub_lender_unconfirmed', 'Follow Up Boss did not confirm Logan Graham as lender. Retry the send.');
      }
      return result;
    },
    populateFields: async (input) => {
      const result = await perform<{ populated: string[]; preserved: string[]; tags?: string[]; customFields?: FubContactCustomFields }>('populate_fields', input);
      if (input.customFields && Object.entries(input.customFields).some(([key, value]) =>
        result.customFields?.[key as keyof FubContactCustomFields] !== value,
      )) {
        throw new MockFubOperationError('definitive', 'fub_custom_fields_unconfirmed', 'Follow Up Boss did not confirm the mortgage consultant or out-of-state agent fields. Retry the send.');
      }
      if (input.tags?.some(tag => !result.tags?.includes(tag))) {
        throw new MockFubOperationError('definitive', 'fub_tags_unconfirmed', 'Follow Up Boss did not confirm the mortgage consultant tag. Retry the send.');
      }
      return result;
    },
    addNote: async (input) => {
      // FUB timestamps notes to the second. Avoid ties so the summary stays newest.
      const wait = nextNoteAt - Date.now();
      if (wait > 0) await delay(wait);
      const result = await perform<{ created: boolean }>('add_note', input);
      nextNoteAt = Date.now() + 1100;
      return result;
    },
  };
}

type Original = {
  referralId?: unknown;
  text?: string;
  html?: string;
  fields?: Array<{ label: string; value: string }>;
};

// Pre-archive imports have only a receiving ID. Resend may no longer have the
// message, but a manual push can still use the referral saved in Referrio.
async function readLegacyEmail(messageId: string): Promise<Original | null> {
  try {
    const res = await fetch(
      'https://api.resend.com/emails/receiving/' +
        encodeURIComponent(messageId),
      {
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return null;
    const payload = await res.json();
    const email = payload.data ?? payload;
    if (email.id !== messageId) return null;
    return {
      text: typeof email.text === 'string' ? email.text : undefined,
      html: typeof email.html === 'string' ? email.html : undefined,
    };
  } catch {
    return null;
  }
}

export async function readIntakeForHandoff(messageId: string, referralId: string, mode: 'automatic' | 'manual') {
  const archived = await InboundReferralMessage.findById(messageId).lean<Original | null>();
  // Automatic sends must prove ownership before creating a contact. A manual
  // send may look up an older message only when there is no archive at all.
  if (archived && String(archived.referralId) !== referralId) {
    // A replay of a pre-archive delivery can reserve a different referral ID.
    if (mode === 'manual') return null;
    throw new Error('The original email does not match this referral.');
  }
  if (!archived && mode === 'automatic') throw new Error('The original email is missing.');
  const original = archived ?? await readLegacyEmail(messageId);
  if (!original) return null;
  const body = cleanFubIntakeBody(original.text ?? '') || cleanFubIntakeBody(original.html ?? '');
  if (mode === 'manual' && !body && !original.fields?.length) return null;
  const fields = Object.fromEntries(
    (original.fields ?? []).map(({ label, value }) => [label, value]),
  );
  if (!original.fields?.length) {
    for (const line of body.split('\n')) {
      const match = /^\s*([^:]{1,100}):\s*(.+)$/.exec(line);
      if (match) fields[match[1]] = match[2];
    }
  }
  return { fields, note: body };
}
