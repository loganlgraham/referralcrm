import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';

import { getLostReasonLabel } from '@/constants/referrals';
import { connectMongo } from '@/lib/mongoose';
import { Activity } from '@/models/activity';
import { createActivitySchema } from '@/utils/validators';
import { getCurrentSession } from '@/lib/auth';
import { canViewReferral } from '@/lib/rbac';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';
import { resolveActivityActor } from '@/lib/server/activities';
import { createAdminNotifications } from '@/lib/server/notifications';
import { buildReferralLink, getReferralAppBaseUrl } from '@/lib/referral-links';
import { isTransactionalEmailConfigured, sendTransactionalEmail } from '@/lib/email';
import { renderNoteEmail } from '@/lib/email-templates/referral-ops';
import { parseStatusActivityLabel } from '@/utils/status-activity';

interface Params {
  params: { id: string };
}

type LeanActivity = {
  _id: Types.ObjectId;
  referralId: Types.ObjectId;
  actor: 'Agent' | 'MC' | 'Admin' | 'System';
  actorId?: Types.ObjectId | null;
  channel: 'call' | 'sms' | 'email' | 'note' | 'status' | 'update';
  content: string;
  createdAt: Date;
  updatedAt: Date;
};

type LeanUser = {
  _id: Types.ObjectId;
  name?: string | null;
  email?: string | null;
};

type LeanAgentRef =
  | Types.ObjectId
  | string
  | null
  | {
      _id?: Types.ObjectId | string | null;
      userId?: Types.ObjectId | string | null;
    };

type LeanReferralAccess = {
  status?: string;
  lostReason?: string | null;
  lostReasonSource?: string | null;
  audit?: { field: string; timestamp: Date; newValue: unknown; previousValue: unknown }[];
  assignedAgent?: LeanAgentRef;
  buySideAgent?: LeanAgentRef;
  sellSideAgent?: LeanAgentRef;
  lender?: LeanAgentRef;
  notes?: {
    authorRole?: string | null;
    content?: string | null;
    createdAt?: Date | string | null;
    hiddenFromAgent?: boolean;
    hiddenFromMc?: boolean;
  }[];
  org: 'AFC' | 'AHA';
  deletedAt?: Date | null;
};

const NOTE_ACTIVITY_DEDUPE_WINDOW_MS = 15_000;
type DeliveryFailureReason = 'missing_configuration' | 'no_recipients' | 'unknown';

const normalizeRoleToActivityActor = (role: string | null | undefined) => {
  if (role === 'agent') {
    return 'Agent';
  }
  if (role === 'admin') {
    return 'Admin';
  }
  if (role === 'mc' || role === 'manager') {
    return 'MC';
  }
  return 'System';
};

const matchesHiddenNoteActivity = (
  activity: LeanActivity,
  note: NonNullable<LeanReferralAccess['notes']>[number]
) => {
  const noteCreatedAt =
    note.createdAt instanceof Date ? note.createdAt.getTime() : new Date(note.createdAt ?? '').getTime();
  if (!Number.isFinite(noteCreatedAt)) {
    return false;
  }

  return (
    activity.channel === 'note' &&
    activity.content.trim() === (note.content ?? '').trim() &&
    activity.actor === normalizeRoleToActivityActor(note.authorRole) &&
    Math.abs(activity.createdAt.getTime() - noteCreatedAt) <= NOTE_ACTIVITY_DEDUPE_WINDOW_MS
  );
};

const serializeActivity = (
  activity: LeanActivity,
  actorNameById: Map<string, string>
) => ({
  ...activity,
  _id: activity._id.toString(),
  referralId: activity.referralId.toString(),
  actorId: activity.actorId ? activity.actorId.toString() : null,
  actorName: activity.actorId ? actorNameById.get(activity.actorId.toString()) ?? activity.actor : activity.actor,
});

