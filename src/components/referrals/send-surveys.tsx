'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ClipboardList, Send } from 'lucide-react';
import { mutate } from 'swr';

import { ReferrioIcon } from '@/components/brand/ReferrioIcon';
import { ReferrioWordmark } from '@/components/brand/ReferrioWordmark';
import { Button } from '@/components/ui/button';
import { Input, Textarea, inputFieldClasses } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import {
  maxSurveyCopies,
  maxSurveySubjectLength,
  maxSurveyBodyLength,
  questionsForRecipient,
  surveyInvitation,
  surveyNames,
  surveyRoleNames,
  type SurveyDeal,
  type SurveyDelivery,
  type SurveyEmail,
  type SurveyRecipient,
} from '@/lib/survey-invitations';
import { limitedContactLabel, surveyPrompts } from '@/lib/survey-questions';

type Choice = SurveyRecipient & {
  selected: boolean;
  cc: string;
  drafts?: Partial<Record<string, SurveyEmail>>;
};

// Switching the people being rated must never send copy naming a deselected person.
function draftKey(person: Choice) {
  return [person.includeAgent, !!person.includeOtherAgent, person.includeMc].map(Number).join('-');
}

function hasTargets(row: Choice) {
  return row.includeAgent || row.includeOtherAgent || row.includeMc;
}

function agentLabel(deal: SurveyDeal) {
  if (deal.agentSide === 'both') return 'Agent for both sides';
  if (deal.agentSide === 'sell') return 'Listing agent';
  return deal.otherPaymentId ? 'Buyer’s agent' : 'Agent';
}

function currentDraft(person: Choice) {
  return person.drafts?.[draftKey(person)];
}

function incompleteDraft(person: Choice) {
  const draft = currentDraft(person);
  return draft && (!draft.subject.trim() || !draft.body.trim());
}
const dateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver', dateStyle: 'medium', timeStyle: 'short',
});

function statusLabel(person: SurveyRecipient) {
  if (person.submittedAt) return 'Completed ' + dateFormat.format(new Date(person.submittedAt)) + ' MT';
  if (person.disabledReason) return person.disabledReason;
  if (!person.sentAt) return 'Not sent';
  const sent = person.sendCount > 1 ? 'Last sent' : 'Sent';
  return sent + ' ' + dateFormat.format(new Date(person.sentAt)) + ' MT · ' +
    (person.expired ? 'Expired' : 'Awaiting response');
}

function Preview({ deal, person, onChange }: {
  deal: SurveyDeal;
  person: Choice;
  onChange: (draft?: SurveyEmail) => void;
}) {
  const draft = currentDraft(person);
  const { subject, body } = draft ?? surveyInvitation(deal, person);
  const role = person.role === 'agent' ? agentLabel(deal) : surveyRoleNames[person.role];
  const prompts = surveyPrompts(questionsForRecipient(deal, person));
  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-medium text-primary">
        Preview &amp; edit email{draft && ' · Edited'}
      </summary>
      <div className="mt-2 space-y-3 rounded-lg bg-surface-muted p-3 text-foreground-muted">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Changes apply only to this invitation.</span>
          {draft && <button type="button" className="font-semibold text-primary underline" onClick={() => onChange()}>
            Restore default
          </button>}
        </div>
        <label className="block font-medium text-foreground">Subject
          <Input className="mt-1" aria-label={role + ' email subject'} value={subject}
            maxLength={maxSurveySubjectLength} invalid={!subject.trim()}
            onChange={(event) => onChange({ subject: event.target.value, body })} />
        </label>
        <div className="space-y-3 rounded-lg border border-border bg-surface-raised p-3">
          {person.role !== 'client' && (
            <div className="flex items-center gap-3 border-b border-border pb-3">
              <ReferrioIcon size={30} />
              <ReferrioWordmark size={24} />
            </div>
          )}
          <label className="block font-medium text-foreground">Message
            <Textarea aria-label={role + ' email message'} rows={8} value={body} maxLength={maxSurveyBodyLength}
              className="mt-1 resize-y font-normal leading-relaxed" invalid={!body.trim()}
              onChange={(event) => onChange({ subject, body: event.target.value })} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-primary px-3 py-2 font-medium text-white">Share feedback</span>
            <span>Private link added automatically · Valid for 30 days</span>
          </div>
        </div>
        <h4 className="font-semibold text-foreground">Survey questions</h4>
        {prompts.intro && <p>{prompts.intro}</p>}
        {(prompts.agent || prompts.otherAgent || prompts.mc) && (
          <p>Each rating can be skipped if they didn’t work closely enough together.</p>
        )}
        <ol className="list-decimal space-y-1 pl-4">
          {[
            prompts.agent ?? prompts.agentFeedback,
            person.role === 'mc' && prompts.partnership,
            prompts.otherAgent ?? prompts.otherAgentFeedback,
            prompts.otherPartnership,
            prompts.mc ?? prompts.mcFeedback,
            person.role !== 'mc' && prompts.partnership,
            prompts.feedback,
          ].filter(Boolean).map((text, i) => (
            <li key={i}>
              {text}
              {deal.outcome === 'closed' && (text === prompts.agentFeedback || text === prompts.otherAgentFeedback) && (
                <span className="mt-1 flex items-center gap-2">
                  <span aria-hidden className="size-3 shrink-0 rounded-sm border border-border-strong" />
                  {limitedContactLabel}
                </span>
              )}
            </li>
          ))}
        </ol>
        <p>{prompts.hint}</p>
      </div>
    </details>
  );
}

