import { Types } from 'mongoose';

import { DEAL_STATUS_LABELS, type DealStatus } from '@/constants/deals';
import { isTerminalReferralStatus, normalizeReferralStatus } from '@/constants/referrals';
import { resolveReportDateRange } from '@/lib/dashboard-report-config';
import { reportPhone, type McReportData, type McReportReferral } from '@/lib/mc-referral-report';
import { isNoteVisibleTo, type ReferralNoteLike } from '@/lib/referral-activity';
import { getReferralTimeframeAnchor } from '@/lib/server/dashboard/timeframe';
import { isDealClosedInWindow, resolveDealClosingDate } from '@/lib/server/dashboard-math';
import { Activity } from '@/models/activity';
import { Agent } from '@/models/agent';
import { Referral, type ReferralDocument } from '@/models/referral';

type Purchase = {
  _id: Types.ObjectId;
  status: DealStatus;
  side?: 'buy' | 'sell' | null;
  usedAfc?: boolean | null;
  usedAfcAtClosing?: boolean | null;
  agentId?: Types.ObjectId | null;
  createdAt?: Date;
  underContractDate?: Date | null;
  closingDate?: Date | null;
  terminatedAt?: Date | null;
  closingDatePushbacks?: { timestamp?: Date }[];
};

type SourceNote = ReferralNoteLike & { authorRole?: string | null };

type SourceReferral = Pick<ReferralDocument,
  '_id' | 'lender' | 'deletedAt' | 'createdAt' | 'referralDate' | 'clientType' | 'dealSide' |
  'status' | 'buyStatus' | 'statusLastUpdated' | 'assignedAgent' | 'buySideAgent'
> & {
  borrower?: { name?: string; firstName?: string; lastName?: string; phone?: string | null; email?: string | null };
  notes?: SourceNote[];
  audit?: { field: string; timestamp: Date }[];
  payments: Purchase[];
};

type Contact = { _id: Types.ObjectId; name: string; phone?: string; email?: string };
type ReportRequest = { mcId: string; now: Date; since: Date; includeMetrics: boolean; previousMonth?: boolean };
type OpenBuyer = {
  referral: SourceReferral;
  active?: Purchase;
  notesFrom: number;
  stage: string;
  agentId: Types.ObjectId | null;
};

const CLOSED = new Set<DealStatus>(['closed', 'payment_sent', 'paid']);
const ASSIGNMENTS = new Set(['lender', 'assignedAgent', 'buySideAgent']);
function financedByAfc(deal: Purchase) {
  if (CLOSED.has(deal.status)) return deal.usedAfcAtClosing ?? deal.usedAfc;
  // Reopening a deal can leave its old closing answer in place. Never let
  // that answer override an outside lender on an open or terminated purchase.
  return deal.usedAfcAtClosing === false ? false : deal.usedAfc;
}
const contractTime = (deal: Purchase) => (deal.underContractDate ?? deal.createdAt)?.getTime() ?? 0;

/** Notes belong to the referral, not to a particular deal. Don't expose a mixed
 * history unless an outside contract ended and a later AFC purchase replaced it. */
function purchaseHistory(referral: SourceReferral) {
  const purchases = referral.payments.filter((deal) =>
    (deal.side ?? (referral.clientType === 'Buyer' ? 'buy' : referral.dealSide)) !== 'sell'
  );
  const outside = purchases.filter((deal) => financedByAfc(deal) === false);
  if (outside.some((deal) => deal.status !== 'terminated')) return null;

  const deals = purchases.filter((deal) => deal.status !== 'terminated')
    .sort((a, b) => contractTime(b) - contractTime(a) || String(b._id).localeCompare(String(a._id)));
  const active = deals.find((deal) => !CLOSED.has(deal.status));
  let notesFrom = 0;
  if (outside.length) {
    const replacement = active ?? deals[0];
    if (!replacement || financedByAfc(replacement) !== true) return null;
    notesFrom = contractTime(replacement);
    if (!notesFrom || outside.some((deal) => {
      const prior = deal.terminatedAt?.getTime() ?? contractTime(deal);
      return !prior || prior >= notesFrom;
    })) return null;
  }
  return { deals, active, notesFrom };
}

