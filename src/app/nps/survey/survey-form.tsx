'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  limitedContactLabel,
  surveyPrompts,
  type SurveyQuestions,
} from '@/lib/survey-questions';

type Answer = number | null | undefined;

type SurveyAnswers = {
  agentScore?: Answer;
  otherAgentScore?: Answer;
  mcScore?: Answer;
  willingness?: string;
  otherWillingness?: string;
  agentFeedback?: string;
  otherAgentFeedback?: string;
  agentLimitedContact?: boolean;
  otherAgentLimitedContact?: boolean;
  mcFeedback?: string;
  feedback: string;
};

function Rating({
  prompt,
  name,
  value,
  onChange,
}: {
  prompt: string;
  name: string;
  value: Answer;
  onChange: (value: Answer) => void;
}) {
  return (
    <fieldset className="min-w-0 space-y-2" aria-describedby={`${name}-scale`}>
      <legend className="mb-1 font-semibold leading-relaxed text-foreground">
        {prompt}
      </legend>
      <div className="grid grid-cols-11 gap-0.5 sm:gap-1.5">
        {Array.from({ length: 11 }, (_, i) => (
          <label key={i} className="cursor-pointer">
            <input
              type="radio"
              className="peer sr-only"
              name={name}
              value={i}
              checked={value === i}
              onChange={() => onChange(i)}
            />
            <span className="flex h-11 items-center justify-center rounded-md border border-border-strong text-sm font-semibold transition-colors hover:bg-surface-muted peer-checked:border-primary peer-checked:bg-primary peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-1">
              {i}
            </span>
          </label>
        ))}
      </div>
      <div
        id={`${name}-scale`}
        className="flex justify-between text-xs text-foreground-muted"
      >
        <span>
          <span className="sr-only">0, </span>Not at all likely
        </span>
        <span>
          <span className="sr-only">10, </span>Extremely likely
        </span>
      </div>
      <label className="flex cursor-pointer items-start gap-2 py-1 text-sm text-foreground-muted">
        <input
          type="radio"
          name={name}
          className="mt-0.5 h-4 w-4 shrink-0 rounded-full accent-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          checked={value === null}
          onChange={() => onChange(null)}
        />
        I didn’t work closely enough with this person to rate them.
      </label>
    </fieldset>
  );
}

function Partnership({
  name,
  prompt,
  value,
  onChange,
}: {
  name: string;
  prompt: string;
  value?: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="font-semibold">{prompt}</legend>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {Object.entries({ yes: 'Absolutely', maybe: 'Possibly', no: 'No' }).map(
          ([key, text]) => (
            <label
              key={key}
              className="flex min-h-10 cursor-pointer items-center gap-2 text-sm"
            >
              <input
                name={name}
                type="radio"
                className="h-4 w-4 rounded-full accent-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                value={key}
                onChange={() => onChange(key)}
                checked={value === key}
              />
              {text}
            </label>
          ),
        )}
      </div>
    </fieldset>
  );
}

function Comment({
  name,
  prompt,
  hint,
  value,
  showOptional,
  contactOption,
  onChange,
}: {
  name: string;
  prompt: string;
  hint?: string;
  value?: string;
  showOptional: boolean;
  contactOption?: { checked: boolean; onChange: (checked: boolean) => void };
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <label
        id={`${name}-question`}
        htmlFor={name}
        className="block font-semibold leading-relaxed"
      >
        {prompt}{' '}
        {showOptional && (
          <span className="text-sm font-normal text-foreground-muted">
            (Optional)
          </span>
        )}
      </label>
      {hint && (
        <p
          id={`${name}-hint`}
          className="text-sm leading-relaxed text-foreground-muted"
        >
          {hint}
        </p>
      )}
      <textarea
        id={name}
        aria-describedby={hint ? `${name}-hint` : undefined}
        maxLength={name === 'feedback' ? 4000 : 2000}
        rows={name === 'feedback' ? 4 : 3}
        className="block w-full rounded-lg border border-border-strong bg-surface p-3 focus-visible:ring-2 focus-visible:ring-ring"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      />
      {contactOption && (
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-foreground-muted">
          <input
            type="checkbox"
            aria-describedby={`${name}-question`}
            className="h-4 w-4 shrink-0 rounded accent-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            checked={contactOption.checked}
            onChange={(event) => contactOption.onChange(event.target.checked)}
          />
          {limitedContactLabel}
        </label>
      )}
    </div>
  );
}