function splitCopies(value: string) {
  return [...new Set(value.split(/[,;]+/).map((part) => part.trim().toLowerCase()).filter(Boolean))];
}

export function SendSurveys({ referralId }: { referralId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deals, setDeals] = useState<SurveyDeal[]>([]);
  const [dealId, setDealId] = useState('');
  const [choices, setChoices] = useState<Choice[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const endpoint = `/api/referrals/${referralId}/surveys`;
  const deal = deals.find((row) => row.id === dealId);
  const selected = choices.filter((row) => row.selected);
  const invalidTargets = selected.some((row) => !hasTargets(row));
  const invalidEmail = selected.some(incompleteDraft);
  const hasResend = selected.some((row) => row.sentAt);
  const hasInvitation = choices.some((row) => row.sentAt || row.sending);

  function choose(next?: SurveyDeal) {
    setDealId(next?.id ?? '');
    setChoices((next?.recipients ?? []).map((row) => ({
      ...row, selected: !row.disabledReason && !row.sentAt, cc: '',
    })));
    setNotice('');
    setError('');
  }

  function updateChoice(person: Choice, patch: Partial<Choice>) {
    setChoices((rows) => rows.map((row) => row.role === person.role ? { ...row, ...patch } : row));
    setError('');
    setNotice('');
  }

  async function request(method: 'GET' | 'POST' | 'PATCH') {
    setBusy(true);
    setError('');
    setNotice('');
    if (method === 'GET') {
      setDeals([]);
      choose();
      setOpen(true);
    }
    try {
      const recipients = selected.map((row) => ({
        role: row.role, includeAgent: row.includeAgent, includeOtherAgent: row.includeOtherAgent,
        includeMc: row.includeMc, resend: !!row.sentAt,
        cc: splitCopies(row.cc), emailDraft: currentDraft(row),
      }));
      if (method === 'POST' && recipients.some(({ cc }) =>
        cc.length > maxSurveyCopies || cc.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))) {
        throw new Error(`Enter up to ${maxSurveyCopies} valid CC addresses per invitation, separated by commas.`);
      }
      const changes = method === 'PATCH' ? { skip: !deal?.skippedAt } : { recipients };
      const response = await fetch(endpoint, method === 'GET' ? { cache: 'no-store' } : {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dealId, version: deal?.version, ...changes }),
      });
      const data: { deals: SurveyDeal[]; results?: SurveyDelivery[]; error?: string } = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not complete the request.');
      if (method !== 'GET') {
        void mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/admin/tasks'));
      }
      setDeals(data.deals);
      const next = data.deals.find((row) => row.id === dealId) ?? data.deals[0];
      choose(next);
      if (data.results) {
        const sent = data.results.filter((row) => row.sent).length;
        if (sent) {
          setNotice(`${sent} survey${sent > 1 ? 's' : ''} sent.`);
          void mutate(`/api/referrals/${referralId}/activities`);
        }
        const errors = data.results.flatMap(({ role, error: message, failedCopies }) => [
          message ? surveyRoleNames[role] + ' — ' + message : '',
          failedCopies.length ? 'Could not send copies to ' + failedCopies.join(', ') : '',
        ]).filter(Boolean);
        setError(errors.join(' '));
        // Keep failed choices editable. Don't silently select recipients the admin left out.
        setChoices((rows) => rows.map((row) => {
          const failed = data.results?.find((result) => result.role === row.role && !result.sent);
          const original = choices.find((choice) => choice.role === row.role);
          if (failed && original && !row.disabledReason && row.sentAt === original.sentAt) return original;
          return { ...row, selected: false };
        }));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Reopen surveys to check delivery.');
    } finally {
      setBusy(false);
    }
  }

  const close = () => { if (!busy) setOpen(false); };
  return (
    <>
      <Button variant="secondary" size="sm" className="w-full" onClick={() => void request('GET')}
        leadingIcon={<ClipboardList className="h-3.5 w-3.5" />}>
        Send surveys
      </Button>
      <Modal isOpen={open} onClose={close} title="Send surveys" eyebrow={deal?.clientName}
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>Close</Button>
            {deal && !deal.skippedAt && (
              <Button loading={busy} disabled={!selected.length || invalidTargets || invalidEmail}
                leadingIcon={<Send className="h-4 w-4" />} onClick={() => void request('POST')}>
                {hasResend && selected.every((row) => row.sentAt) ? 'Resend' : 'Send'} {selected.length || ''} {selected.length === 1 ? 'survey' : 'surveys'}
              </Button>
            )}
          </>
        }>
        <fieldset disabled={busy} className="min-w-0 space-y-4 px-5 py-4 text-sm">
          {error && <p role="alert" className="rounded-lg bg-danger-soft p-3 text-danger">{error}</p>}
          {notice && <p role="status" className="rounded-lg bg-success-soft p-3 text-success">{notice}</p>}
          {!deal && !error && <p>{busy ? 'Loading surveys…' : 'No eligible closed, terminated or lost transactions yet.'}</p>}
          {deal && (
            <>
              {deals.length > 1 ? (
                <label className="block font-medium">Transaction
                  <select className={inputFieldClasses + ' mt-1'} value={deal.id}
                    onChange={(event) => choose(deals.find((row) => row.id === event.target.value))}>
                    {deals.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
                  </select>
                </label>
              ) : <p className="font-medium">{deal.label}</p>}
              {deal.skippedAt ? (
                <div className="space-y-2">
                  <p>Surveys skipped on {dateFormat.format(new Date(deal.skippedAt))} MT.</p>
                  <Button variant="secondary" onClick={() => void request('PATCH')}>Undo skip</Button>
                </div>
              ) : (
                <>
                  {deal.outcome === 'unsuccessful' && (
                    <p className="text-xs text-foreground-muted">This survey asks what got in the way. Responses are kept separate from closing scores.</p>
                  )}
                  {deal.otherPaymentId && (
                    <p className="text-xs text-foreground-muted">One email per person covers both closings. Sending or skipping applies to both deals.</p>
                  )}
                  {deal.pendingOtherSide && !hasInvitation && (
                    <p className="text-xs text-foreground-muted">The other deal is still open. Wait until both close to send one combined survey, or send now for this closing only.</p>
                  )}
                  {choices.map((person) => {
                    const client = person.role === 'client';
                    const role = person.role === 'agent' ? agentLabel(deal) : surveyRoleNames[person.role];
                    return (
                      <div key={person.role} className="space-y-3 rounded-xl border border-border bg-surface p-3">
                        <label className="flex items-start gap-3">
                          <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-primary"
                            disabled={!!person.disabledReason} checked={person.selected}
                            onChange={(event) => updateChoice(person, { selected: event.target.checked })} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">
                              {role} · {person.name}
                              {!client && <span className="font-normal text-foreground-muted"> rates {surveyNames(deal, person)}</span>}
                            </span>
                            <span className="block break-all text-xs text-foreground-muted">{person.email}</span>
                            <span className="mt-1 block text-xs text-foreground-subtle">{statusLabel(person)}</span>
                            {person.lastSentTo && person.lastSentTo !== person.email && (
                              <span className="block break-all text-xs text-warning">Previously sent to {person.lastSentTo}</span>
                            )}
                          </span>
                        </label>
                        {person.selected && (
                          <div className="space-y-2 pl-7">
                            {client && (
                              <fieldset className="space-y-2">
                                <legend className="text-xs font-medium">Who should the client give feedback on?</legend>
                                {deal.agentName && (
                                  <label className="flex items-center gap-2">
                                    <input type="checkbox" checked={person.includeAgent}
                                      onChange={(event) => updateChoice(person, { includeAgent: event.target.checked })} />
                                    {agentLabel(deal)} · {deal.agentName}{deal.agentNotUsed && ' · Feedback only'}
                                  </label>
                                )}
                                {deal.otherAgentName && (
                                  <label className="flex items-center gap-2">
                                    <input type="checkbox" checked={!!person.includeOtherAgent}
                                      onChange={(event) => updateChoice(person, { includeOtherAgent: event.target.checked })} />
                                    Listing agent · {deal.otherAgentName}{deal.otherAgentNotUsed && ' · Feedback only'}
                                  </label>
                                )}
                                {deal.mcName && (
                                  <label className="flex items-center gap-2">
                                    <input type="checkbox" checked={person.includeMc}
                                      onChange={(event) => updateChoice(person, { includeMc: event.target.checked })} />
                                    MC · {deal.mcName}{deal.mcNotUsed && ' · Feedback only'}
                                  </label>
                                )}
                                {(deal.agentNotUsed || deal.otherAgentNotUsed || deal.mcNotUsed) && (
                                  <p className="text-xs text-foreground-muted">For anyone who didn’t handle the closing, we ask what mattered in the client’s decision. This won’t affect NPS.</p>
                                )}
                                {invalidTargets && <p role="alert" className="text-xs text-danger">Choose at least one person or uncheck the client.</p>}
                              </fieldset>
                            )}
                            <details className="text-xs">
                              <summary className="cursor-pointer font-medium text-primary">Add CC{person.cc.trim() && ' · ' + splitCopies(person.cc).length}</summary>
                              <Input className="mt-2" placeholder="Separate addresses with commas"
                                aria-label={'CC for ' + role} value={person.cc}
                                onChange={(event) => updateChoice(person, { cc: event.target.value })} />
                              <p className="mt-1 text-foreground-muted">Each address receives a separate copy without a survey link.</p>
                            </details>
                            {hasTargets(person) && (
                              <Preview deal={deal} person={person} onChange={(draft) => updateChoice(person, {
                                drafts: { ...person.drafts, [draftKey(person)]: draft },
                              })} />
                            )}
                            {incompleteDraft(person) && <p role="alert" className="text-xs text-danger">Enter a subject and message or restore the default email.</p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {hasResend && <p className="text-xs text-warning">Resending replaces the previous link for each selected recipient.</p>}
                  {!hasInvitation && (
                    <Button size="sm" variant="ghost" className="text-foreground-muted" onClick={() => void request('PATCH')}>
                      {deal.otherPaymentId ? 'Skip surveys for both closings' : 'Skip surveys for this transaction'}
                    </Button>
                  )}
                  {choices.some((row) => row.submittedAt) && (
                    <Link className="block text-sm font-medium text-primary" href={`/feedback?referralId=${referralId}&outcome=${deal.outcome}`}>
                      View feedback for this referral
                    </Link>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>
      </Modal>
    </>
  );
}
