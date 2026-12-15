'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { FubSendAction } from './fub-send-action';
import { ReferralAutomations } from './referral-automations';
import { buttonClasses } from '@/components/ui/button';
import { railCardClasses, railTextButtonClasses, railTitleClasses } from '@/components/referrals/referral-rail';
import { VERIFIED_FUB_DOMAIN } from '@/lib/intelligence/access-control';
import type { PanelActivity, PanelLink, PanelResponse } from '@/lib/intelligence/panel-response';

export function IntelligencePanel({ referralId, borrowerName, viewerRole, refreshKey = '' }: {
  referralId: string;
  borrowerName?: string;
  viewerRole?: 'admin' | 'manager';
  refreshKey?: string;
}) {
  const [access, setAccess] = useState<'loading' | 'allowed' | 'denied' | 'unavailable'>('loading');
  const [link, setLink] = useState<PanelLink | null>(null);
  const [activity, setActivity] = useState<PanelActivity>({ status: 'not_requested' });
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [linkRevision, setLinkRevision] = useState(0);
  const [automationRevision, setAutomationRevision] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const busy = useRef(false);
  const loadGeneration = useRef(0);

  const apply = useCallback((body: PanelResponse) => {
    if (body.access === 'denied') {
      setAccess('denied');
      setLink(null);
      setActivity({ status: 'not_requested' });
      return;
    }
    setAccess('allowed');
    setLink(body.link);
    setActivity(body.activity);
    if (body.link) setEditing(false);
  }, []);

  const load = useCallback(async (retry = false) => {
    const generation = ++loadGeneration.current;
    try {
      const response = await fetch(`/api/referrals/${referralId}/intelligence${retry ? '?retry=1' : ''}`, { cache: 'no-store' });
      const body = await response.json() as PanelResponse;
      if (generation !== loadGeneration.current) return;
      apply(body);
    } catch {
      if (generation !== loadGeneration.current) return;
      setAccess((current) => current === 'loading' ? 'unavailable' : current);
      setActivity({ status: 'unavailable' });
    }
  }, [apply, referralId]);

  // Give the background update time to finish without polling the activity service indefinitely.
  useEffect(() => {
    if (link?.stageSync?.state !== 'pending') return;
    const timers = [2500, 7000, 16000].map(ms => window.setTimeout(() => void load(), ms));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [load, link?.personId, link?.stageSync?.state]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || sending) return;
    busy.current = true;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/referrals/${referralId}/intelligence`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ participantKey: 'borrower', personId: draft.trim() }),
      });
      const body = await response.json().catch(() => null) as PanelResponse | null;
      if (body?.access === 'denied') {
        apply(body);
        return;
      }
      if (!response.ok || !body?.saved || !body.link?.personId) {
        setNotice("Couldn't save link.");
        return;
      }
      setLink(body.link);
      setLinkRevision((value) => value + 1);
      setActivity({ status: 'not_requested' });
      setEditing(false);
      setDraft('');
      await load();
    } catch {
      setNotice("Couldn't save link.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function removeLink() {
    if (busy.current || sending || !link) return;
    busy.current = true;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/referrals/${referralId}/intelligence`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ participantKey: 'borrower', personId: null }),
      });
      const body = await response.json().catch(() => null) as PanelResponse | null;
      if (body?.access === 'denied') {
        apply(body);
        return;
      }
      if (!response.ok || !body?.saved) {
        setNotice("Couldn't remove link.");
        return;
      }
      loadGeneration.current++;
      setLink(null);
      setLinkRevision((value) => value + 1);
      setActivity({ status: 'not_requested' });
      setEditing(false);
      setDraft('');
    } catch {
      setNotice("Couldn't remove link.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const showForm = access === 'allowed' && activity.status !== 'not_configured' && (editing || (!link && activity.status !== 'unavailable'));
  const linked = access === 'allowed' && link?.participantKey === 'borrower' && Number.isSafeInteger(link.personId) && link.personId > 0;
  return (
    <section className={`${railCardClasses} min-w-0 max-w-full`} aria-labelledby="intelligence-panel-title">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <h2 id="intelligence-panel-title" className={railTitleClasses}>Customer communication</h2>
        {linked && (
          <a
            className={`${railTextButtonClasses} col-start-1 row-start-2 inline-flex items-center gap-1 justify-self-start whitespace-nowrap sm:col-start-2 sm:row-start-1`}
            href={`https://${VERIFIED_FUB_DOMAIN}.followupboss.com/2/people/view/${link.personId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open in FUB <ArrowUpRight aria-hidden className="h-4 w-4" />
          </a>
        )}
        {access === 'allowed' && viewerRole === 'admin' && (
          <FubSendAction
            referralId={referralId}
            refreshKey={`${refreshKey}:${linkRevision}`}
            disabled={saving || editing || (!link && Boolean(draft.trim()))}
            linked={linked}
            sending={sending}
            onSendingChange={setSending}
            onRefresh={() => {
              setAutomationRevision((value) => value + 1);
              return load(true);
            }}
          />
        )}
      </div>
      <p className="mt-1 text-sm text-foreground-muted">Stored Follow Up Boss activity for the linked customer.</p>
      <ActivityBody access={access} link={link} activity={activity} onRetry={() => void load(true)} />
      {!editing && link?.stageTarget && (
        <div className="mt-2 text-sm">
          <SyncBuyerStage key={link.personId} referralId={referralId} link={link} onRefresh={() => void load(true)} />
        </div>
      )}
      {access === 'allowed' && link && !editing && activity.status !== 'not_configured' && (
        <ReferralAutomations
          key={`${referralId}:${link.personId}:${refreshKey}:${automationRevision}`}
          referralId={referralId}
          personId={link.personId}
          borrowerName={borrowerName}
        />
      )}
      {link && activity.status === 'not_configured' ? (
        <div className="mt-4 grid gap-2 text-sm">
          <p className="min-w-0 break-words">Linked to FUB contact {link.personId}</p>
          {process.env.NEXT_PUBLIC_VERCEL_ENV === 'preview' && (
            <a className="justify-self-start underline" href={`https://referrio.app/referrals/${encodeURIComponent(referralId)}`}>
              View activity on referrio.app
            </a>
          )}
        </div>
      ) : null}
      {link && activity.status !== 'not_configured' ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <p className="mr-auto min-w-0 break-words text-sm">Linked to FUB contact {link.personId}</p>
          <button className={buttonClasses({ variant: 'secondary', size: 'md' })} type="button" disabled={saving || sending} onClick={() => { setDraft(String(link.personId)); setEditing(true); setNotice(null); }}>Change</button>
          <button className={buttonClasses({ variant: 'secondary', size: 'md' })} type="button" disabled={saving || sending} onClick={() => void removeLink()}>Remove</button>
        </div>
      ) : null}
      {showForm ? (
        <form className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" onSubmit={save}>
          <label className="grid gap-1 text-sm">
            Follow Up Boss person id
            <input
              className="min-w-0 rounded-md border border-border bg-surface px-3 py-2"
              inputMode="numeric"
              autoComplete="off"
              value={draft}
              disabled={saving || sending}
              onChange={(event) => setDraft(event.target.value)}
              aria-describedby="intelligence-person-help"
            />
          </label>
          <div className="flex gap-2">
            {editing && (
              <button className={buttonClasses({ variant: 'secondary' })} type="button" disabled={saving} onClick={() => { setDraft(''); setEditing(false); setNotice(null); }}>Cancel</button>
            )}
            <button className={buttonClasses()} type="submit" disabled={saving || sending || !/^[1-9]\d*$/.test(draft.trim())}>
              {saving ? 'Saving…' : 'Save link'}
            </button>
          </div>
        </form>
      ) : null}
      {showForm ? <p id="intelligence-person-help" className="mt-2 text-xs text-foreground-muted">Enter the person id. A name, email, or phone number is not used.</p> : null}
      {notice ? <p className="mt-2 text-sm" role="status">{notice}</p> : null}
    </section>
  );
}

