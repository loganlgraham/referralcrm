'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { MockFubApprovalPreview } from '@/lib/server/mock-fub-send';
import type { MockFubApprovalResult } from '@/lib/fub/mock-fub-orchestrator';

type Action =
  | { kind: 'loading' | 'blocked' | 'check' | 'sent'; message?: string }
  | { kind: 'push' | 'retry'; preview: MockFubApprovalPreview; message?: string };

function actionFor(preview: MockFubApprovalPreview, failure?: string | null): Action {
  const { attemptStatus, mappingState } = preview;
  switch (attemptStatus) {
    case 'success':
      return { kind: 'sent' };
    case 'running':
    case 'pending':
      return { kind: 'check', message: 'The FUB send is still in progress.' };
    case 'ambiguous':
      return { kind: 'check', message: 'FUB hasn’t confirmed the result. Review the customer in FUB before taking further action.' };
    case 'partial_failure':
    case null: {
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
  const busy = useRef(false);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setAction({ kind: 'loading' });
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
      if (!body.approvalKey) throw new Error();
      setAction(actionFor(body));
    } catch {
      if (current === generation.current) setAction({ kind: 'check', message: 'Couldn’t check the FUB send.' });
    }
  }, [url]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function handleClick() {
    if (disabled || busy.current) return;
    if (action.kind === 'check') {
      await Promise.all([load(), onRefresh()]);
      return;
    }
    if (action.kind !== 'push' && action.kind !== 'retry') return;
    busy.current = true;
    onSendingChange(true);
    const current = ++generation.current;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvalKey: action.preview.approvalKey }),
      });
      const body: MockFubApprovalResult & { error?: string } = await response.json();
      if (current !== generation.current) return;
      if (!response.ok || !body.status) {
        setAction({ kind: 'check', message: body.error || 'Couldn’t confirm the FUB send.' });
        return;
      }
      const failure = body.steps?.find(step => step.status === 'failed')?.errorMessage;
      setAction(actionFor({ ...action.preview, attemptStatus: body.status }, failure));
    } catch {
      if (current === generation.current) {
        setAction({ kind: 'check', message: 'Couldn’t confirm the FUB send. Check its status before trying again.' });
      }
    } finally {
      // The customer can be saved even when a later step fails.
      await onRefresh();
      if (current !== generation.current) await load();
      busy.current = false;
      onSendingChange(false);
    }
  }

  const sent = action.kind === 'sent';
  const label = sending ? 'Sending…' : sent ? 'Sent to FUB' : action.kind === 'retry' ? 'Retry' : action.kind === 'check' ? 'Check status' : 'Push to FUB';
  const message = sent && !linked ? 'Review the customer’s FUB ID to restore the link.' : action.message;
  return (
    <>
      <Button
        className="col-start-2 row-start-1 justify-self-end sm:col-start-3"
        size="sm"
        variant={sent || action.kind === 'check' ? 'secondary' : 'primary'}
        leadingIcon={sent ? <Check aria-hidden className="h-4 w-4" /> : undefined}
        loading={sending}
        disabled={disabled || sent || action.kind === 'blocked' || action.kind === 'loading'}
        onClick={() => void handleClick()}
      >
        {label}
      </Button>
      {!sending && message && (
        <p className="col-span-full text-sm text-foreground-muted" role="status">{message}</p>
      )}
    </>
  );
}
