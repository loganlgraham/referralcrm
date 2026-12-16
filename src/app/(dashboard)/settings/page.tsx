import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SettingsForm } from '@/components/forms/settings-form';
import { getCurrentSession } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Settings | Referral CRM'
};

export default async function SettingsPage() {
  const session = await getCurrentSession();
  if (session?.user.role !== 'admin') redirect('/referrals');

  return (
    <div className="max-w-5xl">
      <SettingsForm />
    </div>
  );
}