// Both the referral and payment routes audit the status and reason at the
// same instant, then log the activity after saving. Match by that transition
// so reopening and losing a referral again doesn't rewrite earlier reasons.
function timelineLosses(referral: LeanReferralAccess, activities: LeanActivity[]) {
  const losses = new Map<LeanActivity, { label: string | null; inferred: boolean; current: boolean }>();
  const audit = (referral.audit ?? []).filter((entry) => entry?.timestamp instanceof Date);
  const transitions = audit
    .filter((entry) => entry.field === 'status' && entry.previousValue !== entry.newValue)
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  const reasons = new Map(
    audit.filter((entry) => entry.field === 'lostReason').map((entry) => [entry.timestamp.getTime(), entry])
  );

  let latest = true;
  for (const activity of activities) {
    if (activity.channel !== 'status') continue;
    const status = parseStatusActivityLabel(activity.content);
    if (!status) continue;
    if (status === 'Lost') {
      const index = transitions.findIndex((entry) => entry.timestamp <= activity.createdAt);
      const current = latest && referral.status === 'Lost' &&
        (transitions.length === 0 || (index === 0 && transitions[index].newValue === 'Lost'));
      let label = current ? getLostReasonLabel(referral.lostReason) : null;
      if (!label && transitions[index]?.newValue === 'Lost') {
        const lost = transitions[index];
        const reopened = transitions[index - 1];
        label = getLostReasonLabel(reasons.get(lost.timestamp.getTime())?.newValue);
        if (!label && reopened?.previousValue === 'Lost') {
          label = getLostReasonLabel(reasons.get(reopened.timestamp.getTime())?.previousValue);
        }
      }
      losses.set(activity, { label, current, inferred: current && referral.lostReasonSource === 'inferred' });
    }
    latest = false;
  }
  return losses;
}

export async function GET(_: NextRequest, { params }: Params): Promise<NextResponse> {
  const session = await getCurrentSession();
  if (!session) {
    return new NextResponse('Unauthorized', { status: 401 });
  }
  await connectMongo();
  const isAdmin = session.user.role === 'admin';
  const lossFields = isAdmin
    ? ' status lostReason lostReasonSource audit.field audit.timestamp audit.newValue audit.previousValue'
    : '';
  const referral = await Referral.findById(params.id)
    .select(`assignedAgent buySideAgent sellSideAgent lender notes org deletedAt${lossFields}`)
    .populate('assignedAgent', 'userId')
    .populate('buySideAgent', 'userId')
    .populate('sellSideAgent', 'userId')
    .populate('lender', 'userId')
    .lean<LeanReferralAccess>();
  if (!referral) {
    return new NextResponse('Not found', { status: 404 });
  }
  if (referral.deletedAt) {
    return new NextResponse('Not found', { status: 404 });
  }
  const accessScope = {
    assignedAgent: referral.assignedAgent,
    buySideAgent: referral.buySideAgent,
    sellSideAgent: referral.sellSideAgent,
    lender: referral.lender,
    org: referral.org
  };
  if (!canViewReferral(session, accessScope)) {
    return new NextResponse('Forbidden', { status: 403 });
  }
  // The full timeline (notes, emails, calls) stays admin-only. Other roles who
  // can open the referral only receive status moves for their own activity card.
  const activityFilter = isAdmin
    ? { referralId: params.id }
    : { referralId: params.id, channel: 'status' as const };
  const activities = await Activity.find(activityFilter)
    .sort({ createdAt: -1 })
    .lean<LeanActivity[]>(); // array of LeanActivity

  const hiddenNotes = Array.isArray(referral.notes)
    ? referral.notes.filter((note) => {
        if (session.user.role === 'agent') {
          return Boolean(note.hiddenFromAgent);
        }
        if (session.user.role === 'mc') {
          return Boolean(note.hiddenFromMc);
        }
        return false;
      })
    : [];

  const visibleActivities =
    hiddenNotes.length === 0
      ? activities
      : activities.filter((activity) => !hiddenNotes.some((note) => matchesHiddenNoteActivity(activity, note)));

  const actorIds = Array.from(
    new Set(
      visibleActivities
        .map((activity) => activity.actorId?.toString())
        .filter((actorId): actorId is string => Boolean(actorId))
    )
  );
  const actors = actorIds.length
    ? await User.find({ _id: { $in: actorIds } })
        .select('name email')
        .lean<LeanUser[]>()
    : [];
  const actorNameById = new Map(
    actors.map((actor) => [
      actor._id.toString(),
      actor.name?.trim() || actor.email?.trim() || 'Team Member',
    ])
  );

  const losses = isAdmin ? timelineLosses(referral, visibleActivities) : null;
  return NextResponse.json(visibleActivities.map((activity) => ({
    ...serializeActivity(activity, actorNameById),
    loss: losses?.get(activity),
  })));
}

