import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, Mail } from 'lucide-react';
import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { isSurveySandbox } from '@/lib/server/survey-sandbox';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function TestInbox() {
  if (!isSurveySandbox() || (await getCurrentSession())?.user.role !== 'admin')
    notFound();
  const { connection } = await connectMongo();
  const [messages, examples] = await Promise.all([
    connection
      .collection('survey_inbox')
      .find()
      .sort({ sentAt: -1 })
      .limit(50)
      .toArray(),
    connection.collection('survey_examples').find().sort({ i: 1 }).toArray(),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Local testing"
        title="Survey lab"
        description="Open a sample referral and choose Send surveys under Team. Return here to answer each invitation."
        actions={
          <Link className={buttonClasses()} href="/feedback">
            Feedback &amp; insights
          </Link>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-surface-raised shadow-card">
          <h2 className="p-5 text-lg font-semibold">Sample referrals</h2>
          {examples.map((row) => (
            <Link
              className="flex items-center justify-between border-t border-border px-5 py-3 hover:bg-surface-muted"
              key={String(row.id)}
              href={`/referrals/${row.id}`}
              prefetch={false}
            >
              <div>
                <p className="text-sm font-semibold">{row.name}</p>
                <p className="text-sm text-foreground-muted">
                  {row.description}
                </p>
              </div>
              <ChevronRight className="h-4 w-4" />
            </Link>
          ))}
        </section>
        <section className="rounded-card border border-border bg-surface-raised shadow-card">
          <div className="flex items-center justify-between px-5 py-4">
            <h2 className="text-lg font-semibold">
              Test inbox ({messages.length})
            </h2>
            <a
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              href="/survey-lab"
            >
              Refresh
            </a>
          </div>
          {!messages.length && (
            <div className="space-y-2 border-t border-border px-5 py-8 text-center text-sm text-foreground-muted">
              <Mail className="mx-auto h-6 w-6" />
              <p>Invitations and courtesy copies will appear here.</p>
            </div>
          )}
          {messages.map((row) => {
            const path = row.text.match(
              /\/nps\/survey\?token=[a-zA-Z0-9_-]+/,
            )?.[0];
            return (
              <article
                key={String(row._id)}
                className="space-y-2 border-t border-border p-5 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="break-all">{row.to.join(', ')}</strong>
                  {path && (
                    <a
                      className={buttonClasses({ size: 'sm' })}
                      href={path}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Answer survey
                    </a>
                  )}
                </div>
                <details>
                  <summary className="cursor-pointer text-foreground-muted">
                    {row.subject}
                  </summary>
                  <iframe
                    title={row.subject}
                    sandbox=""
                    srcDoc={row.html}
                    className="mt-3 h-96 w-full rounded-lg border border-border"
                  />
                </details>
              </article>
            );
          })}
        </section>
      </div>
    </>
  );
}
