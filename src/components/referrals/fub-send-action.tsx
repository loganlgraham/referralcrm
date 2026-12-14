'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FubDesignationDialog } from './fub-designation-dialog';
import type { FubReferralRoute } from '@/lib/referral-routing';
import type { MockFubApprovalPreview } from '@/lib/server/mock-fub-send';
import type { MockFubApprovalResult } from '@/lib/fub/mock-fub-orchestrator';

type Action =
  | { kind: 'loading' | 'blocked' | 'check' | 'sent'; message?: string }
  | { kind: 'review'; message: string }
  | { kind: 'push' | 'retry' | 'update'; preview: MockFubApprovalPreview; message?: string };

type Outcome = { status?: MockFubApprovalResult['status']; message?: string | null };

const labels: Record<Action['kind'], string> = {
  loading: 'Push to FUB',
  blocked: 'Push to FUB',
  push: 'Push to FUB',
  review: 'Update FUB',
  update: 'Update FUB',
  retry: 'Retry',
  check: 'Check status',
  sent: 'Sent to FUB',
};

const contacts = new Intl.ListFormat('en', { type: 'conjunction' });

function contactSummary({ updates, waitingFor, designation }: MockFubApprovalPreview) {
  const summary = [
    updates?.length ? `Ready to add ${contacts.format(updates)} details.` : '',
    waitingFor?.length ? `Waiting for ${contacts.format(waitingFor)} details.` : '',
  ].filter(Boolean).join(' ');
  return designation === 'AGIT' && !summary.includes('AGIT')
    ? `AGIT referral. ${summary}`.trim()
    : summary;
}

function actionFor(preview: MockFubApprovalPreview, failure?: string | null): Action {
  const { attemptStatus, mappingState } = preview;
  if (preview.review) {
    return { kind: attemptStatus || preview.updates?.length ? 'review' : 'blocked', message: preview.review };
  }
  if (preview.updates?.length && (attemptStatus === 'success' || attemptStatus === null)) {
    return { kind: 'update', preview, message: contactSummary(preview) };
  }
  switch (attemptStatus) {
    case 'success':
      return { kind: 'sent', message: contactSummary(preview) };
    case 'running':
    case 'pending':
      return { kind: 'check', message: 'The FUB send is still in progress.' };
    case 'ambiguous':
      return { kind: 'check', message: 'FUB hasn’t confirmed the result. Review the customer in FUB before taking further action.' };
    case 'partial_failure':
    case null: {
      if (attemptStatus === null && preview.needsDesignation) return { kind: 'push', preview };
      const name = preview.fubAssigneeName || preview.selectedAgentName;
      if (mappingState !== 'ready') {
        return {
          kind: 'blocked',
          message: mappingState === 'ambiguous'
            ? `More than one FUB account matches ${name}. Confirm the correct account before sending.`
            : `Verify the Follow Up Boss account for ${name} before sending.`,
        };
      }
      return attemptStatus === 'partial_failure'
        ? { kind: 'retry', preview, message: failure || 'The send stopped early. Retry to finish the remaining steps.' }
        : { kind: 'push', preview };
    }
    default: {
      const unexpected: never = attemptStatus;
      throw new Error(`Unknown FUB send status ${unexpected}`);
    }
  }
}

export function FubSendAction({
  referralId, refreshKey, disabled, linked, onRefresh, sending, onSendingChange,
}: {
  referralId: string;
  refreshKey: string;
  disabled: boolean;
  linked: boolean;
  onRefresh: () => Promise<void>;
  sending: boolean;
  onSendingChange: (sending: boolean) => void;
}) {
  const url = `/api/referrals/${referralId}/fub-send`;
  const [action, setAction] = useState<Action>({ kind: 'loading' });
  const [choosing, setChoosing] = useState(false);
  const busy = useRef(false);
  const generation = useRef(0);
  const load = useCallback(async (outcome?: Outcome) => {
    const current = ++generation.current;
    setChoosing(false);
    if (!outcome) setAction({ kind: 'loading' });
    try {
      const response = await fetch(url, { cache: 'no-store' });
      const body = await response.json();
      if (current !== generation.current) return;
      if (!response.ok) {
        const unavailable = body.code === 'fixture_unavailable';
        setAction({
          kind: unavailable || response.status < 500 ? 'blocked' : 'check',
          message: unavailable ? 'Sending to FUB is unavailable in this environment.' : body.error || 'Couldn’t check the FUB send.',
        });
        return;
      }
      if (!body.approvalKey && !body.review) throw new Error();
      const next = actionFor(body, outcome?.message);
      // An interrupted response must never offer another write until the result is known.
      if (outcome && outcome.status !== 'success' && outcome.status !== 'partial_failure' &&
          (next.kind === 'push' || next.kind === 'update' || next.kind === 'retry')) {
        setAction({ kind: 'check', message: outcome.message || 'Couldn’t confirm the FUB send. Check its status before trying again.' });
      } else {
        setAction(next);
      }
    } catch {
      if (current === generation.current) setAction({ kind: 'check', message: 'Couldn’t check the FUB send.' });
    }
  }, [url]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function handleClick(designation?: FubReferralRoute) {
    if (disabled || busy.current) return;
    if (action.kind === 'check') {
      await Promise.all([load(), onRefresh()]);
      return;
    }
    if (action.kind !== 'push' && action.kind !== 'retry' && action.kind !== 'update') return;
    const requiresChoice = action.kind === 'push' && action.preview.needsDesignation;
    if (requiresChoice && !designation) {
      setChoosing(true);
      return;
    }
    setChoosing(false);
    busy.current = true;
    onSendingChange(true);
    const outcome: Outcome = {};
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvalKey: action.preview.approvalKey, ...(requiresChoice ? { designation } : {}) }),
      });
      const body: MockFubApprovalResult & { error?: string } = await response.json();
      if (response.ok) outcome.status = body.status;
      outcome.message = body.error || body.steps?.find(step => step.status === 'failed')?.errorMessage;
    } catch {
      outcome.message = 'Couldn’t confirm the FUB send. Check its status before trying again.';
    } finally {
      // A saved contact can outlive a failed step. Read both the link and the latest contact details.
      await Promise.all([load(outcome), onRefresh()]);
      busy.current = false;
      onSendingChange(false);
    }
  }

  const sent = action.kind === 'sent';
  const label = sending ? 'Sending…' : labels[action.kind];
  const message = sent && !linked ? 'Review the customer’s FUB ID to restore the link.' : action.message;
  return (
    <>
      <Button
        className="col-start-2 row-start-1 justify-self-end sm:col-start-3"
        size="sm"
        variant={sent || action.kind === 'check' ? 'secondary' : 'primary'}
        leadingIcon={sent ? <Check aria-hidden className="h-4 w-4" /> : undefined}
        loading={sending}
        disabled={disabled || sent || action.kind === 'blocked' || action.kind === 'review' || action.kind === 'loading'}
        aria-haspopup={action.kind === 'push' && action.preview.needsDesignation ? 'dialog' : undefined}
        onClick={() => void handleClick()}
      >
        {label}
      </Button>
      {!sending && message && (
        <p className="col-span-full text-sm text-foreground-muted" role="status">{message}</p>
      )}
      {choosing && !disabled && (
        <FubDesignationDialog onCancel={() => setChoosing(false)} onConfirm={value => void handleClick(value)} />
      )}
    </>
  );
}