export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const session = await getCurrentSession();
  if (!session) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const body = await request.json();
  const parsed = createActivitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 });
  }

  await connectMongo();
  const referral = await Referral.findById(params.id)
    .select('assignedAgent buySideAgent sellSideAgent lender org deletedAt borrower')
    .populate('assignedAgent', 'userId')
    .populate('buySideAgent', 'userId')
    .populate('sellSideAgent', 'userId')
    .populate('lender', 'userId name email')
    .lean<LeanReferralAccess & { borrower?: { name?: string } }>();
  if (!referral) {
    return new NextResponse('Not found', { status: 404 });
  }
  if (referral.deletedAt) {
    return new NextResponse('Not found', { status: 404 });
  }
  const accessScope = {
    assignedAgent: referral.assignedAgent,
    buySideAgent: referral.buySideAgent,
    sellSideAgent: referral.sellSideAgent,
    lender: referral.lender,
    org: referral.org
  };
  const canView = canViewReferral(session, accessScope);
  if (!canView) {
    return new NextResponse('Forbidden', { status: 403 });
  }
  const activity = await Activity.create({
    referralId: params.id,
    actor: resolveActivityActor(session.user.role),
    actorId: session.user.id,
    channel: parsed.data.channel,
    content: parsed.data.content
  });

  const requestedTargets = new Set(parsed.data.emailTargets ?? []);
  let emailedTargets: ('mc')[] = [];
  let deliveryFailed = false;
  let deliveryFailureReason: DeliveryFailureReason | undefined;

  if (parsed.data.channel === 'note' && session.user.role === 'agent' && requestedTargets.has('mc')) {
    const lender =
      referral.lender && typeof referral.lender === 'object' && !Array.isArray(referral.lender)
        ? referral.lender
        : null;
    const lenderEmail =
      lender && 'email' in lender && typeof lender.email === 'string' ? lender.email.trim() : '';
    const lenderName =
      lender && 'name' in lender && typeof lender.name === 'string' && lender.name.trim()
        ? lender.name.trim()
        : 'MC';

    if (!isTransactionalEmailConfigured()) {
      deliveryFailed = true;
      deliveryFailureReason = 'missing_configuration';
    } else if (!lenderEmail) {
      deliveryFailed = true;
      deliveryFailureReason = 'no_recipients';
    } else {
      const baseUrl = getReferralAppBaseUrl();
      const referralLink = baseUrl ? buildReferralLink(params.id) : undefined;
      const borrowerName = referral.borrower?.name ?? 'this referral';
      const authorName = session.user.name || session.user.email || 'A team member';
      const plainContent = parsed.data.content;

      const rendered = renderNoteEmail({
        authorName,
        borrowerName,
        plainContent,
        recipientName: lenderName,
        referralLink,
      });

      const delivered = await sendTransactionalEmail({
        to: [lenderEmail],
        subject: `New note on ${borrowerName}`,
        html: rendered.html,
        text: rendered.text,
      });

      if (delivered) {
        emailedTargets = ['mc'];
      } else {
        deliveryFailed = true;
        deliveryFailureReason = 'unknown';
      }
    }
  }

  await Referral.findByIdAndUpdate(params.id, { $set: { updatedAt: new Date() } });

  // Create notifications for admins if this is an email activity from non-admin
  if (parsed.data.channel === 'email' && activity.actor !== 'Admin') {
    const actorName = session.user.name || session.user.email || 'A team member';
    const borrowerName = referral.borrower?.name || 'a referral';
    await createAdminNotifications({
      type: 'email_response',
      referralId: params.id,
      borrowerName,
      actorRole: session.user.role,
      actorName,
      content: `${actorName} responded via email to ${borrowerName}`,
    });
  }

  return NextResponse.json(
    {
      id: activity._id.toString(),
      emailedTargets,
      deliveryFailed,
      deliveryFailureReason
    },
    { status: 201 }
  );
}
