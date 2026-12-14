'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { closingDateInputToIso, operationalClosingDay } from '@/lib/closing-day';
import { inputFieldClasses } from '@/components/ui/input';
import {
  openPromptToast,
  promptToastRadioClasses,
  promptToastRadioLabelClasses,
  PromptToastCard,
  PromptToastField,
  PromptToastFieldset
} from '@/components/referrals/prompt-toast-shell';

type ClosingOptions = {
  side?: 'buy' | 'sell' | null;
  closingDate?: string | null;
  usedAfc?: boolean | null;
};

export type ClosingDetails = {
  closingDate: string;
  usedAfc?: boolean;
};

export function paymentClosingFields({ closingDate, usedAfc }: ClosingDetails) {
  return {
    closingDate,
    usedAfc: usedAfc ?? false,
    usedAfcConfirmedAtClosing: usedAfc !== undefined
  };
}

function ClosingDateForm({
  side,
  closingDate,
  usedAfc,
  onConfirm
}: ClosingOptions & {
  onConfirm: (result: ClosingDetails | null) => void;
}) {
  const [date, setDate] = useState(() => operationalClosingDay(closingDate) ?? operationalClosingDay(new Date()) ?? '');
  const [financing, setFinancing] = useState(usedAfc ?? null);
  const isPurchase = side !== 'sell';

  return (
    <PromptToastCard
      title="Confirm close date"
      description="Select the closing date before marking this deal as closed."
      submitLabel="Confirm"
      onCancel={() => onConfirm(null)}
      onSubmit={() => {
        if (!date || (isPurchase && financing === null)) return;
        const details = { closingDate: closingDateInputToIso(date) };
        onConfirm(isPurchase && financing !== null ? { ...details, usedAfc: financing } : details);
      }}
    >
      <PromptToastField label="Closing date">
        <input
          autoFocus
          required
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className={cn(inputFieldClasses, 'text-numeric')}
        />
      </PromptToastField>
      {isPurchase && (
        <PromptToastFieldset legend="Is this client financing with AFC?">
          <label className={promptToastRadioLabelClasses}>
            <input
              type="radio"
              name="usedAfcClose"
              required
              checked={financing === true}
              onChange={() => setFinancing(true)}
              className={promptToastRadioClasses}
            />
            Yes — financing with AFC
          </label>
          <label className={promptToastRadioLabelClasses}>
            <input
              type="radio"
              name="usedAfcClose"
              required
              checked={financing === false}
              onChange={() => setFinancing(false)}
              className={promptToastRadioClasses}
            />
            No — financing with another lender
          </label>
        </PromptToastFieldset>
      )}
    </PromptToastCard>
  );
}

export const confirmCloseStatusDate = (options: ClosingOptions): Promise<ClosingDetails | null> =>
  openPromptToast<ClosingDetails | null>(
    (finalize) => <ClosingDateForm {...options} onConfirm={finalize} />,
    null
  );

type PaidStatusConfirmationOptions = {
  initialDateIso?: string | null;
};

type SendFeeBreakdownConfirmationOptions = {
  message: string;
};

export type PaidStatusConfirmationResult = {
  confirmed: boolean;
  paidDateIso?: string;
};

export type SendFeeBreakdownConfirmationResult = {
  confirmed: boolean;
  additionalCcRecipients?: string[];
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const toDateInputValue = (sourceIso?: string | null): string => {
  if (typeof sourceIso === 'string' && sourceIso.length >= 10) {
    return sourceIso.slice(0, 10);
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const dateInputToIso = (dateValue: string): string => {
  const [year, month, day] = dateValue.split('-').map(Number);
  return new Date(year, month - 1, day).toISOString();
};

function PaidDateForm({
  initialDateIso,
  onConfirm
}: PaidStatusConfirmationOptions & {
  onConfirm: (result: PaidStatusConfirmationResult) => void;
}) {
  const [selectedDate, setSelectedDate] = useState(() => toDateInputValue(initialDateIso));

  return (
    <PromptToastCard
      title="Confirm paid date"
      description="Select the paid date before marking this deal as paid."
      submitLabel="Confirm"
      onCancel={() => onConfirm({ confirmed: false })}
      onSubmit={() => {
        if (!selectedDate) {
          toast.error('Select a date to continue.');
          return;
        }
        onConfirm({ confirmed: true, paidDateIso: dateInputToIso(selectedDate) });
      }}
    >
      <PromptToastField label="Paid date">
        <input
          autoFocus
          type="date"
          value={selectedDate}
          onChange={(event) => setSelectedDate(event.target.value)}
          className={cn(inputFieldClasses, 'text-numeric')}
        />
      </PromptToastField>
    </PromptToastCard>
  );
}

export const confirmPaidStatusDate = (
  options: PaidStatusConfirmationOptions
): Promise<PaidStatusConfirmationResult> =>
  openPromptToast<PaidStatusConfirmationResult>(
    (finalize) => <PaidDateForm initialDateIso={options.initialDateIso} onConfirm={finalize} />,
    { confirmed: false }
  );

function FeeBreakdownConfirmationForm({
  message,
  onCancel,
  onConfirm
}: {
  message: string;
  onCancel: () => void;
  onConfirm: (result: SendFeeBreakdownConfirmationResult) => void;
}) {
  const [ccInputs, setCcInputs] = useState<string[]>(['']);

  return (
    <PromptToastCard
      title="Send fee breakdown email"
      description={<span className="whitespace-pre-line">{message}</span>}
      submitLabel="Send"
      onCancel={onCancel}
      onSubmit={() => {
        const normalizedRecipients = Array.from(
          new Set(
            ccInputs.map((value) => value.trim().toLowerCase()).filter((value) => value.length > 0)
          )
        );

        const invalidEmail = normalizedRecipients.find((email) => !EMAIL_REGEX.test(email));
        if (invalidEmail) {
          toast.error('Enter valid CC email addresses.');
          return;
        }

        onConfirm({ confirmed: true, additionalCcRecipients: normalizedRecipients });
      }}
    >
      <PromptToastField label="Additional CC recipients (optional)">
        <div className="space-y-2">
          {ccInputs.map((value, index) => (
            <input
              key={index}
              autoFocus={index === 0}
              type="email"
              inputMode="email"
              placeholder="name@example.com"
              value={value}
              onChange={(event) => {
                const nextInputs = [...ccInputs];
                nextInputs[index] = event.target.value;
                setCcInputs(nextInputs);
              }}
              className={inputFieldClasses}
            />
          ))}
        </div>
      </PromptToastField>
      <button
        type="button"
        onClick={() => setCcInputs((current) => [...current, ''])}
        className="text-xs font-medium text-foreground-muted underline-offset-2 transition hover:text-foreground hover:underline"
      >
        + Add CC recipient
      </button>
    </PromptToastCard>
  );
}

export const confirmFeeBreakdownSend = async (
  options: SendFeeBreakdownConfirmationOptions
): Promise<SendFeeBreakdownConfirmationResult> =>
  openPromptToast<SendFeeBreakdownConfirmationResult>(
    (finalize) => (
      <FeeBreakdownConfirmationForm
        message={options.message}
        onCancel={() => finalize({ confirmed: false })}
        onConfirm={finalize}
      />
    ),
    { confirmed: false }
  );
