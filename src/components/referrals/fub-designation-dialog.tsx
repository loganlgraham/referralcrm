'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import type { FubReferralRoute } from '@/lib/referral-routing';
import { PromptToastCard, promptToastRadioClasses } from './prompt-toast-shell';

const title = 'Which type of agent will handle this referral?';
const choices = [
  { value: 'AHA_OOS', label: 'AHA OOS', recipient: 'Kristen Truong' },
  { value: 'AGIT', label: 'AGIT', recipient: 'Kristen Truong' },
  { value: 'AHA', label: 'AHA', recipient: 'Logan Graham, broker' },
] as const;

export function FubDesignationDialog({ onCancel, onConfirm }: {
  onCancel: () => void;
  onConfirm: (designation: FubReferralRoute) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [designation, setDesignation] = useState<FubReferralRoute | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (typeof element.showModal === 'function') element.showModal();
    else element.open = true;
    return () => element.close?.();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={onCancel}
      className="m-auto max-h-none max-w-none overflow-visible rounded-card bg-transparent p-0 backdrop:bg-black/30"
    >
      <PromptToastCard
        title={title}
        description="New FUB contacts go to the person shown. Existing contacts keep their current agent."
        submitLabel="Push to FUB"
        submitDisabled={!designation}
        onCancel={onCancel}
        onSubmit={() => { if (designation) onConfirm(designation); }}
      >
        <fieldset className="grid gap-2">
          <legend className="sr-only">Agent type and Follow Up Boss recipient</legend>
          {choices.map(({ value, label, recipient }) => (
            <label key={value} className={cn(
              'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm',
              designation === value ? 'border-primary bg-primary/5' : 'border-border bg-surface-muted',
            )}>
              <input
                type="radio"
                name="fub-designation"
                className={promptToastRadioClasses}
                value={value}
                checked={designation === value}
                onChange={() => setDesignation(value)}
                required
              />
              <span className="whitespace-nowrap font-semibold text-foreground">{label}</span>
              <span className="ml-auto text-right text-xs text-foreground-muted">{recipient}</span>
            </label>
          ))}
        </fieldset>
      </PromptToastCard>
    </dialog>
  );
}