const AUTHOR_ROLES = new Set(['admin', 'manager', 'agent', 'mc', 'viewer', 'system']);

function noteAuthor(note: SourceNote) {
  // The note form can save a login email instead of a display name.
  const name = typeof note.authorName === 'string' ? note.authorName.trim().replace(/\s+/g, ' ') : '';
  const role = typeof note.authorRole === 'string' ? note.authorRole.trim().toLowerCase() : '';
  const authorRole = role === 'mortgage-consultant' ? 'mc' : role;
  const validName = /^[\p{L}][\p{L}\p{M} .,'’\-]{0,99}$/u.test(name) && !Types.ObjectId.isValid(name);
  return {
    ...(validName ? { authorName: name } : {}),
    ...(AUTHOR_ROLES.has(authorRole) ? { authorRole } : {})
  };
}

function visibleActivity(
  { referral, active, notesFrom }: OpenBuyer, stageAt: Date | undefined, { since, now }: ReportRequest
) {
  const notes = (referral.notes ?? [])
    .filter((note) => isNoteVisibleTo(note, 'mc') &&
      !(note.authorRole === 'system' && note.authorName === 'Inbound Email Import'))
    .map((note) => ({
      content: note.content?.trim(), createdAt: note.createdAt ? new Date(note.createdAt) : null, ...noteAuthor(note)
    }))
    .filter((note): note is McReportReferral['notes'][number] => Boolean(note.content))
    .filter(({ createdAt }) => createdAt ? createdAt <= now && createdAt.getTime() >= notesFrom : !notesFrom)
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));

  // Document updates also include private notes, internal tasks and reminders.
  // Only the timestamps of events visible in this report can move a row up.
  const dates = [
    referral.createdAt ?? referral.referralDate,
    referral.clientType === 'Both' && referral.dealSide === 'sell' ? null : referral.statusLastUpdated,
    stageAt, notes[0]?.createdAt, active?.createdAt, active?.underContractDate,
    ...(active?.closingDatePushbacks ?? []).map((event) => event.timestamp),
    ...(referral.audit ?? []).filter((event) => ASSIGNMENTS.has(event.field)).map((event) => event.timestamp)
  ];
  const updatedAt = dates.reduce<Date | null>((latest, date) =>
    date && date <= now && (!latest || date > latest) ? date : latest, null);
  const changed = updatedAt !== null && updatedAt > since;
  return { updatedAt, changed, notes: changed ? notes : [] };
}

function contact(agent?: Contact): McReportReferral['agent'] {
  if (!agent) return null;
  return {
    name: agent.name?.trim() || 'Assigned agent',
    phone: reportPhone(agent.phone),
    email: agent.email?.trim() || null
  };
}

