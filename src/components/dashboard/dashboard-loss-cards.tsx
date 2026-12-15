'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { DashCard, DashCardEmpty, DashboardViewButtons } from '@/components/dashboard/dashboard-ui';
import { buttonClasses } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDateMST, formatNumber } from '@/utils/formatters';

const views = [
  { id: 'terminated', label: 'Terminated deals' },
  { id: 'lost', label: 'Lost referrals' }
] as const;

export type LossView = (typeof views)[number]['id'];

interface Reason {
  label: string;
  value: number;
  percentage: number;
}

export interface DashboardLossData {
  terminatedDeals: {
    breakdown: Reason[];
    totalLostReferralFeeCents: number;
    totalDeals: number;
    deals: {
      id: string;
      reasonLabel: string;
      lostReferralFeeCents: number;
      mcName: string;
      agentName: string;
    }[];
  };
  lostReferrals: {
    breakdown: Reason[];
    referrals: {
      referralId: string;
      borrowerName: string;
      reasonLabel: string;
      reasonInferred: boolean;
      lostAt: string;
      dateEstimated: boolean;
    }[];
  };
}

// Keep the termination colors and give the longer list of loss reasons distinct swatches.
const colors = [
  'hsl(var(--info))', 'hsl(var(--accent))', 'hsl(var(--success))', 'hsl(var(--signal))',
  'hsl(var(--warning))', '#1697a6', '#a44380', '#e4ab32', '#7685cc', '#80a648',
  '#533760', '#57bca1', 'hsl(var(--text-subtle))'
];

