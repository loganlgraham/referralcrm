import { normalizeReferralStatus, REFERRAL_TIMELINE_OPTIONS } from '@/constants/referrals';
import type { FubReferralRoute } from '@/lib/referral-routing';
import { formatCurrencyWhole, formatPhoneNumber } from '@/utils/formatters';

export type AgentFubMapping = {
  agentId: string;
  fubUserId: number;
  auditedFubUserId: number | null;
};

export type VerifiedAgentMapping =
  | { state: 'ready'; fubUserId: number }
  | { state: 'missing' }
  | { state: 'ambiguous' };

export const AHA_OOS_FUB_ASSIGNEE = 'Kristen Truong';
export const AHA_OOS_FUB_TAG = 'OOS Referral';
export const AFC_LEAD_FUB_TAG = 'AFCLead';
// Verified in AHA account 1846967076: Logan's American Financing Lender user.
export const AFC_FUB_LENDER_ID = 6;
export const LOGAN_FUB_BROKER_ID = 2;
export const KRISTEN_FUB_BROKER_ID = 3;

export function fubAssignmentTags(route: FubReferralRoute): string[] {
  switch (route) {
    case 'AHA': return [AFC_LEAD_FUB_TAG];
    case 'AHA_OOS': return [AHA_OOS_FUB_TAG, AFC_LEAD_FUB_TAG];
    case 'AGIT': return [AHA_OOS_FUB_TAG, AFC_LEAD_FUB_TAG, 'AGIT'];
    default: {
      const exhaustive: never = route;
      throw new Error(`Unsupported FUB assignment: ${exhaustive}`);
    }
  }
}

export function shouldStartFubAudit(route: FubReferralRoute, status: string): boolean {
  const stage = normalizeReferralStatus(status);
  return route === 'AHA' && (stage === 'New Lead' || stage === 'Paired' ||
    stage === 'In Communication' || stage === 'Active Lead');
}

/** Resolve the coordinator in the verified account; never fall back to the paired agent. */
export function resolveOosFubMapping(users: readonly { id: number; name: string }[]): VerifiedAgentMapping {
  const matches = users.filter((user) =>
    user.name.trim().replace(/\s+/g, ' ').toLowerCase() === AHA_OOS_FUB_ASSIGNEE.toLowerCase()
    && Number.isSafeInteger(user.id) && user.id > 0,
  );
  if (matches.length === 0) return { state: 'missing' };
  if (matches.length !== 1) return { state: 'ambiguous' };
  return { state: 'ready', fubUserId: matches[0].id };
}

export type IntakeFieldSource = {
  source?: string | null;
  loanFileNumber?: string | null;
  lookingInZip?: string | null;
  lookingInZips?: readonly string[] | null;
  borrowerCurrentAddress?: string | null;
  loanType?: string | null;
  stageOnTransfer?: string | null;
};

export type MockFubNoteInput = {
  key: string;
  label: string;
  body: string;
  referralUrl?: string;
};

export function resolveVerifiedAgentMapping(
  links: readonly AgentFubMapping[],
  selectedAgentId: string,
): VerifiedAgentMapping {
  const selected = links.filter(
    (link) =>
      link.agentId === selectedAgentId &&
      Number.isSafeInteger(link.fubUserId) &&
      link.fubUserId > 0 &&
      link.auditedFubUserId === link.fubUserId,
  );
  if (selected.length === 0) return { state: 'missing' };
  if (selected.length > 1) return { state: 'ambiguous' };

  const fubUserId = selected[0].fubUserId;
  const claimedByAnotherAgent = links.some(
    (link) =>
      link.agentId !== selectedAgentId &&
      link.fubUserId === fubUserId &&
      link.auditedFubUserId === link.fubUserId,
  );
  return claimedByAnotherAgent
    ? { state: 'ambiguous' }
    : { state: 'ready', fubUserId };
}

function addNonEmpty(
  target: Record<string, string>,
  key: string,
  value: string | null | undefined,
): void {
  const normalized = value?.trim();
  if (normalized) target[key] = normalized;
}

