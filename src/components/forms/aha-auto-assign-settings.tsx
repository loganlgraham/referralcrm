'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { AhaRoutingGuide } from '@/components/referrals/routing-preview';
import { FieldGroup } from '@/components/ui/field-group';
import { cn } from '@/lib/cn';

const endpoint = '/api/admin/aha-auto-assign';
const title = 'Auto-assign AHA leads';

type Setting = { enabled: boolean; production: boolean; live: boolean };

async function loadSetting(): Promise<Setting | null> {
  const response = await fetch(endpoint, { cache: 'no-store' });
  if (response.status === 403) return null;
  if (!response.ok) throw new Error('Unable to load auto-assignment.');
  return response.json();
}

export function AhaAutoAssignSettings() {
  const { data, error, mutate } = useSWR(endpoint, loadSetting);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function change(enabled: boolean) {
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (!response.ok) throw new Error();
      await mutate(await response.json(), { revalidate: false });
    } catch {
      setMessage('Could not confirm the change. Check the switch and try again.');
      await mutate();
    } finally {
      setSaving(false);
    }
  }

  if (data === null) return null;
  if (error || !data) {
    return (
      <FieldGroup title={title}>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            Could not load auto-assignment.{' '}
            <button type="button" className="underline" onClick={() => void mutate()}>Try again</button>
          </p>
        ) : <p className="text-sm text-foreground-muted">Loading…</p>}
      </FieldGroup>
    );
  }

  const { enabled, production, live } = data;
  return (
    <FieldGroup
      title={title}
      action={
        <button
          type="button"
          role="switch"
          aria-label="Auto-assign AHA email leads"
          aria-checked={enabled}
          aria-busy={saving}
          aria-describedby="aha-auto-assign-description"
          disabled={saving || !production || (!enabled && !live)}
          onClick={() => void change(!enabled)}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg px-1 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="w-6 text-right" aria-live="polite">{saving ? '…' : enabled ? 'On' : 'Off'}</span>
          <span aria-hidden className={cn('flex h-6 w-11 items-center rounded-full p-0.5 transition-colors', enabled ? 'bg-primary' : 'bg-border-strong')}>
            <span className={cn('h-5 w-5 rounded-full bg-white shadow-sm transition-transform', enabled && 'translate-x-5')} />
          </span>
        </button>
      }
    >
      <div id="aha-auto-assign-description" className="space-y-1 text-sm">
        <p className="text-foreground">
          When enabled, Referrio uses the active 100-point model to pair new AHA email leads and sends each lead to the selected agent in Follow Up Boss.
        </p>
        <p className="text-foreground-muted">When off, the same model suggests an agent. You choose who to assign and when to send to Follow Up Boss.</p>
        <p className="text-foreground-muted">Leads stay in the manual queue if no agent has enough referral history and a verified Follow Up Boss link. Existing assignments stay unchanged.</p>
        <p className="text-foreground-muted">Stays on until you turn it off. AHA OOS leads still go to Kristen in Follow Up Boss.</p>
        <details className="pt-1 text-xs text-foreground-muted">
          <summary className="cursor-pointer font-medium">How agents are ranked</summary>
          <AhaRoutingGuide />
        </details>
        {!production ? (
          <p className="text-foreground-muted">Open referrio.app to change this setting.</p>
        ) : !live ? (
          <p className="text-danger">Auto-assignment is paused while Follow Up Boss is unavailable.</p>
        ) : null}
        {message ? <p role="alert" className="text-danger">{message}</p> : null}
      </div>
    </FieldGroup>
  );
}
