import type { ScheduledReportCadence } from '@/models/scheduled-report';
import { formatPhoneNumber } from '@/utils/formatters';
import { normalizePhoneNumber } from '@/utils/phone-utils';

export type McReportRecipient = { id: string; name: string; email: string };
export type McReportResult = { sent: number; skipped: number; failed: number };
export type McReportSchedule = {
  id: string;
  name: string;
  mcIds: string[];
  includeMetrics: boolean;
  cadence: ScheduledReportCadence;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string;
  lastResult: McReportResult | null;
};

export type McReportReferral = {
  id: string;
  borrower: string;
  borrowerPhone: string | null;
  borrowerEmail: string | null;
  stage: string;
  agent: { name: string; phone: string | null; email: string | null } | null;
  closingDate: Date | null;
  updatedAt: Date | null;
  changed: boolean;
  notes: { content: string; createdAt: Date | null; authorName?: string; authorRole?: string }[];
};

export type McReportMetrics = { newReferrals: number; newContracts: number; closings: number };
export type McReportData = { referrals: McReportReferral[]; metrics: McReportMetrics | null };
export type McReportEmailInput = McReportData & {
  mcName: string;
  now: Date;
  cadence: ScheduledReportCadence | 'one-time';
  since: Date;
};

export function reportPhone(value?: string | null) {
  const digits = typeof value === 'string' ? normalizePhoneNumber(value) : null;
  return digits?.length === 10 ? formatPhoneNumber(digits) : null;
}
