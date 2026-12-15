'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useSWRConfig } from 'swr';

import { ReferralHeader } from '@/components/referrals/referral-header';
import { fubReferralRoute, routingAgent } from '@/lib/referral-routing';
import { IntelligencePanel } from '@/components/referrals/intelligence-panel';
import { ReferralNotes } from '@/components/referrals/referral-notes';
import { ReferralTimeline } from '@/components/referrals/referral-timeline';
import type { Contact } from '@/components/referrals/contact-assignment';
import {
  REFERRAL_STATUSES,
  REFERRAL_TIMELINE_OPTIONS,
  REFERRAL_TIMELINE_VALUES,
  getLostReasonLabel,
  type ReferralStatus
} from '@/constants/referrals';
import { ReferralDeals } from '@/components/referrals/referral-deals';
import { StatusChanger } from '@/components/referrals/status-changer';
import { AgentActivityCard } from '@/components/referrals/agent-activity-card';
import { AgentDealsCard, type DealStageExtras } from '@/components/referrals/agent-deals-card';
import { AgentContextRail, AgentDetailHeader } from '@/components/referrals/agent-referral-detail';
import {
  collectUnderContractDeal,
  editDealDetails,
  submitUnderContractDeal
} from '@/components/referrals/deal-details-toast';
import type { DealStatus } from '@/constants/deals';
import { getReferralDealsVisibility } from '@/components/referrals/deal-visibility';
import { getLatestDealReferralStatuses } from '@/lib/latest-deal-referral-status';
import type { ReferralPayment } from '@/types/referral-payment';
import { formatDateMST } from '@/utils/formatters';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { inputFieldClasses } from '@/components/ui/input';
import { RailCard, RailFactList, railTextButtonClasses } from '@/components/referrals/referral-rail';
import { PreApprovalField } from '@/components/referrals/pre-approval-field';
import { collectIntakeDetails } from '@/components/referrals/intake-details-toast';
import {
  formatCurrencyInputDisplay,
  sanitizeCurrencyInput,
  type DetailDraft,
  type ReferralClientType,
  type TransferStage
} from '@/components/referrals/referral-detail-draft';

type ReferralSource = string;

interface ReferralContact {
  _id?: string | null;
  id?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  ahaDesignation?: 'AHA' | 'AHA_OOS' | 'AGIT' | null;
}

interface ReferralDetailNote {
  id: string;
  authorName: string;
  authorRole: string;
  content: string;
  createdAt: string;
  hiddenFromAgent?: boolean;
  hiddenFromMc?: boolean;
  emailedTargets?: ('agent' | 'mc' | 'admin')[];
  pinned?: boolean;
  pinnedAt?: string | null;
}

interface ReferralDetail {
  _id: string;
  createdAt: string;
  referralDate?: string | null;
  loanFileNumber: string;
  source?: ReferralSource | null;
  endorser?: string | null;
  clientType?: ReferralClientType | null;
  lookingInZip?: string | null;
  lookingInZips?: string[] | null;
  borrowerCurrentAddress?: string | null;
  stageOnTransfer?: string | null;
  loanType?: string | null;
  borrower: {
    firstName?: string;
    lastName?: string;
    name: string;
    email: string;
    phone: string;
  };
  status: ReferralStatus;
  buyStatus?: ReferralStatus | null;
  sellStatus?: ReferralStatus | null;
  viewerAssignedSide?: 'buy' | 'sell' | null;
  preApprovalAmountCents?: number;
  estPurchasePriceCents?: number;
  referralFeeDueCents?: number;
  commissionBasisPoints?: number;
  referralFeeBasisPoints?: number;
  dealSide?: 'buy' | 'sell';
  propertyAddress?: string;
  propertyCity?: string | null;
  propertyState?: string | null;
  propertyPostalCode?: string | null;
  assignedAgent?: ReferralContact | null;
  buySideAgent?: ReferralContact | null;
  sellSideAgent?: ReferralContact | null;
  lender?: ReferralContact | null;
  payments?: ReferralPayment[];
  notes?: ReferralDetailNote[];
  statusLastUpdated?: string | null;
  daysInStatus?: number;
  viewerRole?: string;
  inboundEmail?: { messageId?: string; channel?: 'AHA' | 'AHA_OOS' | null; routeHint?: string };
  ahaBucket?: 'AHA' | 'AHA_OOS' | '' | null;
  org?: string;
  origin?: 'agent' | 'mc' | 'admin' | null;
  timeline?: 'asap' | '1-3_months' | '3-6_months' | '6-12_months' | '12+_months' | 'not_specified';
  adminContacts?: { name?: string | null; email?: string | null }[];
  audit?: {
    field?: string | null;
    newValue?: unknown;
    timestamp?: string | null;
  }[];
  [key: string]: unknown;
}

interface ReferralDetailClientProps {
  referral: ReferralDetail;
  viewerRole: string;
  notes: ReferralDetailNote[];
  referralId: string;
  prevReferralId?: string | null;
  nextReferralId?: string | null;
  listParams?: string;
}


interface FinancialState {
  status: ReferralStatus;
  preApprovalAmountCents: number;
  contractPriceCents?: number;
  referralFeeDueCents: number;
  commissionBasisPoints?: number;
  referralFeeBasisPoints?: number;
  propertyAddress?: string;
  propertyCity?: string;
  propertyState?: string;
  propertyPostalCode?: string;
  dealSide?: 'buy' | 'sell';
}

const DETAIL_FIELD_KEYS: (keyof DetailDraft)[] = [
  'borrowerFirstName',
  'borrowerLastName',
  'borrowerEmail',
  'borrowerPhone',
  'loanFileNumber',
  'source',
  'endorser',
  'clientType',
  'lookingInZip',
  'borrowerCurrentAddress',
  'stageOnTransfer',
  'loanType',
  'preApprovalAmount',
  'timeline',
  'referralDate',
];

const ensureString = (value: unknown) => (typeof value === 'string' ? value : '');

const normalizeSource = (value: unknown): ReferralSource =>
  typeof value === 'string' ? value.trim() : '';

const normalizeClientType = (value: unknown): ReferralClientType => {
  if (value === 'Seller' || value === 'Both') {
    return value;
  }
  return 'Buyer';
};

const normalizeStageOnTransfer = (value: unknown): TransferStage => {
  if (value === 'Pre-approved' || value === 'Pre-approval TBD') {
    return value as TransferStage;
  }

  if (value === 'Pre-Approval') {
    return 'Pre-approved';
  }

  if (value === 'Pre-Approval TBD') {
    return 'Pre-approval TBD';
  }

  return 'Pre-approval TBD';
};

const parseZipList = (value: string): string[] =>
  Array.from(
    new Set(
      value
        .split(/[,\s]+/)
        .map((zip) => zip.trim())
        .filter((zip) => /^\d{5}$/u.test(zip))
    )
  );

const formatZipList = (values: string[]): string => values.join(', ');

const splitBorrowerName = (fullName: string): { firstName: string; lastName: string } => {
  const parts = fullName.trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: '', lastName: '' };
  }
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
};

const centsToCurrencyInput = (value?: number | null) => {
  if (!value) {
    return '';
  }
  const amount = value / 100;
  return Number.isInteger(amount) ? amount.toString() : amount.toFixed(2);
};

// Convert ISO date string to datetime-local format (YYYY-MM-DDTHH:mm)
const isoToDateTimeLocal = (isoString?: string | null): string => {
  if (!isoString) {
    return '';
  }
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    // Get local date components
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  } catch {
    return '';
  }
};

// Convert datetime-local format (YYYY-MM-DDTHH:mm) to ISO string
const dateTimeLocalToISO = (dateTimeLocal: string): string => {
  if (!dateTimeLocal) {
    return '';
  }
  try {
    // Parse the datetime-local string and create a Date object in local timezone
    const [datePart, timePart] = dateTimeLocal.split('T');
    if (!datePart || !timePart) {
      return '';
    }
    const [year, month, day] = datePart.split('-').map(Number);
    const [hours, minutes] = timePart.split(':').map(Number);
    
    // Create date in local timezone
    const localDate = new Date(year, month - 1, day, hours, minutes);
    return localDate.toISOString();
  } catch {
    return '';
  }
};

