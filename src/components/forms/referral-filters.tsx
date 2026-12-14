'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import useSWR from 'swr';

import { REFERRAL_STATUSES, REFERRAL_TIMELINE_OPTIONS } from '@/constants/referrals';
import { parseSurveyStatus, surveyStatusOptions, type SurveyCoverage } from '@/lib/survey-status';
import { fetcher } from '@/utils/fetcher';
import { cn } from '@/lib/cn';
import { SearchInput } from '@/components/ui/search-input';
import { selectFieldClasses } from '@/components/ui/field-group';

type FilterMode = 'admin' | 'mc' | 'agent';

interface DirectoryOption {
  _id: string;
  name: string;
  email?: string | null;
}

interface FiltersProps {
  mode?: FilterMode;
  showSurveys?: boolean;
  surveyCoverage?: SurveyCoverage;
}

function StatusMultiSelect({
  selected,
  onChange,
  disabled
}: {
  selected: string[];
  onChange: (statuses: string[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const toggle = (status: string) => {
    const next = selected.includes(status)
      ? selected.filter((s) => s !== status)
      : [...selected, status];
    onChange(next);
  };

  const label = selected.length === 0 ? 'All' : `${selected.length} selected`;

  return (
    <div ref={containerRef} className="relative flex flex-col gap-1.5">
      <span className="text-eyebrow text-foreground-subtle">Status</span>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={disabled}
        className={cn(selectFieldClasses, 'flex items-center justify-between text-left')}
      >
        {label}
        <span aria-hidden className="text-foreground-subtle">&#9662;</span>
      </button>
      {open && (
        <div className="absolute top-full z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-border bg-surface-raised py-1 shadow-card">
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              disabled={disabled}
              className="w-full px-3 py-1.5 text-left text-sm text-primary hover:bg-surface-muted"
            >
              Clear all
            </button>
          )}
          {REFERRAL_STATUSES.map((status) => (
            <label
              key={status}
              className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-foreground-muted hover:bg-surface-muted"
            >
              <input
                type="checkbox"
                checked={selected.includes(status)}
                onChange={() => toggle(status)}
                disabled={disabled}
                className="h-3.5 w-3.5 rounded border-border-strong text-accent focus:ring-accent/30"
              />
              {status}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function Filters({ mode = 'admin', showSurveys = false, surveyCoverage }: FiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [isSearching, setIsSearching] = useState(false);
  const filtersDisabled = isPending || isSearching;
  const searchParamsString = useMemo(() => searchParams.toString(), [searchParams]);

  const isAgentMode = mode === 'agent';
  const isAdminMode = mode === 'admin';
  const showAhaBucket = isAdminMode;

  const handleChange = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParamsString);
      if (!value) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
      params.delete('page');
      startTransition(() => {
        const queryString = params.toString();
        router.replace(queryString ? `/referrals?${queryString}` : '/referrals', { scroll: false });
      });
    },
    [router, searchParamsString, startTransition]
  );

  const { data: agentsResponse } = useSWR<{ items: DirectoryOption[] }>(
    isAgentMode ? null : '/api/agents?minimal=true&all=true',
    fetcher
  );
  const { data: lendersResponse } = useSWR<{ items: DirectoryOption[] }>(
    '/api/lenders?minimal=true&all=true',
    fetcher
  );

  const agents = agentsResponse?.items;
  const lenders = lendersResponse?.items;

  const sortedAgents = useMemo(() => {
    if (!agents || !Array.isArray(agents)) return undefined;
    return [...agents].sort((a, b) => {
      const nameA = a.name?.toLowerCase() ?? '';
      const nameB = b.name?.toLowerCase() ?? '';
      return nameA.localeCompare(nameB);
    });
  }, [agents]);

  const agentValue = isAgentMode ? '' : searchParams.get('agent') ?? '';
  const lenderValue = searchParams.get('mc') ?? '';
  const ahaBucketValue = showAhaBucket ? searchParams.get('ahaBucket') ?? '' : '';
  const agentReferralValue = isAdminMode ? searchParams.get('agentReferrals') ?? '' : '';
  const showSurveyStatus = isAdminMode && showSurveys;
  const surveyValue = showSurveyStatus ? parseSurveyStatus(searchParams.get('surveyStatus')) : null;
  const timelineValue = searchParams.get('timeline') ?? '';

  return (
    <div className="space-y-4 rounded-card border border-border bg-surface-raised p-4 shadow-card">
      <div className={showSurveyStatus ? 'grid gap-4 sm:grid-cols-[minmax(0,1fr)_15rem]' : undefined}>
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-eyebrow text-foreground-subtle">Search</span>
          <SearchInput
            type="text"
            navigation="server"
            onPendingChange={setIsSearching}
            className="h-10"
            placeholder="Name, email, phone, loan #"
          />
        </label>
        {showSurveyStatus && (
          <label className="flex flex-col gap-1.5">
            <span className="text-eyebrow text-foreground-subtle">Survey status</span>
            <select
              value={surveyValue ?? ''}
              onChange={(event) => handleChange('surveyStatus', event.target.value)}
              className={cn(selectFieldClasses, 'h-10')}
              disabled={filtersDisabled}
            >
              <option value="">All referrals</option>
              {surveyStatusOptions.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}{surveyCoverage ? ' (' + surveyCoverage[value].toLocaleString('en-US') + ')' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div
        className={
          isAgentMode
            ? 'grid grid-cols-1 gap-4 sm:grid-cols-3'
            : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6'
        }
      >
        <StatusMultiSelect
          selected={searchParams.get('status')?.split(',').filter(Boolean) ?? []}
          onChange={(statuses) => handleChange('status', statuses.join(','))}
          disabled={filtersDisabled}
        />
        {isAdminMode && (
          <label className="flex flex-col gap-1.5">
            <span className="text-eyebrow text-foreground-subtle">Agent referrals</span>
            <select
              value={agentReferralValue}
              onChange={(event) => handleChange('agentReferrals', event.target.value)}
              className={selectFieldClasses}
              disabled={filtersDisabled}
            >
              <option value="">All</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </label>
        )}
        {showAhaBucket && (
          <label className="flex flex-col gap-1.5">
            <span className="text-eyebrow text-foreground-subtle">Agent designation</span>
            <select
              value={ahaBucketValue}
              onChange={(event) => handleChange('ahaBucket', event.target.value)}
              className={selectFieldClasses}
              disabled={filtersDisabled}
            >
              <option value="">All</option>
              <option value="AHA">AHA</option>
              <option value="AHA_OOS">AHA OOS</option>
              <option value="AGIT">AGIT</option>
              {ahaBucketValue.includes(',') ? (
                <option value={ahaBucketValue} disabled hidden>
                  Multiple
                </option>
              ) : null}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-eyebrow text-foreground-subtle">MC</span>
          <select
            value={lenderValue}
            onChange={(event) => handleChange('mc', event.target.value)}
            className={selectFieldClasses}
            disabled={filtersDisabled}
          >
            <option value="">All</option>
            {Array.isArray(lenders) && lenders.map((lender) => (
              <option key={lender._id} value={lender._id}>
                {lender.name}
                {lender.email ? ` (${lender.email})` : ''}
              </option>
            ))}
          </select>
        </label>
        {!isAgentMode && (
          <label className="flex flex-col gap-1.5">
            <span className="text-eyebrow text-foreground-subtle">Agent</span>
            <select
              value={agentValue}
              onChange={(event) => handleChange('agent', event.target.value)}
              className={selectFieldClasses}
              disabled={filtersDisabled}
            >
              <option value="">All</option>
              {Array.isArray(sortedAgents) && sortedAgents.map((agentOption) => (
                <option key={agentOption._id} value={agentOption._id}>
                  {agentOption.name}
                  {agentOption.email ? ` (${agentOption.email})` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-eyebrow text-foreground-subtle">Timeline</span>
          <select
            value={timelineValue}
            onChange={(event) => handleChange('timeline', event.target.value)}
            className={selectFieldClasses}
            disabled={filtersDisabled}
          >
            <option value="">All</option>
            {REFERRAL_TIMELINE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {surveyValue && surveyCoverage && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-3 text-sm text-foreground-muted">
          <strong className="text-foreground">
            Survey coverage{' '}
            {surveyCoverage.eligible
              ? (surveyCoverage.sent / surveyCoverage.eligible).toLocaleString('en-US', { style: 'percent', maximumFractionDigits: 1 })
              : '—'}
          </strong>
          <span>
            At least one invitation sent for {surveyCoverage.sent.toLocaleString('en-US')} of{' '}
            {surveyCoverage.eligible.toLocaleString('en-US')} eligible transactions across all survey statuses.
          </span>
          {surveyCoverage.skipped > 0 && <span>{surveyCoverage.skipped.toLocaleString('en-US')} skipped.</span>}
        </div>
      )}
    </div>
  );
}