function SyncBuyerStage({ referralId, link, onRefresh }: { referralId: string; link: PanelLink; onRefresh: () => void }) {
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!link.stageTarget || link.stageSync?.state === 'pending' || link.stageSync?.state === 'shared') return null;
  async function sync() {
    setWorking(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/referrals/${referralId}/intelligence`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedPersonId: link.personId, expectedStage: link.stageTarget }),
      });
      if (!response.ok) setFailed(true);
      onRefresh();
    } catch {
      setFailed(true);
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      <button type="button" className={buttonClasses({ variant: 'secondary', size: 'sm' })} onClick={() => void sync()} disabled={working}>
        {working ? 'Updating…' : `Sync buyer to ${link.stageTarget}`}
      </button>
      {failed && <p role="alert">Check the linked buyer and try again.</p>}
    </>
  );
}

function ActivityBody({
  access,
  link,
  activity,
  onRetry,
}: {
  access: 'loading' | 'allowed' | 'denied' | 'unavailable';
  link: PanelLink | null;
  activity: PanelActivity;
  onRetry: () => void;
}) {
  if (access === 'loading') return <p className="mt-4 text-sm">Loading…</p>;
  if (access === 'denied') return <p className="mt-4 text-sm">You don&apos;t have access to this activity.</p>;
  if (access === 'unavailable' && !link) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <p>Activity couldn&apos;t load.</p>
        <button className={buttonClasses({ variant: 'secondary', size: 'sm' })} type="button" onClick={onRetry}>Retry activity</button>
      </div>
    );
  }
  if (activity.status === 'not_configured') {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <p>{link ? "This customer is linked. The FUB activity connection is unavailable here." : "The FUB activity connection is unavailable here."}</p>
        <button className={buttonClasses({ variant: 'secondary', size: 'sm' })} type="button" onClick={onRetry}>Retry activity</button>
      </div>
    );
  }
  if (!link) return <p className="mt-4 text-sm">This customer isn&apos;t linked.</p>;
  const sync = link.stageSync;
  const stageNotice = sync?.state === 'pending'
    ? 'Updating the buyer’s stage in FUB…'
    : sync?.state === 'retry'
      ? 'The buyer’s stage update is delayed. Referrio will retry automatically.'
      : sync?.state === 'shared'
        ? 'Stage unchanged. Another buyer referral uses this FUB contact. Check both links before moving it to Nurture or Trash.'
        : null;
  if (activity.status === 'unavailable' || activity.status === 'not_requested') {
    if (activity.status === 'not_requested') return null;
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <p>Activity couldn&apos;t load.</p>
        {stageNotice && <p role="status">{stageNotice}</p>}
        <button className={buttonClasses({ variant: 'secondary', size: 'sm' })} type="button" onClick={onRetry}>Retry activity</button>
      </div>
    );
  }
  if (activity.status === 'not_found') return <p className="mt-4 text-sm">This contact isn&apos;t in the stored records.</p>;
  return (
    <div className="mt-4 grid min-w-0 gap-3 break-words text-sm">
      <dl>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <dt className="font-semibold">FUB stage</dt>
          <dd>{sync?.state === 'confirmed' ? sync.stage : activity.personStage ?? 'Unavailable'}</dd>
        </div>
      </dl>
      {stageNotice && <p role="status">{stageNotice}</p>}
      {sync?.state === 'confirmed' && sync.stage !== activity.personStage && (
        <p className="text-xs text-foreground-muted">FUB confirmed this stage at {new Date(sync.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. Stored activity may take a few minutes to catch up.</p>
      )}
      {activity.status === 'no_activity' ? (
        <>
          <p>No activity is stored for this contact.</p>
          <CoverageDetail detail={activity.coverageDetail} />
        </>
      ) : <ReadyActivity activity={activity} />}
    </div>
  );
}

function ReadyActivity({ activity }: { activity: Extract<PanelActivity, { status: 'ready' }> }) {
  const latest = activity.latest;
  return (
    <>
      {banner(activity) ? <p>{banner(activity)}</p> : null}
      <p><span className="font-semibold">Latest communication. </span>{latest ? `${label(latest.channel)} ${latest.direction}, ${latest.displayTime}` : 'No occurrence time is stored.'}</p>
      <p><span className="font-semibold">Follow-up. </span>{activity.followUp?.nextAction ?? 'Current follow-up status is unknown.'}</p>
      <p><span className="font-semibold">Referral agent. </span>{activity.referrioAgent ?? 'No referral agent is assigned.'}</p>
      <p><span className="font-semibold">Follow Up Boss assigned agent. </span>{activity.fubAssignedUser ? `${activity.fubAssignedUser.name} (${activity.fubAssignedUser.id})` : 'No assigned agent is stored.'}</p>
      {activity.agentsDiffer ? <p>The referral agent and the Follow Up Boss assigned agent are not the same person.</p> : null}
      <div>
        <p className="font-semibold">Projected closing</p>
        {activity.projectedClosings.length > 0 ? (
          <ul className="mt-1 list-disc pl-5">
            {activity.projectedClosings.map((closing) => (
              <li key={`${closing.display}-${closing.stage ?? 'stage'}`}>{closing.display}{closing.stage ? `, ${closing.stage}` : ''}. Projection.</li>
            ))}
          </ul>
        ) : <p>No projected closing is stored.</p>}
      </div>
      <CoverageDetail detail={activity.coverageDetail} />
    </>
  );
}

function banner(activity: Extract<PanelActivity, { status: 'ready' }>): string | null {
  if (activity.freshnessNote !== 'Read from stored records.') return activity.freshnessNote;
  return activity.incomplete ? 'Some stored activity may be missing.' : null;
}

function CoverageDetail({ detail }: { detail: string | null }) {
  if (!detail) return null;
  return (
    <details className="min-w-0">
      <summary>Coverage</summary>
      <p className="mt-1 break-words text-foreground-muted">{detail}</p>
    </details>
  );
}

function label(channel: string): string {
  switch (channel) {
    case 'call':
      return 'Call';
    case 'text':
      return 'Text';
    case 'email':
      return 'Email';
    default:
      return 'Communication';
  }
}