const createDetailDraft = (referral: ReferralDetail): DetailDraft => {
  const fallbackBorrowerNameParts = splitBorrowerName(ensureString(referral?.borrower?.name));

  return {
    borrowerFirstName: ensureString(referral?.borrower?.firstName) || fallbackBorrowerNameParts.firstName,
    borrowerLastName: ensureString(referral?.borrower?.lastName) || fallbackBorrowerNameParts.lastName,
    borrowerEmail: ensureString(referral?.borrower?.email),
    borrowerPhone: ensureString(referral?.borrower?.phone),
    loanFileNumber: ensureString(referral?.loanFileNumber),
    source: normalizeSource(referral?.source),
    endorser: ensureString(referral?.endorser),
    clientType: normalizeClientType(referral?.clientType),
    lookingInZip: (() => {
      const values = Array.isArray(referral?.lookingInZips)
        ? referral.lookingInZips.filter((zip): zip is string => typeof zip === 'string' && zip.trim().length > 0)
        : [];
      if (values.length > 0) {
        return formatZipList(values.map((zip) => zip.trim()));
      }
      return ensureString(referral?.lookingInZip);
    })(),
    borrowerCurrentAddress: ensureString(referral?.borrowerCurrentAddress),
    stageOnTransfer: normalizeStageOnTransfer(referral?.stageOnTransfer),
    loanType: ensureString(referral?.loanType),
    preApprovalAmount: sanitizeCurrencyInput(centsToCurrencyInput(referral?.preApprovalAmountCents)),
    timeline: (referral?.timeline && REFERRAL_TIMELINE_VALUES.includes(referral.timeline as any))
      ? (referral.timeline as DetailDraft['timeline'])
      : 'not_specified',
    referralDate: isoToDateTimeLocal(referral?.referralDate ?? null),
  };
};

const normalizeDetailDraft = (draft: DetailDraft): DetailDraft => ({
  borrowerFirstName: draft.borrowerFirstName.trim(),
  borrowerLastName: draft.borrowerLastName.trim(),
  borrowerEmail: draft.borrowerEmail.trim(),
  borrowerPhone: draft.borrowerPhone.trim(),
  loanFileNumber: draft.loanFileNumber.trim(),
  source: draft.source.trim(),
  endorser: draft.endorser.trim(),
  clientType: draft.clientType,
  lookingInZip: formatZipList(parseZipList(draft.lookingInZip)),
  borrowerCurrentAddress: draft.borrowerCurrentAddress.trim(),
  stageOnTransfer: normalizeStageOnTransfer(draft.stageOnTransfer),
  loanType: draft.loanType.trim(),
  preApprovalAmount: sanitizeCurrencyInput(draft.preApprovalAmount),
  timeline: draft.timeline,
  referralDate: draft.referralDate.trim(),
});

const formatFullAddress = (
  street?: string | null,
  city?: string | null,
  state?: string | null,
  postal?: string | null
) => {
  const trimmedStreet = street?.trim();
  const trimmedCity = city?.trim();
  const trimmedState = state?.trim();
  const trimmedPostal = postal?.trim();

  const localityParts: string[] = [];
  if (trimmedCity) {
    localityParts.push(trimmedCity);
  }
  const statePostal = [trimmedState, trimmedPostal].filter((part) => part && part.length > 0).join(' ');
  if (statePostal) {
    localityParts.push(statePostal);
  }

  return [trimmedStreet, localityParts.join(', ')].filter((part) => part && part.length > 0).join(', ');
};

