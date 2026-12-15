import { NextRequest, NextResponse } from 'next/server';

import { connectMongo } from '@/lib/mongoose';
import { Referral } from '@/models/referral';
import { getCurrentSession } from '@/lib/auth';
import { canManageReferral } from '@/lib/rbac';
import { resolveAuditActorId } from '@/lib/server/audit';
import { logReferralActivity } from '@/lib/server/activities';
import { getReferralAppBaseUrl, verifyContactActionToken } from '@/lib/referral-links';
import { recordContactTiming } from '@/lib/server/contact-timing';
import { queueFubBuyerStage } from '@/lib/server/fub-stage-sync';
import { deriveReferralStatusFromSides, isReferralSide, pickPrimarySideForReferral } from '@/lib/server/referral-sides';
import { createAdminAndMcNotifications } from '@/lib/server/notifications';
import { maybeNotifyAdminsOnUpdateRequestResponse } from '@/lib/server/update-request-response';
import { generateAndReconcileAdminTasks } from '@/lib/server/admin-task-reconciler';

interface Params {
  params: { id: string };
}

const CONTACT_ACTIONS = new Set(['contact-made', 'contact-attempted']);

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const session = await getCurrentSession();
  const token = request.nextUrl.searchParams.get('token');
  const action = request.nextUrl.searchParams.get('action');
  if (!action || !CONTACT_ACTIONS.has(action)) {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  }
  const sideParam = request.nextUrl.searchParams.get('side');
  const scope = isReferralSide(sideParam) ? { side: sideParam, action } : undefined;
  const hasValidToken = verifyContactActionToken(params.id, token, scope);
  if ((!session && !hasValidToken) || (sideParam !== null && (!scope || !hasValidToken))) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  await connectMongo();
  const referral = await Referral.findById(params.id)
    .populate('assignedAgent', 'userId')
    .populate('buySideAgent', 'userId')
    .populate('sellSideAgent', 'userId')
    .populate('lender', 'userId');

  if (!referral) {
    return new NextResponse('Not found', { status: 404 });
  }

  if (referral.deletedAt) {
    return new NextResponse('Not found', { status: 404 });
  }

  if (
    !hasValidToken &&
    !canManageReferral(session, {
      assignedAgent: referral.assignedAgent,
      buySideAgent: referral.buySideAgent,
      sellSideAgent: referral.sellSideAgent,
      lender: referral.lender,
      org: referral.org,
    })
  ) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  // In-app links have no signed side. On dual referrals the current agent must
  // match exactly one side. Keep logging ambiguous legacy clicks without moving either side.
  const both = referral.clientType === 'Both';
  const singleSide = both ? null : pickPrimarySideForReferral(referral);
  let side = scope?.side ?? singleSide;
  if (scope && singleSide && scope.side !== singleSide) side = null;
  if (both && !token && session?.user.role === 'agent') {
    const buys = canManageReferral(session, { org: referral.org, buySideAgent: referral.buySideAgent });
    const sells = canManageReferral(session, { org: referral.org, sellSideAgent: referral.sellSideAgent });
    if (buys !== sells) side = buys ? 'buy' : 'sell';
  }

  const now = new Date();
  const previousStatusRaw = referral.status;
  const previousStatus = previousStatusRaw === 'Showing Homes' ? 'Active Lead' : previousStatusRaw;
  const previousStatusUpdatedAt = referral.statusLastUpdated instanceof Date
    ? referral.statusLastUpdated
    : referral.statusLastUpdated
    ? new Date(referral.statusLastUpdated)
    : null;
  const sideStatus = side === 'buy' ? referral.buyStatus : side === 'sell' ? referral.sellStatus : null;
  const early = (value: unknown) => value === 'New Lead' || value === 'Paired';
  // Old emailed links must never roll an active or completed purchase backward.
  const canAdvance = side !== null &&
    (both ? early(sideStatus) : early(previousStatus) && (!sideStatus || early(sideStatus)));
  const shouldUpdateStatus = canAdvance && action === 'contact-made';
  const firstBuyAttempt = canAdvance && side === 'buy' && action === 'contact-attempted' &&
    (sideStatus === 'Paired' || (!both && previousStatus === 'Paired')) && !referral.buyContactAttempted;
  const sla = (referral.sla ??= {} as any);

  const pairedAt = (() => {
    if (sla.lastPairedAt) {
      const candidate = sla.lastPairedAt instanceof Date ? sla.lastPairedAt : new Date(sla.lastPairedAt);
      if (!Number.isNaN(candidate.getTime())) {
        return candidate;
      }
    }

    if (previousStatus === 'Paired' && previousStatusUpdatedAt) {
      return previousStatusUpdatedAt;
    }

    const auditEntries = Array.isArray(referral.audit) ? referral.audit : [];
    for (let index = auditEntries.length - 1; index >= 0; index -= 1) {
      const entry = auditEntries[index];
      if (entry?.field === 'status' && entry.newValue === 'Paired' && entry.timestamp) {
        const timestamp = entry.timestamp instanceof Date ? entry.timestamp : new Date(entry.timestamp);
        if (!Number.isNaN(timestamp.getTime())) {
          return timestamp;
        }
      }
    }

    return null;
  })();

  if (firstBuyAttempt) {
    referral.buyContactAttempted = true;
    if (!both && previousStatus === 'Paired') referral.buyStatus = 'Paired';
  }
  if (shouldUpdateStatus) {
    if (side === 'buy') referral.buyStatus = 'In Communication';
    else referral.sellStatus = 'In Communication';
    referral.status = both
      ? deriveReferralStatusFromSides(referral.buyStatus, referral.sellStatus, 'Both')
      : 'In Communication';
  }
  if (referral.status !== previousStatusRaw) {
    referral.statusLastUpdated = now;
    referral.audit = referral.audit || [];
    const auditEntry: Record<string, unknown> = {
      actorRole: session?.user.role ?? 'agent',
      field: 'status',
      previousValue: previousStatus,
      newValue: referral.status,
      timestamp: now,
    };

    const actorId = session ? resolveAuditActorId(session.user.id) : null;
    if (actorId) {
      auditEntry.actorId = actorId;
    }

    referral.audit.push(auditEntry as any);
  }

  await referral.save();
  if (side === 'buy' && (firstBuyAttempt || shouldUpdateStatus)) {
    await queueFubBuyerStage(String(referral._id));
  }
  if (pairedAt) await recordContactTiming(referral._id, pairedAt, now, action === 'contact-made');

  const activityContent =
    action === 'contact-made'
      ? 'Agent reported contact made with borrower via quick link.'
      : 'Agent reported attempted outreach but could not reach the borrower via quick link.';

  const auditActorId = session ? resolveAuditActorId(session.user.id) : null;
  const activityActorId =
    auditActorId ??
    (referral.assignedAgent && typeof (referral.assignedAgent as any) === 'object'
      ? ((referral.assignedAgent as any).userId ?? (referral.assignedAgent as any)._id ?? null)
      : referral.assignedAgent ?? null);
  await logReferralActivity({
    referralId: referral._id,
    actorRole: session?.user.role ?? 'agent',
    actorId: activityActorId ?? session?.user.id,
    channel: 'update',
    content: activityContent,
  });

  // Create notifications for admins and MC
  const borrowerName = referral.borrower?.name || 'a referral';
  const actorName = session?.user.name || 'Agent';
  const mcUserId = 
    referral.lender && typeof (referral.lender as any) === 'object'
      ? (referral.lender as any).userId ?? null
      : null;

  await createAdminAndMcNotifications(mcUserId, {
    type: 'status_change',
    referralId: referral._id,
    borrowerName,
    actorRole: session?.user.role ?? 'agent',
    actorName,
    content: activityContent,
  });

  if (shouldUpdateStatus) {
    const taskActorId = session ? session.user.id : (activityActorId ?? undefined);
    await generateAndReconcileAdminTasks({
      referralId: referral._id.toString(),
      trigger: 'referral.status_changed',
      actorId: taskActorId ?? undefined,
    }).catch((error) => {
      console.error('[Admin Tasks] Failed to reconcile tasks after contact-action status change:', error);
    });
  }

  // Check if this agent action should trigger an update request response notification
  const actorRole = session?.user.role ?? 'agent';
  if (actorRole === 'agent') {
    await maybeNotifyAdminsOnUpdateRequestResponse({
      referral: {
        _id: referral._id,
        lastAutoReminderSentAt: referral.lastAutoReminderSentAt,
        lastManualReminderSentAt: referral.lastManualReminderSentAt,
        lastUpdateRequestResponseNotifiedAt: referral.lastUpdateRequestResponseNotifiedAt,
        borrower: referral.borrower,
      },
      actorRole,
      actorName,
      actionAt: now,
      actionSummary: activityContent.toLowerCase(),
    });
  }

  const baseUrl = getReferralAppBaseUrl();
  const redirectUrl = baseUrl ? `${baseUrl}/referrals/${referral._id.toString()}?action=${action}` : null;

  if (redirectUrl) {
    return NextResponse.redirect(redirectUrl);
  }

  return NextResponse.json({ id: referral._id.toString(), action });
}
