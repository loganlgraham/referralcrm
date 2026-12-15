import { notFound } from 'next/navigation';
import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { isSurveySandbox } from '@/lib/server/survey-sandbox';
import { Agent } from '@/models/agent';
import { Referral } from '@/models/referral';
import { RoutingLab } from './routing-lab';

export const dynamic = 'force-dynamic';

export default async function RoutingLabPage() {
  if (!isSurveySandbox() || process.env.ROUTING_LAB !== '1' || (await getCurrentSession())?.user.role !== 'admin') notFound();
  await connectMongo();
  const [referral, agents] = await Promise.all([
    Referral.findOne({ 'inboundEmail.messageId': 'routing-example' }).select('_id'),
    Agent.find({ ahaDesignation: 'AHA' }).sort({ name: 1 }).select('_id name'),
  ]);
  if (!referral || !agents.length) notFound();
  return <RoutingLab referralId={String(referral._id)} agents={agents.map(a => ({ name: String(a.name), id: String(a._id) }))} />;
}
