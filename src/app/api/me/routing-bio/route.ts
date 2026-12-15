import { Types } from 'mongoose';
import { NextRequest } from 'next/server';
import { z } from 'zod';

import { authorizeRoutingUser, routingJson } from '@/lib/server/routing-access';
import { readRoutingBio, saveRoutingBio } from '@/lib/server/routing-profiles';
import { Agent } from '@/models/agent';

export const dynamic = 'force-dynamic';

const bioSchema = z.object({ bio: z.string().max(4000).trim() }).strict();

async function handle(request: NextRequest) {
  try {
    const auth = await authorizeRoutingUser(request, 'agent');
    if ('error' in auth) return auth.error;
    const agent = await Agent.findOne({ userId: auth.userId }).select('_id').lean<{ _id: Types.ObjectId } | null>();
    if (!agent) return routingJson({ error: 'No linked agent profile found.' }, 404);
    const agentId = String(agent._id);
    if (request.method === 'GET') {
      const { bio } = await readRoutingBio(agentId);
      return routingJson({ bio });
    }

    const parsed = bioSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return routingJson({ error: 'Enter a bio of up to 4,000 characters.' }, 422);
    if (!(await saveRoutingBio(agentId, parsed.data.bio))) {
      return routingJson({ error: 'Your profile changed. Try saving again.' }, 409);
    }
    return routingJson({ bio: parsed.data.bio });
  } catch {
    return routingJson({ error: 'Your bio is unavailable. Try again.' }, 500);
  }
}

export { handle as GET, handle as PUT };
