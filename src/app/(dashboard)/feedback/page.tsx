import { redirect } from 'next/navigation';
import { getCurrentSession } from '@/lib/auth';
import { FeedbackDashboard } from '@/components/feedback/feedback-dashboard';

export const metadata = { title: 'Feedback & Insights | Referrio' };

export default async function FeedbackPage() {
  const session = await getCurrentSession();
  if (session?.user?.role !== 'admin') redirect('/referrals');
  return <FeedbackDashboard />;
}