export function buildFubIntakeFields(
  source: IntakeFieldSource,
): Record<string, string> {
  const fields: Record<string, string> = {};
  addNonEmpty(fields, 'referrioSource', source.source);
  addNonEmpty(fields, 'referrioLoanFileNumber', source.loanFileNumber);
  addNonEmpty(fields, 'referrioLookingInZip', source.lookingInZip);
  addNonEmpty(
    fields,
    'referrioLookingInZips',
    source.lookingInZips?.map((zip) => zip.trim()).filter(Boolean).join(', '),
  );
  addNonEmpty(
    fields,
    'referrioBorrowerCurrentAddress',
    source.borrowerCurrentAddress,
  );
  addNonEmpty(fields, 'referrioLoanType', source.loanType);
  addNonEmpty(fields, 'referrioStageOnTransfer', source.stageOnTransfer);
  return fields;
}

export function mergeEmptyFubFields(
  existing: Readonly<Record<string, string | null | undefined>>,
  incoming: Readonly<Record<string, string>>,
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries(existing)) {
    if (typeof value === 'string') merged[key] = value;
  }
  for (const [key, value] of Object.entries(incoming)) {
    if (!merged[key]?.trim()) merged[key] = value;
  }
  return merged;
}

const intakeSummaryLabels: Readonly<Record<string, string>> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  borrowerEmail: 'Borrower Email',
  borrowerPhone: 'Borrower Phone',
  clientType: 'Client Type',
  timeline: 'Timeline',
  referrioSource: 'Source',
  endorser: 'Endorser',
  mortgageConsultant: 'Mortgage Consultant',
  propertyAddress: 'Property Address',
  propertyCity: 'Property City',
  propertyState: 'Property State',
  propertyPostalCode: 'Property Postal Code',
  estimatedPurchasePrice: 'Estimated Purchase Price',
  preApprovalAmount: 'Pre-Approval Amount',
  referrioLoanFileNumber: 'Loan File Number',
  referrioLookingInZip: 'Looking in Zip',
  referrioBorrowerCurrentAddress: 'Borrower Current Address',
  referrioLoanType: 'Loan Type',
  referrioStageOnTransfer: 'Stage on Transfer',
  initialNotes: 'Initial Notes',
};

function formatIntakeSummaryValue(key: string, value: string): string {
  if (value.toLowerCase() === 'n/a') return 'N/A';
  if (key === 'timeline') {
    return REFERRAL_TIMELINE_OPTIONS.find(option => option.value === value)?.label ?? value;
  }
  if (key === 'borrowerPhone') {
    const digits = value.replace(/\D/g, '');
    return formatPhoneNumber(digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : value);
  }
  if (key === 'estimatedPurchasePrice' || key === 'preApprovalAmount') {
    const dollars = Number(value.replace(/[$,]/g, ''));
    return Number.isFinite(dollars) ? formatCurrencyWhole(dollars * 100) : value;
  }
  return value;
}

export function buildFubIntakeSummary(input: {
  referralId: string;
  customerName: string;
  selectedAgentName: string;
  selectionSource: 'auto' | 'manual';
  fields: Readonly<Record<string, string>>;
}): MockFubNoteInput {
  const fields = { ...input.fields };
  fields.referrioLookingInZip = Array.from(new Set(
    [fields.referrioLookingInZip, fields.referrioLookingInZips]
      .filter(Boolean).flatMap(value => value.split(/[,\s]+/)).filter(Boolean),
  )).join(', ');
  delete fields.referrioLookingInZips;
  delete fields.agent;

  // Keep Source and Endorser together regardless of the payload's field order.
  const orderedKeys = [
    ...Object.keys(intakeSummaryLabels),
    ...Object.keys(fields).filter(key => !(key in intakeSummaryLabels)),
  ];
  const fieldLines = orderedKeys.flatMap(key => {
    const value = fields[key]?.trim();
    if (!value) return [];
    const label = intakeSummaryLabels[key] ?? key.replace(/^referrio/, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ').replace(/\b[a-z]/g, letter => letter.toUpperCase());
    return [`${label}: ${formatIntakeSummaryValue(key, value)}`];
  }).join('\n');
  return {
    key: `referrio-aha-intake:${input.referralId}`,
    label: 'Referrio AHA intake summary',
    referralUrl: `https://referrio.app/referrals/${input.referralId}`,
    body: [
      `Customer: ${input.customerName}`,
      input.selectedAgentName.trim() && `Assigned Agent: ${input.selectedAgentName.trim()}`,
      fieldLines,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}