export async function loadMcReferralReportData(request: ReportRequest): Promise<McReportData> {
  const { mcId, includeMetrics, now } = request;
  const lender = new Types.ObjectId(mcId);
  // Restrict to the current owner before joining deals. Don't read initialNotes,
  // activity text, audit values or the document's last-modified timestamp.
  const sources = await Referral.aggregate<SourceReferral>([
    { $match: { lender, deletedAt: null, clientType: { $ne: 'Seller' } } },
    { $project: {
      lender: 1, createdAt: 1, referralDate: 1, clientType: 1, dealSide: 1, status: 1, buyStatus: 1,
      statusLastUpdated: 1, assignedAgent: 1, buySideAgent: 1,
      'borrower.name': 1, 'borrower.firstName': 1, 'borrower.lastName': 1,
      'borrower.phone': 1, 'borrower.email': 1, 'audit.field': 1, 'audit.timestamp': 1,
      // The import copies the MC's own intake email into notes. Remove it
      // before using note dates for activity or sending text for a recap.
      notes: { $map: {
        input: { $filter: {
          input: '$notes', as: 'note',
          cond: { $and: [
            { $eq: [{ $ifNull: ['$$note.hiddenFromMc', false] }, false] },
            { $or: [
              { $ne: ['$$note.authorRole', 'system'] },
              { $ne: ['$$note.authorName', 'Inbound Email Import'] }
            ] }
          ] }
        } },
        as: 'note', in: {
          content: '$$note.content', createdAt: '$$note.createdAt',
          authorName: '$$note.authorName', authorRole: '$$note.authorRole'
        }
      } }
    } },
    { $lookup: {
      from: 'payments', localField: '_id', foreignField: 'referralId', as: 'payments',
      pipeline: [{ $project: {
        status: 1, side: 1, usedAfc: 1, usedAfcAtClosing: 1, agentId: 1, createdAt: 1,
        underContractDate: 1, closingDate: 1, terminatedAt: 1, 'closingDatePushbacks.timestamp': 1
      } }]
    } }
  ]);

  const metrics = includeMetrics ? { newReferrals: 0, newContracts: 0, closings: 0 } : null;
  const month = request.previousMonth ? 'Last month' : 'This month';
  const { start, end } = resolveReportDateRange(month, undefined, undefined, now);
  const through = request.previousMonth && end ? end : now;
  const inMetricWindow = (date?: Date | null) => date != null && start !== null && date >= start && date <= through;
  const open: OpenBuyer[] = [];

  for (const referral of sources) {
    if (String(referral.lender) !== String(lender) || referral.deletedAt || referral.clientType === 'Seller') continue;
    if (!referral.clientType && referral.dealSide === 'sell') continue;
    const history = purchaseHistory(referral);
    if (!history) continue;
    const { deals, active, notesFrom } = history;
    if (metrics) {
      if (inMetricWindow(getReferralTimeframeAnchor(referral))) metrics.newReferrals++;
      if (deals.some((deal) => inMetricWindow(deal.underContractDate))) metrics.newContracts++;
      metrics.closings += deals.filter((deal) => CLOSED.has(deal.status) && isDealClosedInWindow(deal, start, through)).length;
    }

    // On a single buyer, legacy buyStatus can still have its New Lead default.
    // For dual-sided clients the aggregate stage and assigned agent may belong to the sale.
    const both = referral.clientType === 'Both';
    const stage = normalizeReferralStatus(both ? referral.buyStatus : referral.status ?? referral.buyStatus);
    if (isTerminalReferralStatus(stage) || (!active && deals.length)) continue;
    open.push({
      referral, active, notesFrom,
      stage: active ? DEAL_STATUS_LABELS[active.status] : stage ?? 'New Lead',
      agentId: active?.agentId ?? referral.buySideAgent ?? (both ? null : referral.assignedAgent ?? null)
    });
  }

  // An appraisal or inspection milestone can leave the referral at Under Contract.
  // Only fetch the status timestamp, and only where it cannot belong to a sale.
  const buyerIds = open.filter(row => row.active && row.referral.clientType === 'Buyer').map(row => row.referral._id);
  const ids = [...new Set(open.flatMap(row => row.agentId ? [String(row.agentId)] : []))];
  const [agents, stages] = await Promise.all([
    ids.length ? Agent.find({ _id: { $in: ids } }).select('_id name phone email').lean<Contact[]>() : [],
    buyerIds.length ? Activity.aggregate<{ _id: Types.ObjectId; stageAt: Date }>([
      { $match: { referralId: { $in: buyerIds }, channel: 'status', createdAt: { $lte: now } } },
      { $group: { _id: '$referralId', stageAt: { $max: '$createdAt' } } }
    ]) : []
  ]);
  const contacts = new Map(agents.map((agent) => [String(agent._id), agent]));
  const stageTimes = new Map(stages.map((entry) => [String(entry._id), entry.stageAt]));
  const referrals = open.map<McReportReferral>(row => {
    const id = String(row.referral._id);
    const borrower = row.referral.borrower;
    return {
      id,
      borrower: borrower?.name?.trim() || [borrower?.firstName, borrower?.lastName].filter(Boolean).join(' ') || 'Unnamed buyer',
      borrowerPhone: reportPhone(borrower?.phone),
      borrowerEmail: typeof borrower?.email === 'string' ? borrower.email.trim() || null : null,
      stage: row.stage,
      closingDate: row.active ? resolveDealClosingDate(row.active) : null,
      agent: contact(contacts.get(String(row.agentId))),
      ...visibleActivity(row, stageTimes.get(id), request)
    };
  });
  referrals.sort((a, b) =>
    (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0) || a.id.localeCompare(b.id)
  );
  return { referrals, metrics };
}
