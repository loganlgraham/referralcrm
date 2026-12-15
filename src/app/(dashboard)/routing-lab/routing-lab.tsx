'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AgentRoutingProfile } from '@/components/people/agent-routing-profile';
import { RoutingComparison } from '@/components/referrals/routing-preview';
import { PageHeader } from '@/components/ui/page-header';
import { buttonClasses } from '@/components/ui/button';
import { selectFieldClasses } from '@/components/ui/field-group';

export function RoutingLab({ referralId, agents }: { referralId: string; agents: { name: string; id: string }[] }) {
  const [revision, setRevision] = useState(0);
  const [agentId, setAgentId] = useState(agents[0].id);
  const agent = agents.find(a => a.id === agentId) ?? agents[0];
  return (
    <>
      <PageHeader eyebrow="Admin preview" title="AHA routing"
        description="Compare picks with and without the MC’s email. No assignments, KPI changes or Follow Up Boss sends."
        actions={<Link href={'/referrals/' + referralId} className={buttonClasses({ variant: 'secondary' })}>Open sample referral</Link>}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 space-y-3">
          <h2 className="flex min-h-9 items-center font-display text-lg font-semibold">Casey Morgan</h2>
          <div className="rounded-card border border-border bg-surface p-4 shadow-card sm:p-5">
            <RoutingComparison referralId={referralId} revision={revision} allowTestZip />
          </div>
        </div>
        <div className="min-w-0 space-y-3">
          <label className="flex min-h-9 flex-wrap items-center justify-between gap-2 font-display text-lg font-semibold">
            Agent experience
            <select className={selectFieldClasses + ' max-w-44'} value={agent.id} onChange={e => setAgentId(e.target.value)}>
              {agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <AgentRoutingProfile key={agent.id} agentId={agent.id} agentName={agent.name} localOnly defaultOpen onSaved={() => setRevision(n => n + 1)} />
          <p className="px-1 text-xs leading-5 text-foreground-muted">
            Both agents start with sample experience. Try the transaction screenshot under Leah Wells. Approve rows to see the comparison update.
          </p>
        </div>
      </div>
    </>
  );
}
