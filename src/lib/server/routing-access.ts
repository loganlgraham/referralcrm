import { Types } from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';

import { getCurrentSession } from '@/lib/auth';
import { storedAccountStatus } from '@/lib/intelligence/access-control';
import { sameOriginRequest } from '@/lib/intelligence/panel';
import { connectMongo } from '@/lib/mongoose';
import { Agent } from '@/models/agent';
import { User } from '@/models/user';

export function routingJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

type Denied = { error: NextResponse };

export async function authorizeRoutingUser(
  request: NextRequest,
  role: 'admin' | 'agent',
): Promise<{ userId: string } | Denied> {
  const denied = () => ({ error: routingJson({ error: 'Access denied.' }, 403) });
  if (!sameOriginRequest({
    requestOrigin: request.headers.get('origin'),
    pageOrigin: request.nextUrl.origin,
    fetchSite: request.headers.get('sec-fetch-site'),
  })) return denied();

  const session = await getCurrentSession();
  const userId = session?.user?.id;
  if (!userId || !Types.ObjectId.isValid(userId)) {
    return { error: routingJson({ error: 'Sign in to continue.' }, 401) };
  }
  if (session.user.role !== role) return denied();

  await connectMongo();
  // Reject revoked or disabled accounts even if the session still has the old role.
  const account = await User.collection.findOne(
    { _id: new Types.ObjectId(userId) },
    { projection: { role: 1, disabled: 1, active: 1, status: 1 } },
  );
  if (account?.role !== role || storedAccountStatus({
    disabled: account.disabled, active: account.active, status: account.status,
  }) !== 'active') return denied();
  return { userId };
}

type RoutingAgent = { _id: Types.ObjectId; name: string };

export async function authorizeRoutingAgent(
  request: NextRequest,
  agentId: string,
): Promise<{ userId: string; agent: RoutingAgent } | Denied> {
  const auth = await authorizeRoutingUser(request, 'admin');
  if ('error' in auth) return auth;
  const agent = Types.ObjectId.isValid(agentId)
    ? await Agent.findOne({ _id: agentId, ahaDesignation: 'AHA' }).select('name').lean<RoutingAgent | null>()
    : null;
  if (!agent) return { error: routingJson({ error: 'AHA agent not found.' }, 404) };
  return { userId: auth.userId, agent };
}