export function SurveyForm({ token }: { token: string }) {
  const [questions, setQuestions] = useState<SurveyQuestions>();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<SurveyAnswers>({ feedback: '' });
  useEffect(() => {
    if (!token) return;
    let active = true;
    fetch(`/api/nps/validate?token=${encodeURIComponent(token)}`, {
      cache: 'no-store',
    })
      .then((response) => response.json())
      .then((data) => {
        if (!active) return;
        if (data.valid && data.type === 'survey') setQuestions(data);
        else setError(data.error || 'This survey link is invalid.');
      })
      .catch(() => {
        if (active)
          setError('We couldn’t load your survey. Please refresh the page.');
      });
    return () => {
      active = false;
    };
  }, [token]);

  const prompts = questions && surveyPrompts(questions);
  const targets = [
    {
      name: 'agent',
      score: 'agentScore',
      comment: 'agentFeedback',
      contact: 'agentLimitedContact',
      intent: 'willingness',
      followUp: questions?.recipientRole === 'mc' ? prompts?.partnership : null,
    },
    {
      name: 'otherAgent',
      score: 'otherAgentScore',
      comment: 'otherAgentFeedback',
      contact: 'otherAgentLimitedContact',
      intent: 'otherWillingness',
      followUp: prompts?.otherPartnership,
    },
    {
      name: 'mc',
      score: 'mcScore',
      comment: 'mcFeedback',
      contact: null,
      intent: 'willingness',
      followUp:
        questions?.recipientRole === 'agent' ? prompts?.partnership : null,
    },
  ] as const;

  const feedbackOnly = !targets.some(({ name }) => prompts?.[name]);
  const ready = feedbackOnly
    ? !!answers.feedback.trim() ||
      targets.some(
        ({ comment, contact }) =>
          !!answers[comment]?.trim() || (contact && answers[contact]),
      )
    : targets.every(({ name, score, followUp, intent }) => {
        if (!prompts?.[name]) return true;
        if (answers[score] === undefined) return false;
        return answers[score] === null || !followUp || !!answers[intent];
      });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError('');
    try {
      const result = await fetch('/api/nps/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, ...answers }),
      });
      if (result.ok) setDone(true);
      else setError((await result.json()).error || 'Please try again.');
    } catch {
      setError('We couldn’t save your response. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-surface sm:bg-surface-muted sm:px-5 sm:py-12">
      <section className="mx-auto max-w-2xl bg-surface-raised px-4 py-8 sm:rounded-card sm:border sm:border-border sm:p-10 sm:shadow-card">
        {done ? (
          <div className="space-y-3 py-6 text-center" role="status">
            <CheckCircle2
              aria-hidden
              className="mx-auto h-9 w-9 text-success"
            />
            <h1 className="text-2xl font-bold tracking-tight">
              Thank you for your feedback
            </h1>
            <p className="text-sm text-foreground-muted">
              Your response has been recorded.
            </p>
          </div>
        ) : !prompts ? (
          <div className="space-y-3 py-6 text-center" role="status">
            <h1 className="text-2xl font-bold tracking-tight">
              Share your feedback
            </h1>
            <p className="text-sm text-foreground-muted">
              {!token
                ? 'Please open the survey link in your invitation.'
                : error || 'Loading your survey…'}
            </p>
          </div>
        ) : (
          <form className="space-y-6" onSubmit={submit}>
            <header className="space-y-3 border-b border-border pb-6 text-center">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                How was your experience?
              </h1>
              {prompts.intro && (
                <p className="mx-auto max-w-md leading-relaxed">
                  {prompts.intro}
                </p>
              )}
              <p className="mx-auto max-w-md text-sm leading-relaxed text-foreground-muted">
                Our team reviews every response. Only our administrators can see
                your written feedback.
              </p>
              {feedbackOnly && (
                <p className="text-sm font-medium">
                  Please answer at least one question. You can leave the others
                  blank.
                </p>
              )}
            </header>
            {targets.map((target) => {
              const { name, score, comment, contact, intent, followUp } =
                target;
              const prompt = prompts[name];
              const decision = prompts[comment];
              if (decision) {
                return (
                  <Comment
                    key={name}
                    name={comment}
                    prompt={decision}
                    showOptional={!feedbackOnly}
                    contactOption={
                      contact && questions?.outcome === 'closed'
                        ? {
                            checked: !!answers[contact],
                            onChange: (checked) =>
                              setAnswers({
                                ...answers,
                                [contact]: checked || undefined,
                              }),
                          }
                        : undefined
                    }
                    value={answers[comment]}
                    onChange={(value) =>
                      setAnswers({ ...answers, [comment]: value })
                    }
                  />
                );
              }
              if (!prompt) return null;
              return (
                <div key={name} className="space-y-4">
                  <Rating
                    name={name}
                    prompt={prompt}
                    value={answers[score]}
                    onChange={(value) => {
                      // A peer score cannot clear the agent's separate answer about the MC.
                      const clearIntent = followUp && value === null;
                      setAnswers({
                        ...answers,
                        [score]: value,
                        ...(clearIntent ? { [intent]: undefined } : {}),
                      });
                    }}
                  />
                  {followUp && typeof answers[score] === 'number' && (
                    <Partnership
                      name={intent}
                      prompt={followUp}
                      value={answers[intent]}
                      onChange={(value) =>
                        setAnswers({ ...answers, [intent]: value })
                      }
                    />
                  )}
                </div>
              );
            })}
            <div className="border-t border-border pt-6">
              <Comment
                name="feedback"
                prompt={prompts.feedback}
                showOptional={!feedbackOnly}
                hint={prompts.hint}
                value={answers.feedback}
                onChange={(value) =>
                  setAnswers({ ...answers, feedback: value })
                }
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <Button
              size="lg"
              className="w-full"
              type="submit"
              disabled={!ready}
              loading={busy}
            >
              Submit feedback
            </Button>
          </form>
        )}
      </section>
    </main>
  );
}