export function ReferralDetailClient({ referral: initialReferral, viewerRole, notes, referralId, prevReferralId, nextReferralId, listParams }: ReferralDetailClientProps) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [isPending, startTransition] = useTransition();
  const activityFeedKey = `/api/referrals/${referralId}/activities`;
  const refreshClosingTasks = useCallback(() => {
    // Deal saves reconcile tasks server-side; refresh their independent SWR cache.
    void mutate((key: unknown) =>
      typeof key === 'string' && key.startsWith('/api/admin/tasks') &&
      (!key.includes('referralId=') || key.includes(`referralId=${referralId}`))
    );
  }, [mutate, referralId]);
  const [referral, setReferral] = useState<ReferralDetail>(initialReferral);
  const origin = referral.origin ?? initialReferral.origin ?? null;
  const isAgentOrigin = origin === 'agent';
  const [fubRevision, setFubRevision] = useState(0);
  const fubAgent = routingAgent(referral);
  const canViewSourceAndEndorser = viewerRole === 'admin';
  const canEditSourceAndEndorser = canViewSourceAndEndorser && !isAgentOrigin;
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [detailsDraft, setDetailsDraft] = useState<DetailDraft>(() => createDetailDraft(initialReferral));
  const [savingDetails, setSavingDetails] = useState(false);
  const [buySideAgentContact, setBuySideAgentContact] = useState<Contact | null>(() =>
    initialReferral.buySideAgent
      ? {
          id: initialReferral.buySideAgent._id ?? initialReferral.buySideAgent.id ?? null,
          name: initialReferral.buySideAgent.name ?? null,
          email: initialReferral.buySideAgent.email ?? null,
          phone: initialReferral.buySideAgent.phone ?? null,
        }
      : null
  );
  const [sellSideAgentContact, setSellSideAgentContact] = useState<Contact | null>(() =>
    initialReferral.sellSideAgent
      ? {
          id: initialReferral.sellSideAgent._id ?? initialReferral.sellSideAgent.id ?? null,
          name: initialReferral.sellSideAgent.name ?? null,
          email: initialReferral.sellSideAgent.email ?? null,
          phone: initialReferral.sellSideAgent.phone ?? null,
        }
      : null
  );
  const [mcContact, setMcContact] = useState<Contact | null>(() =>
    initialReferral.lender
      ? {
          id: initialReferral.lender._id ?? initialReferral.lender.id ?? null,
          name: initialReferral.lender.name ?? null,
          email: initialReferral.lender.email ?? null,
          phone: initialReferral.lender.phone ?? null,
        }
      : null
  );
  const handleBuySideAgentContactChange = (contact: Contact | null) => {
    setBuySideAgentContact(contact);
    setReferral((previous) => {
      const nextBuySideAgent = contact
        ? {
            _id: contact.id ?? undefined,
            id: contact.id ?? undefined,
            name: contact.name ?? undefined,
            email: contact.email ?? undefined,
            phone: contact.phone ?? undefined,
            ahaDesignation: contact.ahaDesignation ?? null,
          }
        : null;

      const nextReferral: ReferralDetail = {
        ...previous,
        agentSelectionSource: 'manual',
        buySideAgent: nextBuySideAgent,
        assignedAgent: nextBuySideAgent ?? previous.sellSideAgent ?? previous.assignedAgent ?? null,
      };

      return nextReferral;
    });
    void mutate(activityFeedKey);
  };

  const handleSellSideAgentContactChange = (contact: Contact | null) => {
    setSellSideAgentContact(contact);
    setReferral((previous) => {
      const nextSellSideAgent = contact
        ? {
            _id: contact.id ?? undefined,
            id: contact.id ?? undefined,
            name: contact.name ?? undefined,
            email: contact.email ?? undefined,
            phone: contact.phone ?? undefined,
            ahaDesignation: contact.ahaDesignation ?? null,
          }
        : null;

      const nextReferral: ReferralDetail = {
        ...previous,
        agentSelectionSource: 'manual',
        sellSideAgent: nextSellSideAgent,
        assignedAgent: previous.buySideAgent ?? nextSellSideAgent ?? previous.assignedAgent ?? null,
      };

      return nextReferral;
    });
    void mutate(activityFeedKey);
  };

  const mapReferralContact = (contact: ReferralContact | null | undefined): Contact | null => {
    if (!contact) return null;
    return {
      id: contact._id ?? contact.id ?? null,
      name: contact.name ?? null,
      email: contact.email ?? null,
      phone: contact.phone ?? null,
    };
  };

  const hasSideAssignments = Boolean(
    buySideAgentContact ||
      sellSideAgentContact ||
      referral.buySideAgent ||
      referral.sellSideAgent
  );

  const handleMcContactChange = (contact: Contact | null) => {
    setMcContact(contact);
    router.refresh();
    void mutate(activityFeedKey);
  };
  const initialPropertyState = initialReferral.propertyState
    ? String(initialReferral.propertyState).toUpperCase()
    : undefined;
  const [financials, setFinancials] = useState<FinancialState>({
    status: initialReferral.status,
    preApprovalAmountCents: initialReferral.preApprovalAmountCents ?? 0,
    contractPriceCents: initialReferral.estPurchasePriceCents ?? undefined,
    referralFeeDueCents: initialReferral.referralFeeDueCents ?? 0,
    commissionBasisPoints: initialReferral.commissionBasisPoints ?? undefined,
    referralFeeBasisPoints: initialReferral.referralFeeBasisPoints ?? undefined,
    propertyAddress: initialReferral.propertyAddress ?? undefined,
    propertyCity: initialReferral.propertyCity ?? undefined,
    propertyState: initialPropertyState,
    propertyPostalCode: initialReferral.propertyPostalCode ?? undefined,
    dealSide:
      initialReferral.dealSide === 'sell' || initialReferral.dealSide === 'buy'
        ? initialReferral.dealSide
        : 'buy',
  });
  const primarySide = useMemo<'buy' | 'sell'>(() => {
    if (financials.dealSide === 'sell') {
      return 'sell';
    }
    if (financials.dealSide === 'buy') {
      if (buySideAgentContact || referral.buySideAgent) {
        return 'buy';
      }
      if (!buySideAgentContact && !referral.buySideAgent && (sellSideAgentContact || referral.sellSideAgent)) {
        return 'sell';
      }
      return 'buy';
    }
    if (referral.dealSide === 'sell') {
      return 'sell';
    }
    if (referral.dealSide === 'buy') {
      return 'buy';
    }
    if (referral.clientType === 'Seller') {
      return 'sell';
    }
    if (referral.clientType === 'Buyer') {
      return 'buy';
    }
    if (!buySideAgentContact && !referral.buySideAgent && (sellSideAgentContact || referral.sellSideAgent)) {
      return 'sell';
    }
    return 'buy';
  }, [
    buySideAgentContact,
    financials.dealSide,
    referral.buySideAgent,
    referral.clientType,
    referral.dealSide,
    referral.sellSideAgent,
    sellSideAgentContact,
  ]);

  const primaryAgentContact = useMemo(() => {
    const buyContact = buySideAgentContact ?? mapReferralContact(referral.buySideAgent);
    const sellContact = sellSideAgentContact ?? mapReferralContact(referral.sellSideAgent);
    const preferred = primarySide === 'sell' ? sellContact : buyContact;
    if (preferred) {
      return preferred;
    }
    const alternate = primarySide === 'sell' ? buyContact : sellContact;
    if (alternate) {
      return alternate;
    }
    if (!hasSideAssignments) {
      return mapReferralContact(referral.assignedAgent);
    }
    return null;
  }, [
    buySideAgentContact,
    hasSideAssignments,
    primarySide,
    referral.assignedAgent,
    referral.buySideAgent,
    referral.sellSideAgent,
    sellSideAgentContact,
  ]);
  const viewerSide: 'buy' | 'sell' = referral.viewerAssignedSide ?? primarySide;
  const otherSide: 'buy' | 'sell' = viewerSide === 'sell' ? 'buy' : 'sell';
  const otherSideAgentContact = useMemo(() => {
    if (referral.clientType !== 'Both') {
      return null;
    }
    const buyContact = buySideAgentContact ?? mapReferralContact(referral.buySideAgent);
    const sellContact = sellSideAgentContact ?? mapReferralContact(referral.sellSideAgent);
    const otherContact = otherSide === 'sell' ? sellContact : buyContact;
    const viewerContact = otherSide === 'sell' ? buyContact : sellContact;
    if (!otherContact) {
      return null;
    }
    if (otherContact.id && viewerContact?.id && otherContact.id === viewerContact.id) {
      return null;
    }
    return otherContact;
  }, [
    buySideAgentContact,
    otherSide,
    referral.buySideAgent,
    referral.clientType,
    referral.sellSideAgent,
    sellSideAgentContact,
  ]);
  const handleDealCreated = useCallback((deal: ReferralPayment) => {
    if (!deal?._id) {
      return;
    }

    setReferral((previous) => {
      const existingPayments = Array.isArray(previous.payments) ? previous.payments : [];
      if (existingPayments.some((payment) => payment._id === deal._id)) {
        return previous;
      }

      return {
        ...previous,
        payments: [deal, ...existingPayments],
      };
    });
    void mutate(activityFeedKey);
    refreshClosingTasks();
  }, [activityFeedKey, mutate, refreshClosingTasks]);
  const handleDealUpdated = useCallback((
    deal: ReferralPayment,
    snapshot?: { referralStatus?: ReferralStatus | null; referralStatusLastUpdated?: string | null }
  ) => {
    if (!deal?._id) {
      return;
    }

    let nextStatusForHeader: ReferralStatus | undefined;

    setReferral((previous) => {
      const existingPayments = Array.isArray(previous.payments) ? previous.payments : [];
      const updatedPayments = existingPayments.map((payment) =>
        payment._id === deal._id ? { ...payment, ...deal } : payment
      );

      const nextStatus =
        snapshot?.referralStatus && snapshot.referralStatus !== previous.status
          ? snapshot.referralStatus
          : previous.status;
      nextStatusForHeader = nextStatus;

      return {
        ...previous,
        payments: updatedPayments,
        status: nextStatus,
        statusLastUpdated:
          snapshot?.referralStatusLastUpdated !== undefined
            ? snapshot.referralStatusLastUpdated
            : previous.statusLastUpdated,
      };
    });

    // Keep financials.status in sync: header uses it for pipeline status; stale financials + header
    // onFinancialsChange previously caused a status ping-pong with referral.status after deal updates.
    if (nextStatusForHeader !== undefined) {
      setFinancials((f) => {
        if (f.status === nextStatusForHeader) {
          return f;
        }
        return { ...f, status: nextStatusForHeader! };
      });
    }
    void mutate(activityFeedKey);
    refreshClosingTasks();
  }, [activityFeedKey, mutate, refreshClosingTasks]);

  const handleDealDeleted = useCallback((id: string) => {
    if (!id) return;
    setReferral((previous) => {
      const existingPayments = Array.isArray(previous.payments) ? previous.payments : [];
      return {
        ...previous,
        payments: existingPayments.filter((payment) => payment._id !== id),
      };
    });
    refreshClosingTasks();
  }, [refreshClosingTasks]);
  const [deleting, setDeleting] = useState(false);

  const handleAgentStatusChanged = useCallback(
    (next: ReferralStatus, payload?: Record<string, unknown>) => {
      const statusLastUpdated =
        typeof payload?.statusLastUpdated === 'string' ? payload.statusLastUpdated : new Date().toISOString();
      const daysInStatus = typeof payload?.daysInStatus === 'number' ? payload.daysInStatus : 0;

      const aggregate =
        typeof payload?.status === 'string' ? (payload.status as ReferralStatus) : next;
      setFinancials((previous) =>
        previous.status === aggregate ? previous : { ...previous, status: aggregate }
      );
      setReferral((previous) => ({
        ...previous,
        status: aggregate,
        buyStatus: viewerSide === 'buy' ? next : previous.buyStatus,
        sellStatus: viewerSide === 'sell' ? next : previous.sellStatus,
        statusLastUpdated,
        daysInStatus,
      }));
      void mutate(activityFeedKey);
    },
    [activityFeedKey, mutate, viewerSide]
  );

  /** Adding a deal is the same flow as picking Under Contract: collect the deal, then move the status. */
  const handleAgentAddDeal = useCallback(async () => {
    const saved = await collectUnderContractDeal({
      defaultSide: viewerSide === 'sell' ? 'sell' : 'buy',
      isAgentOrigin,
      onSubmit: (result) => submitUnderContractDeal(referralId, result, 'referral_detail')
    });
    if (!saved) {
      return;
    }
    handleAgentStatusChanged('Under Contract');
    router.refresh();
    toast.success('Deal saved and referral moved to Under Contract');
  }, [handleAgentStatusChanged, isAgentOrigin, referralId, router, viewerSide]);

  const handleAgentDealStage = useCallback(
    async (
      deal: ReferralPayment,
      nextStatus: DealStatus,
      extras: DealStageExtras = {}
    ): Promise<boolean> => {
      try {
        const response = await fetch('/api/payments', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: deal._id, status: nextStatus, ...extras }),
        });

        if (!response.ok) {
          toast.error('Unable to update deal stage');
          return false;
        }

        const patchResult = (await response.json()) as {
          status?: DealStatus;
          closingDate?: string | null;
          referralStatus?: ReferralStatus | null;
          referralStatusLastUpdated?: string | null;
        };

        handleDealUpdated(
          {
            ...deal,
            status: patchResult.status ?? nextStatus,
            closingDate: patchResult.closingDate ?? extras.closingDate ?? deal.closingDate ?? null,
            usedAfc: extras.usedAfc ?? deal.usedAfc,
            terminatedReason:
              nextStatus === 'terminated' ? extras.terminatedReason ?? null : deal.terminatedReason,
            updatedAt: new Date().toISOString(),
          },
          {
            referralStatus: patchResult.referralStatus,
            referralStatusLastUpdated: patchResult.referralStatusLastUpdated,
          }
        );
        if (nextStatus !== 'closed') toast.success('Deal stage updated');
        return true;
      } catch (error) {
        console.error(error);
        toast.error('Something went wrong while updating the deal');
        return false;
      }
    },
    [handleDealUpdated]
  );

  /** The toast owns the save so a failed PATCH keeps the entered values on screen. */
  const handleAgentDealEdit = useCallback(
    async (deal: ReferralPayment) => {
      await editDealDetails({
        deal,
        isAgentOrigin,
        onSubmit: async (payload) => {
          const response = await fetch('/api/payments', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: deal._id, ...payload }),
          });

          if (!response.ok) {
            throw new Error('Unable to update deal');
          }

          const patchResult = (await response.json()) as {
            status?: DealStatus;
            expectedAmountCents?: number;
            netReferralFeePaidCents?: number;
            closingDate?: string | null;
            referralStatus?: ReferralStatus | null;
            referralStatusLastUpdated?: string | null;
          };

          handleDealUpdated(
            {
              ...deal,
              ...payload,
              expectedAmountCents: patchResult.expectedAmountCents ?? payload.expectedAmountCents,
              netReferralFeePaidCents:
                patchResult.netReferralFeePaidCents ?? deal.netReferralFeePaidCents,
              closingDate: patchResult.closingDate ?? payload.closingDate,
              status: patchResult.status ?? deal.status,
              updatedAt: new Date().toISOString(),
            },
            {
              referralStatus: patchResult.referralStatus,
              referralStatusLastUpdated: patchResult.referralStatusLastUpdated,
            }
          );
          toast.success('Deal updated');
        },
      });
    },
    [handleDealUpdated, isAgentOrigin]
  );

  const normalizedDetailDraft = useMemo(() => normalizeDetailDraft(detailsDraft), [detailsDraft]);
  const normalizedCurrentDetails = useMemo(
    () => normalizeDetailDraft(createDetailDraft(referral)),
    [
      referral.borrower?.firstName,
      referral.borrower?.lastName,
      referral.borrower?.email,
      referral.borrower?.phone,
      referral.loanFileNumber,
      referral.source,
      referral.endorser,
      referral.clientType,
      referral.lookingInZip,
      referral.lookingInZips,
      referral.borrowerCurrentAddress,
      referral.stageOnTransfer,
      referral.loanType,
      referral.preApprovalAmountCents,
      referral.timeline,
      referral.referralDate,
    ]
  );
  const detailsChanged = useMemo(
    () => {
      const standardFieldsChanged = DETAIL_FIELD_KEYS.some((field) => normalizedDetailDraft[field] !== normalizedCurrentDetails[field]);
      const referralDateChanged = viewerRole === 'admin' && normalizedDetailDraft.referralDate !== normalizedCurrentDetails.referralDate;
      return standardFieldsChanged || referralDateChanged;
    },
    [normalizedDetailDraft, normalizedCurrentDetails, viewerRole]
  );

  const lookingInZipDisplay = useMemo(() => {
    const values = Array.isArray(referral.lookingInZips)
      ? referral.lookingInZips.filter((zip) => typeof zip === 'string' && zip.trim().length > 0)
      : [];
    if (values.length > 0) {
      return values.join(', ');
    }
    return referral.lookingInZip ?? '';
  }, [referral.lookingInZips, referral.lookingInZip]);

  const canDelete = viewerRole === 'admin' && referral.origin === 'admin';
  const canEditDetails = viewerRole !== 'viewer';
  const canEditBorrowerContact =
    viewerRole === 'admin' || viewerRole === 'manager' || (viewerRole === 'agent' && isAgentOrigin);

  useEffect(() => {
    setReferral(initialReferral);
  }, [initialReferral]);

  useEffect(() => {
    if (!isEditingDetails) {
      setDetailsDraft(createDetailDraft(referral));
    }
  }, [
    isEditingDetails,
    referral.borrower?.firstName,
    referral.borrower?.lastName,
    referral.borrower?.email,
    referral.borrower?.phone,
    referral.loanFileNumber,
    referral.source,
    referral.endorser,
    referral.clientType,
    referral.lookingInZip,
    referral.lookingInZips,
    referral.borrowerCurrentAddress,
    referral.stageOnTransfer,
    referral.timeline,
    referral.referralDate,
  ]);

  useEffect(() => {
    setFinancials((previous) => {
      const nextReferralFeeDue =
        referral.referralFeeDueCents != null ? referral.referralFeeDueCents : previous.referralFeeDueCents ?? 0;
      const nextPreApproval =
        referral.preApprovalAmountCents != null
          ? referral.preApprovalAmountCents
          : previous.preApprovalAmountCents ?? 0;
      const nextContractPrice =
        referral.estPurchasePriceCents != null
          ? referral.estPurchasePriceCents
          : previous.contractPriceCents;
      const nextCommission =
        referral.commissionBasisPoints != null
          ? referral.commissionBasisPoints
          : previous.commissionBasisPoints;
      const nextReferralFeeBasis =
        referral.referralFeeBasisPoints != null
          ? referral.referralFeeBasisPoints
          : previous.referralFeeBasisPoints;
      const nextDealSide =
        referral.dealSide === 'sell' || referral.dealSide === 'buy'
          ? referral.dealSide
          : previous.dealSide ?? 'buy';
      const nextPropertyAddress =
        referral.propertyAddress !== undefined
          ? referral.propertyAddress ?? undefined
          : previous.propertyAddress;
      const nextPropertyCity =
        referral.propertyCity !== undefined ? referral.propertyCity ?? undefined : previous.propertyCity;
      const nextPropertyState = referral.propertyState
        ? String(referral.propertyState).toUpperCase()
        : previous.propertyState;
      const nextPropertyPostal =
        referral.propertyPostalCode !== undefined
          ? referral.propertyPostalCode ?? undefined
          : previous.propertyPostalCode;

      if (
        previous.status === referral.status &&
        previous.preApprovalAmountCents === nextPreApproval &&
        previous.contractPriceCents === nextContractPrice &&
        previous.referralFeeDueCents === nextReferralFeeDue &&
        previous.commissionBasisPoints === nextCommission &&
        previous.referralFeeBasisPoints === nextReferralFeeBasis &&
        previous.propertyAddress === nextPropertyAddress &&
        previous.propertyCity === nextPropertyCity &&
        previous.propertyState === nextPropertyState &&
        previous.propertyPostalCode === nextPropertyPostal &&
        previous.dealSide === nextDealSide
      ) {
        return previous;
      }

      return {
        status: referral.status,
        preApprovalAmountCents: nextPreApproval,
        contractPriceCents: nextContractPrice,
        referralFeeDueCents: nextReferralFeeDue,
        commissionBasisPoints: nextCommission,
        referralFeeBasisPoints: nextReferralFeeBasis,
        propertyAddress: nextPropertyAddress,
        propertyCity: nextPropertyCity,
        propertyState: nextPropertyState,
        propertyPostalCode: nextPropertyPostal,
        dealSide: nextDealSide,
      };
    });
  }, [
    referral.status,
    referral.preApprovalAmountCents,
    referral.estPurchasePriceCents,
    referral.referralFeeDueCents,
    referral.commissionBasisPoints,
    referral.referralFeeBasisPoints,
    referral.propertyAddress,
    referral.propertyCity,
    referral.propertyState,
    referral.propertyPostalCode,
    referral.dealSide,
  ]);

  useEffect(() => {
    setBuySideAgentContact(mapReferralContact(referral.buySideAgent));
  }, [referral.buySideAgent]);

  useEffect(() => {
    setSellSideAgentContact(mapReferralContact(referral.sellSideAgent));
  }, [referral.sellSideAgent]);

  useEffect(() => {
    setMcContact(
      referral.lender
        ? {
            id: referral.lender._id ?? referral.lender.id ?? null,
            name: referral.lender.name ?? null,
            email: referral.lender.email ?? null,
            phone: referral.lender.phone ?? null,
          }
        : null
    );
  }, [referral.lender]);

  const handleDetailInputChange =
    <K extends keyof DetailDraft>(field: K) =>
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const { value } = event.target;
      setDetailsDraft((previous) => ({ ...previous, [field]: value as DetailDraft[K] }));
    };

  const handlePreApprovalChange = (event: ChangeEvent<HTMLInputElement>) => {
    const sanitized = sanitizeCurrencyInput(event.target.value);
    setDetailsDraft((previous) => ({ ...previous, preApprovalAmount: sanitized }));
  };

  const startEditingDetails = () => {
    setDetailsDraft(createDetailDraft(referral));
    setIsEditingDetails(true);
  };

  const cancelEditingDetails = () => {
    setDetailsDraft(createDetailDraft(referral));
    setIsEditingDetails(false);
    setSavingDetails(false);
  };

  const handleDeleteReferral = async () => {
    if (deleting) {
      return;
    }

    const confirmed = window.confirm(
      'Delete this referral and all associated deals? This action cannot be undone.'
    );

    if (!confirmed) {
      return;
    }

    setDeleting(true);
    try {
      const response = await fetch(`/api/referrals/${referralId}`, { method: 'DELETE' });
      if (!response.ok) {
        throw new Error('Unable to delete referral');
      }
      toast.success('Referral deleted');
      router.replace('/referrals');
      router.refresh();
      void mutate('/api/referrals?summary=true');
      void mutate('/api/referrals?leaderboard=true');
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Unable to delete referral');
    } finally {
      setDeleting(false);
    }
  };

  /** Shared by the inline details form and the intake toast; `true` means the caller can close its editor. */
  const saveDetails = async (draft: DetailDraft): Promise<boolean> => {
    const normalizedDraft = normalizeDetailDraft(draft);
    const normalizedCurrent = normalizedCurrentDetails;
    const hasExistingPreApproval = Boolean(normalizedCurrent.preApprovalAmount);
    let preApprovalAmountValue: number | undefined;

    const standardFieldsChanged = DETAIL_FIELD_KEYS.some((field) => normalizedDraft[field] !== normalizedCurrent[field]);
    const borrowerFieldsChanged =
      normalizedDraft.borrowerFirstName !== normalizedCurrent.borrowerFirstName ||
      normalizedDraft.borrowerLastName !== normalizedCurrent.borrowerLastName ||
      normalizedDraft.borrowerEmail !== normalizedCurrent.borrowerEmail ||
      normalizedDraft.borrowerPhone !== normalizedCurrent.borrowerPhone;
    const referralDateChanged = viewerRole === 'admin' && normalizedDraft.referralDate !== normalizedCurrent.referralDate;
    
    if (!standardFieldsChanged && !referralDateChanged) {
      toast.info('No changes to save');
      return true;
    }

    if (!normalizedDraft.loanFileNumber && !isAgentOrigin) {
      toast.error('Loan file number is required.');
      return false;
    }
    if (canEditSourceAndEndorser && !normalizedDraft.endorser) {
      toast.error('Endorser is required.');
      return false;
    }
    const parsedZips = parseZipList(normalizedDraft.lookingInZip);
    if (parsedZips.length === 0) {
      toast.error('Add at least one 5-digit ZIP code.');
      return false;
    }
    if (!normalizedDraft.borrowerCurrentAddress) {
      toast.error('Borrower current address is required.');
      return false;
    }
    if (!normalizedDraft.stageOnTransfer) {
      toast.error('Stage on transfer is required.');
      return false;
    }
    if (canEditBorrowerContact && borrowerFieldsChanged) {
      if (!normalizedDraft.borrowerFirstName) {
        toast.error('Borrower first name is required.');
        return false;
      }
      if (!normalizedDraft.borrowerLastName) {
        toast.error('Borrower last name is required.');
        return false;
      }
      if (!normalizedDraft.borrowerEmail) {
        toast.error('Borrower email is required.');
        return false;
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
      if (!emailRegex.test(normalizedDraft.borrowerEmail)) {
        toast.error('Enter a valid borrower email.');
        return false;
      }
      if (!normalizedDraft.borrowerPhone || normalizedDraft.borrowerPhone.replace(/\D+/g, '').length < 7) {
        toast.error('Enter a valid borrower phone number.');
        return false;
      }
    }

    if (normalizedDraft.preApprovalAmount) {
      preApprovalAmountValue = Number.parseFloat(normalizedDraft.preApprovalAmount);
      if (Number.isNaN(preApprovalAmountValue) || preApprovalAmountValue < 0) {
        toast.error('Enter a valid pre-approval amount.');
        return false;
      }
    } else if (hasExistingPreApproval) {
      preApprovalAmountValue = 0;
    }

    const payload: Record<string, unknown> = {};
    DETAIL_FIELD_KEYS.forEach((field) => {
      if (field === 'referralDate') return; // Handled separately below
      if (
        !canEditBorrowerContact &&
        (field === 'borrowerFirstName' || field === 'borrowerLastName' || field === 'borrowerEmail' || field === 'borrowerPhone')
      ) {
        return;
      }
      if (normalizedDraft[field] !== normalizedCurrent[field]) {
        if (field === 'preApprovalAmount') {
          payload.preApprovalAmount = preApprovalAmountValue;
        } else {
          payload[field] = normalizedDraft[field];
        }
      }
    });

    // Handle referralDate separately - only for admin users
    if (viewerRole === 'admin' && referralDateChanged) {
      const isoDate = normalizedDraft.referralDate ? dateTimeLocalToISO(normalizedDraft.referralDate) : null;
      payload.referralDate = isoDate ?? null;
    }

    if (payload.lookingInZip) {
      payload.lookingInZips = parsedZips;
      payload.lookingInZip = parsedZips[0];
    }

    if (!canEditSourceAndEndorser) {
      delete payload.source;
      delete payload.endorser;
    }

    if (Object.keys(payload).length === 0) {
      toast.info('No changes to save');
      return true;
    }

    setSavingDetails(true);
    try {
      const response = await fetch(`/api/referrals/${referralId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorBody = (await response.json().catch(() => undefined)) as
          | { error?: unknown }
          | undefined;
        let message = 'Unable to update referral details';
        if (errorBody) {
          if (typeof errorBody.error === 'string') {
            message = errorBody.error;
          } else if (
            errorBody.error &&
            typeof errorBody.error === 'object' &&
            errorBody.error !== null &&
            'fieldErrors' in errorBody.error
          ) {
            const fieldErrors = (errorBody.error as {
              fieldErrors?: Record<string, string[]>;
            }).fieldErrors;
            if (fieldErrors) {
              const firstField = Object.keys(fieldErrors)[0];
              if (firstField && Array.isArray(fieldErrors[firstField]) && fieldErrors[firstField].length > 0) {
                message = fieldErrors[firstField][0];
              }
            }
            if (
              message === 'Unable to update referral details' &&
              'formErrors' in (errorBody.error as Record<string, unknown>)
            ) {
              const candidateFormErrors = (errorBody.error as Record<string, unknown>).formErrors;
              const formErrors = Array.isArray(candidateFormErrors) ? candidateFormErrors : undefined;
              if (formErrors?.length) {
                const first = formErrors[0];
                if (typeof first === 'string') {
                  message = first;
                }
              }
            }
          }
        }
        throw new Error(message);
      }

      const updatedReferral = (await response.json().catch(() => undefined)) as ReferralDetail | undefined;

      setReferral((previous) => {
        const nextBorrowerName =
          [normalizedDraft.borrowerFirstName, normalizedDraft.borrowerLastName].filter(Boolean).join(' ').trim() ||
          previous.borrower.name;
        const baseUpdate = {
          ...previous,
          ...(canEditBorrowerContact && borrowerFieldsChanged
            ? {
                borrower: {
                  ...previous.borrower,
                  firstName: normalizedDraft.borrowerFirstName,
                  lastName: normalizedDraft.borrowerLastName,
                  name: nextBorrowerName,
                  email: normalizedDraft.borrowerEmail,
                  phone: normalizedDraft.borrowerPhone,
                },
              }
            : {}),
          loanFileNumber: normalizedDraft.loanFileNumber,
          source: normalizedDraft.source,
          endorser: normalizedDraft.endorser,
          clientType: normalizedDraft.clientType,
          lookingInZip: parsedZips[0] ?? '',
          lookingInZips: parsedZips,
          borrowerCurrentAddress: normalizedDraft.borrowerCurrentAddress,
          stageOnTransfer: normalizedDraft.stageOnTransfer,
          loanType: normalizedDraft.loanType,
          timeline: normalizedDraft.timeline,
          preApprovalAmountCents:
            preApprovalAmountValue === undefined
              ? previous.preApprovalAmountCents
              : Math.round(preApprovalAmountValue * 100),
          estPurchasePriceCents:
            preApprovalAmountValue === undefined
              ? previous.estPurchasePriceCents
              : Math.round(preApprovalAmountValue * 100),
        };

        // Update referralDate from response if it was changed
        if (referralDateChanged && updatedReferral) {
          const responseReferralDate = updatedReferral.referralDate;
          if (responseReferralDate === null || responseReferralDate === undefined) {
            baseUpdate.referralDate = null;
          } else if (typeof responseReferralDate === 'string') {
            baseUpdate.referralDate = responseReferralDate;
          } else {
            try {
              baseUpdate.referralDate = new Date(responseReferralDate as unknown as string | number | Date).toISOString();
            } catch {
              const isoDate = normalizedDraft.referralDate ? dateTimeLocalToISO(normalizedDraft.referralDate) : null;
              baseUpdate.referralDate = isoDate ?? null;
            }
          }
        }

        return baseUpdate;
      });
      
      // Update details draft with the normalized draft (which includes updated referralDate)
      setDetailsDraft(normalizedDraft);
      toast.success('Referral details updated');
      
      // Mutate activity feed in background
      void mutate(activityFeedKey);
      
      // Delay router.refresh() slightly to allow state update to render first
      // This prevents the flicker of old data before new data loads
      // Use startTransition to prevent navigation blocking
      setTimeout(() => {
        startTransition(() => {
          router.refresh();
        });
      }, 100);
      return true;
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Unable to update referral details');
      return false;
    } finally {
      setSavingDetails(false);
    }
  };

  const handleDetailsSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await saveDetails(detailsDraft)) {
      setIsEditingDetails(false);
    }
  };

  const handleEditIntake = () => {
    void collectIntakeDetails({
      initialDraft: createDetailDraft(referral),
      canEditBorrowerContact,
      onSubmit: saveDetails
    });
  };

  const handleFinancialsChange = (snapshot: {
    status: ReferralStatus;
    preApprovalAmountCents?: number;
    contractPriceCents?: number;
    referralFeeDueCents?: number;
    commissionBasisPoints?: number;
    referralFeeBasisPoints?: number;
    propertyAddress?: string;
    propertyCity?: string;
    propertyState?: string;
    propertyPostalCode?: string;
    statusLastUpdated?: string;
    daysInStatus?: number;
    dealSide?: 'buy' | 'sell';
  }) => {
    const statusChanged = snapshot.status !== financials.status;
    const preApprovalChanged =
      snapshot.preApprovalAmountCents !== undefined &&
      snapshot.preApprovalAmountCents !== financials.preApprovalAmountCents;
    const contractValueChanged =
      snapshot.contractPriceCents !== undefined &&
      snapshot.contractPriceCents !== financials.contractPriceCents;
    const referralFeeChanged =
      snapshot.referralFeeDueCents !== undefined &&
      snapshot.referralFeeDueCents !== financials.referralFeeDueCents;
    const commissionChanged =
      snapshot.commissionBasisPoints !== undefined &&
      snapshot.commissionBasisPoints !== financials.commissionBasisPoints;
    const referralFeeBasisChanged =
      snapshot.referralFeeBasisPoints !== undefined &&
      snapshot.referralFeeBasisPoints !== financials.referralFeeBasisPoints;
    const dealSideChanged =
      snapshot.dealSide !== undefined && snapshot.dealSide !== financials.dealSide;
    const propertyFieldsTouched =
      snapshot.propertyAddress !== undefined ||
      snapshot.propertyCity !== undefined ||
      snapshot.propertyState !== undefined ||
      snapshot.propertyPostalCode !== undefined;
    setFinancials((previous) => {
      const next = {
        status: snapshot.status ?? previous.status,
        preApprovalAmountCents:
          snapshot.preApprovalAmountCents !== undefined
            ? snapshot.preApprovalAmountCents
            : previous.preApprovalAmountCents,
        contractPriceCents:
          snapshot.contractPriceCents !== undefined
            ? snapshot.contractPriceCents
            : previous.contractPriceCents,
        referralFeeDueCents:
          snapshot.referralFeeDueCents !== undefined
            ? snapshot.referralFeeDueCents
            : previous.referralFeeDueCents,
        commissionBasisPoints:
          snapshot.commissionBasisPoints !== undefined
            ? snapshot.commissionBasisPoints
            : previous.commissionBasisPoints,
        referralFeeBasisPoints:
          snapshot.referralFeeBasisPoints !== undefined
            ? snapshot.referralFeeBasisPoints
            : previous.referralFeeBasisPoints,
        propertyAddress:
          snapshot.propertyAddress !== undefined ? snapshot.propertyAddress : previous.propertyAddress,
        propertyCity:
          snapshot.propertyCity !== undefined
            ? snapshot.propertyCity ?? undefined
            : previous.propertyCity,
        propertyState:
          snapshot.propertyState !== undefined
            ? snapshot.propertyState
              ? snapshot.propertyState.toUpperCase()
              : undefined
            : previous.propertyState,
        propertyPostalCode:
          snapshot.propertyPostalCode !== undefined
            ? snapshot.propertyPostalCode ?? undefined
            : previous.propertyPostalCode,
        dealSide:
          snapshot.dealSide !== undefined
            ? snapshot.dealSide
            : previous.dealSide,
      };

      if (
        next.status === previous.status &&
        next.preApprovalAmountCents === previous.preApprovalAmountCents &&
        next.contractPriceCents === previous.contractPriceCents &&
        next.referralFeeDueCents === previous.referralFeeDueCents &&
        next.commissionBasisPoints === previous.commissionBasisPoints &&
        next.referralFeeBasisPoints === previous.referralFeeBasisPoints &&
        next.propertyAddress === previous.propertyAddress &&
        next.propertyCity === previous.propertyCity &&
        next.propertyState === previous.propertyState &&
        next.propertyPostalCode === previous.propertyPostalCode &&
        next.dealSide === previous.dealSide
      ) {
        return previous;
      }

      return next;
    });

    const shouldRefreshActivityFeed = Boolean(
      snapshot.statusLastUpdated || snapshot.daysInStatus !== undefined
    );
    if (
      shouldRefreshActivityFeed &&
      (statusChanged || snapshot.statusLastUpdated || snapshot.daysInStatus !== undefined)
    ) {
      void mutate(activityFeedKey);
    }

    const propertyChanged =
      snapshot.propertyAddress !== undefined ||
      snapshot.propertyCity !== undefined ||
      snapshot.propertyState !== undefined ||
      snapshot.propertyPostalCode !== undefined;

    if (statusChanged || snapshot.statusLastUpdated || snapshot.daysInStatus !== undefined || propertyChanged) {
      setReferral((previous) => {
        const statusLastUpdated = snapshot.statusLastUpdated ?? previous.statusLastUpdated ?? null;
        const daysInStatus =
          snapshot.daysInStatus !== undefined ? snapshot.daysInStatus : previous.daysInStatus;

        const nextStatusValue = snapshot.status ?? previous.status;
        const nextPropertyAddress =
          snapshot.propertyAddress !== undefined
            ? snapshot.propertyAddress ?? previous.propertyAddress ?? null
            : previous.propertyAddress ?? null;
        const nextPropertyCity =
          snapshot.propertyCity !== undefined
            ? snapshot.propertyCity ?? previous.propertyCity ?? null
            : previous.propertyCity ?? null;
        const nextPropertyState =
          snapshot.propertyState !== undefined
            ? snapshot.propertyState
              ? snapshot.propertyState.toUpperCase()
              : null
            : previous.propertyState
            ? String(previous.propertyState).toUpperCase()
            : null;
        const nextPropertyPostal =
          snapshot.propertyPostalCode !== undefined
            ? snapshot.propertyPostalCode ?? previous.propertyPostalCode ?? null
            : previous.propertyPostalCode ?? null;
        const nextDealSide =
          snapshot.dealSide !== undefined
            ? snapshot.dealSide
            : previous.dealSide === 'sell' || previous.dealSide === 'buy'
            ? previous.dealSide
            : 'buy';

        if (
          previous.status === nextStatusValue &&
          previous.statusLastUpdated === statusLastUpdated &&
          previous.daysInStatus === daysInStatus &&
          (previous.propertyAddress ?? null) === nextPropertyAddress &&
          (previous.propertyCity ?? null) === nextPropertyCity &&
          (previous.propertyState ? String(previous.propertyState).toUpperCase() : null) === nextPropertyState &&
          (previous.propertyPostalCode ?? null) === nextPropertyPostal &&
          previous.dealSide === nextDealSide
        ) {
          return previous;
        }

        return {
          ...previous,
          status: nextStatusValue,
          statusLastUpdated,
          daysInStatus,
          propertyAddress: nextPropertyAddress ?? undefined,
          propertyCity: nextPropertyCity ?? undefined,
          propertyState: nextPropertyState ?? undefined,
          propertyPostalCode: nextPropertyPostal ?? undefined,
          dealSide: nextDealSide,
        };
      });
    }
  };

  const referralDeals = useMemo(
    () =>
      Array.isArray(referral.payments)
        ? [...referral.payments].sort((a, b) => {
            const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return timeB - timeA;
          })
        : [],
    [referral.payments]
  );
  const noteEmailDefaultSummary = useMemo(() => {
    const buySideDeals = referralDeals.filter((payment) => payment.side === 'buy');
    const hasAnyPayments = buySideDeals.length > 0;
    const hasAnyUsedAfcTrue = buySideDeals.some((payment) => payment.usedAfc === true);

    return {
      hasAnyPayments,
      hasAnyUsedAfcTrue
    };
  }, [referralDeals]);
  const { visibleDeals: visibleReferralDeals, hiddenOutsideAgentCount } = useMemo(
    () => getReferralDealsVisibility(referralDeals, viewerRole, referral.viewerAssignedSide ?? null),
    [referral.viewerAssignedSide, referralDeals, viewerRole]
  );
  const latestDealReferralStatuses = useMemo(
    () => getLatestDealReferralStatuses(referralDeals),
    [referralDeals]
  );
  const viewerSideStatus: ReferralStatus =
    (viewerSide === 'sell' ? referral.sellStatus : referral.buyStatus) ?? financials.status;
  const effectiveHeaderStatus: ReferralStatus =
    viewerRole === 'agent' && hiddenOutsideAgentCount > 0 && visibleReferralDeals.length === 0
      ? 'Lost'
      : viewerRole === 'agent'
        ? viewerSideStatus
        : financials.status;
  const headerReferral = {
    ...referral,
    status: effectiveHeaderStatus,
    preApprovalAmountCents: financials.preApprovalAmountCents,
    estPurchasePriceCents: financials.contractPriceCents,
    referralFeeDueCents: financials.referralFeeDueCents,
    commissionBasisPoints: financials.commissionBasisPoints,
    referralFeeBasisPoints: financials.referralFeeBasisPoints,
    propertyAddress: financials.propertyAddress ?? referral.propertyAddress,
    propertyCity: financials.propertyCity ?? referral.propertyCity,
    propertyState: financials.propertyState ?? referral.propertyState,
    propertyPostalCode: financials.propertyPostalCode ?? referral.propertyPostalCode,
    dealSide: financials.dealSide ?? referral.dealSide ?? 'buy',
  };

  const showNav = (viewerRole === 'admin' || viewerRole === 'manager') && (prevReferralId || nextReferralId);
  const buildNavHref = (id: string) => listParams ? `/referrals/${id}?${listParams}` : `/referrals/${id}`;

  const isAgentLayout = viewerRole === 'agent';
  const agentTimelineLabel =
    referral.timeline === 'not_specified'
      ? null
      : REFERRAL_TIMELINE_OPTIONS.find((option) => option.value === referral.timeline)?.label ?? null;

  return (
    <div className="space-y-6">
      {isAgentLayout ? (
        <>
          <AgentDetailHeader
            borrowerName={referral.borrower.name}
            clientType={referral.clientType ?? 'Buyer'}
            preApprovalAmountCents={financials.preApprovalAmountCents}
            lookingIn={lookingInZipDisplay}
            loanType={referral.loanType}
            referredAt={referral.referralDate ?? referral.createdAt}
            status={effectiveHeaderStatus}
            isAgentOrigin={isAgentOrigin}
            daysInStatus={referral.daysInStatus}
            propertyAddress={formatFullAddress(
              headerReferral.propertyAddress,
              headerReferral.propertyCity,
              headerReferral.propertyState,
              headerReferral.propertyPostalCode
            )}
            loanFileNumber={referral.loanFileNumber}
            borrowerEmail={referral.borrower.email}
            borrowerPhone={referral.borrower.phone}
            backHref={listParams ? `/referrals?${listParams}` : '/referrals'}
          />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            <div className="flex min-w-0 flex-col gap-4">
              <section className="rounded-card border border-border-strong/60 bg-surface px-5 py-[18px] shadow-card">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="text-base font-bold tracking-[-0.02em] text-foreground">Where are they now?</h2>
                  {referral.statusLastUpdated ? (
                    <p className="text-[13px] text-foreground-subtle">
                      Updated <span className="text-numeric">{formatDateMST(referral.statusLastUpdated)}</span>
                    </p>
                  ) : null}
                </div>
                <div className="mt-3.5">
                  <StatusChanger
                    referralId={referralId}
                    status={viewerSideStatus}
                    statuses={REFERRAL_STATUSES}
                    isAgentOrigin={isAgentOrigin}
                    side={viewerSide}
                    preferSideStatus
                    mode="chips"
                    promptMode="toast"
                    borrowerName={referral.borrower.name}
                    showPreApproval={false}
                    onStatusChanged={handleAgentStatusChanged}
                  />
                </div>
              </section>
              <AgentActivityCard
                key={referralId}
                referralId={referralId}
                notes={notes}
                agentContact={{
                  name: primaryAgentContact?.name ?? null,
                  email: primaryAgentContact?.email ?? null
                }}
                mcContact={{ name: mcContact?.name ?? null, email: mcContact?.email ?? null }}
                adminContacts={referral.adminContacts ?? []}
                hasAnyPayments={noteEmailDefaultSummary.hasAnyPayments}
                hasAnyUsedAfcTrue={noteEmailDefaultSummary.hasAnyUsedAfcTrue}
              />
              <AgentDealsCard
                deals={visibleReferralDeals}
                hiddenOutsideAgentCount={hiddenOutsideAgentCount}
                onStageChange={handleAgentDealStage}
                onEdit={(deal) => void handleAgentDealEdit(deal)}
                onAddDeal={() => void handleAgentAddDeal()}
                canAddDeal={Boolean(referral.viewerAssignedSide)}
                borrowerName={referral.borrower.name}
                isAgentOrigin={isAgentOrigin}
              />
            </div>
            <AgentContextRail
              mc={mcContact}
              otherAgentLabel={otherSide === 'sell' ? 'Sell-side agent' : 'Buy-side agent'}
              otherAgent={otherSideAgentContact}
              clientType={referral.clientType ?? 'Buyer'}
              loanType={referral.loanType}
              preApprovalAmountCents={financials.preApprovalAmountCents}
              lookingIn={lookingInZipDisplay}
              stageOnTransfer={referral.stageOnTransfer}
              timelineLabel={agentTimelineLabel}
              createdAt={referral.createdAt}
              currentAddress={referral.borrowerCurrentAddress}
              borrowerEmail={referral.borrower.email}
              borrowerPhone={referral.borrower.phone}
              onEditIntake={canEditDetails ? handleEditIntake : undefined}
            />
          </div>
        </>
      ) : (
        <ReferralHeader
          referral={headerReferral}
          viewerRole={viewerRole}
          deals={referralDeals}
          latestDealStatus={latestDealReferralStatuses.overall}
          latestBuyDealStatus={latestDealReferralStatuses.buy}
          latestSellDealStatus={latestDealReferralStatuses.sell}
          onFinancialsChange={handleFinancialsChange}
          buySideAgentContact={buySideAgentContact}
          sellSideAgentContact={sellSideAgentContact}
          mcContact={mcContact}
          onBuySideAgentContactChange={handleBuySideAgentContactChange}
          onSellSideAgentContactChange={handleSellSideAgentContactChange}
          onMcContactChange={handleMcContactChange}
          onFubChanged={() => setFubRevision((revision) => revision + 1)}
          backHref={listParams ? `/referrals?${listParams}` : '/referrals'}
          showNav={Boolean(showNav)}
          prevHref={prevReferralId ? buildNavHref(prevReferralId) : null}
          nextHref={nextReferralId ? buildNavHref(nextReferralId) : null}
          canDelete={canDelete}
          deleting={deleting}
          onDelete={handleDeleteReferral}
          railSlot={
            <RailCard
              title="Intake details"
              description="Key context provided at intake."
              action={
                canEditDetails ? (
                  <button type="button" onClick={startEditingDetails} className={railTextButtonClasses}>
                    Edit
                  </button>
                ) : null
              }
            >
              <RailFactList
                leading={
                  <PreApprovalField
                    variant="fact"
                    referralId={referralId}
                    amountCents={financials.preApprovalAmountCents}
                    onSaved={(details) =>
                      handleFinancialsChange({
                        status: financials.status,
                        preApprovalAmountCents: details.preApprovalAmountCents,
                        referralFeeDueCents: details.referralFeeDueCents
                      })
                    }
                  />
                }
                facts={[
                  { label: 'Loan type', value: referral.loanType?.trim() || null },
                  { label: 'Client type', value: referral.clientType ?? null },
                  ...(canViewSourceAndEndorser
                    ? [
                        { label: 'Source', value: referral.source ?? null },
                        { label: 'Endorser', value: referral.endorser?.trim() || null }
                      ]
                    : []),
                  { label: 'Looking in', value: lookingInZipDisplay || null, numeric: true },
                  { label: 'Stage on transfer', value: referral.stageOnTransfer?.trim() || null },
                  { label: 'Timeline', value: agentTimelineLabel },
                  { label: 'Entered CRM', value: formatDateMST(referral.createdAt), numeric: true },
                  ...(viewerRole === 'admin'
                    ? [
                        {
                          label: 'Referral date (historical)',
                          value: referral.referralDate ? formatDateMST(referral.referralDate) : null,
                          numeric: true
                        }
                      ]
                    : []),
                  {
                    label: 'Current address',
                    value: referral.borrowerCurrentAddress?.trim() || null,
                    className: 'col-span-2'
                  }
                ]}
              />
            </RailCard>
          }
        >
          {(viewerRole === 'admin' || viewerRole === 'manager') && (
            <IntelligencePanel
              key={referralId}
              referralId={referralId}
              borrowerName={referral.borrower.name}
              viewerRole={viewerRole}
              refreshKey={JSON.stringify([
                fubRevision, effectiveHeaderStatus, referral.buyStatus, referral.sellStatus, referral.statusLastUpdated,
                referralDeals.filter(deal => deal.side === 'buy').map(deal => [deal._id, deal.status, deal.usedAssignedAgent]),
                fubAgent?._id ?? fubAgent?.id, fubReferralRoute(referral), fubAgent?.name, fubAgent?.email, fubAgent?.phone,
                mcContact?.id, mcContact?.name, mcContact?.email, mcContact?.phone, referral.source,
                referral.borrower.email, referral.borrower.phone,
              ])}
            />
          )}
          <ReferralNotes
            key={`notes-${referralId}`}
            referralId={referralId}
            initialNotes={notes}
            viewerRole={viewerRole}
            agentContact={{
              name: primaryAgentContact?.name ?? null,
              email: primaryAgentContact?.email ?? null
            }}
            mcContact={{
              name: mcContact?.name ?? null,
              email: mcContact?.email ?? null
            }}
            adminContacts={referral.adminContacts ?? []}
            hasAnyPayments={noteEmailDefaultSummary.hasAnyPayments}
            hasAnyUsedAfcTrue={noteEmailDefaultSummary.hasAnyUsedAfcTrue}
          />
          <ReferralDeals
            referralId={referralId}
            deals={visibleReferralDeals}
            onDealCreated={handleDealCreated}
            onDealUpdated={handleDealUpdated}
            onDealDeleted={handleDealDeleted}
            viewerRole={viewerRole}
            viewerAssignedSide={referral.viewerAssignedSide ?? null}
            referralOrigin={referral.origin}
            feeBreakdownAutoSendEnabled={referral.feeBreakdownAutoSendEnabled as boolean | undefined}
            hiddenOutsideAgentCount={hiddenOutsideAgentCount}
            assignedAgentDesignation={referral.assignedAgent?.ahaDesignation}
            defaultSide={referral.viewerAssignedSide === 'sell' ? 'sell' : 'buy'}
            borrowerName={referral.borrower.name}
          />
          {viewerRole === 'admin' ? (
            <ReferralTimeline
              referralId={referralId}
              currentLostReason={referral.status === 'Lost' ? getLostReasonLabel(referral.lostReason) : null}
              inferred={referral.lostReasonSource === 'inferred'}
            />
          ) : null}
        </ReferralHeader>
      )}
      {!isAgentLayout ? (
        <Modal
          isOpen={isEditingDetails}
          onClose={cancelEditingDetails}
          title="Edit intake details"
          description="Update the context captured when this referral came in."
          size="md"
          footer={
            <>
              <Button type="button" variant="secondary" onClick={cancelEditingDetails} disabled={savingDetails}>
                Cancel
              </Button>
              <Button type="submit" form="referral-details-form" disabled={!detailsChanged} loading={savingDetails}>
                {savingDetails ? 'Saving…' : 'Save changes'}
              </Button>
            </>
          }
        >
          <form id="referral-details-form" onSubmit={handleDetailsSubmit} className="space-y-4 px-5 py-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {canEditBorrowerContact && (
            <>
              <label className="space-y-1 text-xs font-medium text-foreground-muted">
                <span>Borrower First Name</span>
                <input
                  name="borrowerFirstName"
                  value={detailsDraft.borrowerFirstName}
                  onChange={handleDetailInputChange('borrowerFirstName')}
                  required
                  disabled={savingDetails}
                  className={cn(inputFieldClasses, 'mt-1')}
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-foreground-muted">
                <span>Borrower Last Name</span>
                <input
                  name="borrowerLastName"
                  value={detailsDraft.borrowerLastName}
                  onChange={handleDetailInputChange('borrowerLastName')}
                  required
                  disabled={savingDetails}
                  className={cn(inputFieldClasses, 'mt-1')}
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-foreground-muted">
                <span>Borrower Email</span>
                <input
                  type="email"
                  name="borrowerEmail"
                  value={detailsDraft.borrowerEmail}
                  onChange={handleDetailInputChange('borrowerEmail')}
                  required
                  disabled={savingDetails}
                  className={cn(inputFieldClasses, 'mt-1')}
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-foreground-muted">
                <span>Borrower Phone</span>
                <input
                  type="tel"
                  name="borrowerPhone"
                  value={detailsDraft.borrowerPhone}
                  onChange={handleDetailInputChange('borrowerPhone')}
                  required
                  disabled={savingDetails}
                  className={cn(inputFieldClasses, 'mt-1')}
                />
              </label>
            </>
          )}
          <label className="space-y-1 text-xs font-medium text-foreground-muted">
            <span>Loan File #</span>
            <input
              name="loanFileNumber"
              value={detailsDraft.loanFileNumber}
              onChange={handleDetailInputChange('loanFileNumber')}
              required
              disabled={savingDetails}
              className={cn(inputFieldClasses, 'mt-1')}
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-foreground-muted">
            <span>Loan Type</span>
            <input
              name="loanType"
              value={detailsDraft.loanType}
              onChange={handleDetailInputChange('loanType')}
              disabled={savingDetails}
              className={cn(inputFieldClasses, 'mt-1')}
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-foreground-muted">
            <span>Pre-approval Amount</span>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-foreground-subtle">
                $
              </span>
              <input
                name="preApprovalAmount"
                value={formatCurrencyInputDisplay(detailsDraft.preApprovalAmount)}
                onChange={handlePreApprovalChange}
                disabled={savingDetails}
                className={cn(inputFieldClasses, 'mt-1 pl-7 tabular-nums')}
                inputMode="decimal"
                placeholder="300,000"
              />
            </div>
          </label>
          {canViewSourceAndEndorser && (
            <>
              <label className="space-y-1 text-xs font-medium text-foreground-muted">
                <span>Source</span>
                <input
                  name="source"
                  value={detailsDraft.source}
                  onChange={handleDetailInputChange('source')}
                  disabled={savingDetails || !canEditSourceAndEndorser}
                  className={cn(inputFieldClasses, 'mt-1')}
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-foreground-muted">
                <span>Endorser</span>
                <input
                  name="endorser"
                  value={detailsDraft.endorser}
                  onChange={handleDetailInputChange('endorser')}
                  disabled={savingDetails || !canEditSourceAndEndorser}
                  className={cn(inputFieldClasses, 'mt-1')}
                />
              </label>
            </>
          )}
          <label className="space-y-1 text-xs font-medium text-foreground-muted">
            <span>Client Type</span>
            <select
              name="clientType"
              value={detailsDraft.clientType}
              onChange={handleDetailInputChange('clientType')}
              disabled={savingDetails}
              className={cn(inputFieldClasses, 'mt-1')}
            >
              <option value="Buyer">Buyer</option>
              <option value="Seller">Seller</option>
              <option value="Both">Both</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-foreground-muted">
            <span>Looking In (Zip)</span>
            <input
              name="lookingInZip"
              value={detailsDraft.lookingInZip}
              onChange={handleDetailInputChange('lookingInZip')}
              required
              disabled={savingDetails}
              className={cn(inputFieldClasses, 'mt-1')}
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-foreground-muted">
            <span>Stage on Transfer</span>
            <select
              name="stageOnTransfer"
              value={detailsDraft.stageOnTransfer}
              onChange={handleDetailInputChange('stageOnTransfer')}
              disabled={savingDetails}
              className={cn(inputFieldClasses, 'mt-1')}
            >
              <option value="Pre-approval TBD">Pre-approval TBD</option>
              <option value="Pre-approved">Pre-approved</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-foreground-muted">
            <span>Timeline</span>
            <select
              name="timeline"
              value={detailsDraft.timeline}
              onChange={handleDetailInputChange('timeline')}
              disabled={savingDetails}
              className={cn(inputFieldClasses, 'mt-1')}
            >
              {REFERRAL_TIMELINE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {viewerRole === 'admin' && (
            <label className="space-y-1 text-xs font-medium text-foreground-muted">
              <span>Referral date (historical)</span>
              <input
                type="datetime-local"
                name="referralDate"
                value={detailsDraft.referralDate}
                onChange={handleDetailInputChange('referralDate')}
                disabled={savingDetails}
                className={cn(inputFieldClasses, 'mt-1')}
              />
            </label>
          )}
          <label className="space-y-1 text-xs font-medium text-foreground-muted sm:col-span-2">
            <span>Borrower Current Address</span>
            <input
              name="borrowerCurrentAddress"
              value={detailsDraft.borrowerCurrentAddress}
              onChange={handleDetailInputChange('borrowerCurrentAddress')}
              required
              disabled={savingDetails}
              className={cn(inputFieldClasses, 'mt-1')}
            />
          </label>
        </div>
      </form>
        </Modal>
      ) : null}
    </div>
  );
}