function ReasonPie({
  reasons, selected, onSelect
}: {
  reasons: Reason[];
  selected: string | null;
  onSelect: (reason: string) => void;
}) {
  const angles = [-Math.PI / 2];
  for (const reason of reasons) {
    angles.push(angles[angles.length - 1] + (reason.percentage / 100) * 2 * Math.PI);
  }
  const point = (angle: number) => `${80 + 78 * Math.cos(angle)} ${80 + 78 * Math.sin(angle)}`;

  return (
    <div className="mt-4 grid items-center gap-3 sm:grid-cols-[2fr_3fr] lg:grid-cols-1 xl:grid-cols-[2fr_3fr]">
      <svg viewBox="0 0 160 160" aria-hidden="true" className="mx-auto w-full max-w-[11rem]">
        {reasons.map((reason, index) => (
          <g
            key={reason.label}
            fill={colors[index % colors.length]}
            className="cursor-pointer transition-opacity hover:opacity-80"
            opacity={selected && selected !== reason.label ? 0.3 : 1}
            onClick={() => onSelect(reason.label)}
          >
            <title>{reason.label} · {formatNumber(reason.value)} ({reason.percentage.toFixed(1)}%)</title>
            {reasons.length === 1 ? (
              <circle cx={80} cy={80} r={78} />
            ) : (
              <path
                d={`M80 80 L${point(angles[index])} A78 78 0 ${reason.percentage > 50 ? 1 : 0} 1 ${point(angles[index + 1])} Z`}
                stroke="hsl(var(--surface-raised))"
                strokeWidth={1}
              />
            )}
          </g>
        ))}
      </svg>
      <div className="min-w-0 space-y-0.5">
        {reasons.map((reason, index) => (
          <button
            key={reason.label}
            type="button"
            aria-pressed={selected === reason.label}
            onClick={() => onSelect(reason.label)}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring',
              selected === reason.label && 'bg-surface-subtle'
            )}
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ backgroundColor: colors[index % colors.length] }}
            />
            <span className="min-w-0 flex-1 break-words font-medium text-foreground">{reason.label}</span>
            <span className="text-numeric whitespace-nowrap text-foreground-muted">
              {formatNumber(reason.value)} ({reason.percentage.toFixed(1)}%)
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function DashboardLossCards({
  view, onViewChange, terminatedDeals, lostReferrals
}: DashboardLossData & {
  view: LossView;
  onViewChange: (view: LossView) => void;
}) {
  const [filter, setFilter] = useState<string | null>(null);
  const isLost = view === 'lost';
  const reasons = isLost ? lostReferrals.breakdown : terminatedDeals.breakdown;
  const selected = reasons.some((reason) => reason.label === filter) ? filter : null;
  const matches = (row: { reasonLabel: string }) => !selected || row.reasonLabel === selected;
  const referrals = selected && isLost ? lostReferrals.referrals.filter(matches) : lostReferrals.referrals;
  const deals = selected && !isLost ? terminatedDeals.deals.filter(matches) : terminatedDeals.deals;
  const lostFees = selected && !isLost
    ? deals.reduce((sum, deal) => sum + deal.lostReferralFeeCents, 0)
    : terminatedDeals.totalLostReferralFeeCents;
  const title = isLost ? 'Lost referrals' : 'Terminated deals';
  const empty = isLost ? 'No lost referrals this period.' : 'No terminated deals this period.';

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <DashCard className="min-w-0">
        <DashboardViewButtons
          views={views}
          activeId={view}
          onChange={(next) => {
            if (next !== view) setFilter(null);
            onViewChange(next);
          }}
        />
        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-eyebrow text-foreground-subtle">{title} by reason</h3>
          <span className="text-xs font-semibold text-foreground-muted">
            {formatNumber(isLost ? lostReferrals.referrals.length : terminatedDeals.totalDeals)} total
          </span>
        </div>
        {reasons.length ? (
          <>
            <p className="mt-1 text-xs text-foreground-muted">Select a reason to filter the list.</p>
            <ReasonPie
              reasons={reasons}
              selected={selected}
              onSelect={(reason) => setFilter(reason === selected ? null : reason)}
            />
          </>
        ) : <DashCardEmpty message={empty} className="mt-4 rounded-md bg-surface-muted py-16" />}
      </DashCard>

      <div className="min-w-0 lg:relative lg:min-h-0">
        <DashCard className="flex flex-col lg:absolute lg:inset-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-eyebrow text-foreground-subtle">
                {isLost ? 'Lost referrals' : 'Lost referral fees'}
              </h3>
              <p className="text-numeric mt-2 text-2xl font-semibold tracking-[-0.02em] text-foreground" aria-live="polite">
                {isLost ? formatNumber(referrals.length) : formatCurrency(lostFees)}
              </p>
              <p className="text-xs text-foreground-muted">
                {isLost ? 'Marked lost this period, newest first' : `${formatNumber(deals.length)} terminated ${deals.length === 1 ? 'deal' : 'deals'}`}
              </p>
            </div>
            {selected && (
              <button type="button" className={buttonClasses({ variant: 'secondary', size: 'sm' })} onClick={() => setFilter(null)}>
                Show all
              </button>
            )}
          </div>

          {reasons.length ? (
            <ul
              key={selected ?? view}
              aria-label={title}
              className="mt-3 max-h-96 min-h-0 divide-y divide-border overflow-y-auto lg:max-h-none"
            >
              {isLost ? referrals.map((referral) => (
                <li key={referral.referralId}>
                  <Link
                    href={`/referrals/${referral.referralId}`}
                    prefetch={false}
                    className="group flex items-center gap-2 rounded-md py-3 no-underline hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="break-words text-sm font-semibold text-foreground group-hover:underline">
                          {referral.borrowerName}
                        </span>
                        <time dateTime={referral.lostAt} className="whitespace-nowrap text-xs text-foreground-muted">
                          {referral.dateEstimated ? 'Est. ' : ''}{formatDateMST(referral.lostAt)}
                        </time>
                      </div>
                      <p className="mt-0.5 break-words text-xs text-foreground-muted">
                        {referral.reasonLabel}{referral.reasonInferred ? ' (inferred)' : ''}
                      </p>
                    </div>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-foreground-subtle" />
                  </Link>
                </li>
              )) : deals.map((deal) => (
                <li key={deal.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{deal.mcName}, {deal.agentName}</p>
                    <p className="text-xs text-foreground-subtle">{deal.reasonLabel}</p>
                  </div>
                  <p className="whitespace-nowrap text-sm font-semibold text-danger">
                    {formatCurrency(deal.lostReferralFeeCents)}
                  </p>
                </li>
              ))}
            </ul>
          ) : <DashCardEmpty message={empty} />}
        </DashCard>
      </div>
    </div>
  );
}
