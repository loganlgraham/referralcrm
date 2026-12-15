import type { RemoteCustomer, RemoteResult } from '@/lib/intelligence/remote';
import type { BuyerStageSync } from '@/lib/intelligence/links';
import type { FubBuyerStage } from '@/lib/fub/buyer-stage';

export type PanelLink = {
  personId: number;
  participantKey: string;
  stageSync?: BuyerStageSync;
  stageTarget?: FubBuyerStage;
};

export type PanelActivity =
  | { status: 'not_requested' }
  | { status: 'not_found' }
  | { status: 'unavailable' }
  | { status: 'not_configured' }
  | { status: 'no_activity'; personStage: string | null; coverageDetail: string | null }
  | {
      status: 'ready';
      personStage: string | null;
      incomplete: boolean;
      latest: RemoteCustomer['latest'];
      followUp: RemoteCustomer['followUp'];
      fubAssignedUser: RemoteCustomer['fubAssignedUser'];
      projectedClosings: RemoteCustomer['projectedClosings'];
      referrioAgent: string | null;
      agentsDiffer: boolean;
      freshnessNote: string;
      coverageDetail: string | null;
    };

export type PanelResponse = {
  officialScoring: false;
  access: 'allowed' | 'denied';
  link: PanelLink | null;
  activity: PanelActivity;
  saved?: boolean;
};

export function deniedPanel(): PanelResponse {
  return { officialScoring: false, access: 'denied', link: null, activity: { status: 'not_requested' } };
}

export function savedPanel(personId: number | null, participantKey: string): PanelResponse {
  return {
    officialScoring: false,
    access: 'allowed',
    saved: true,
    link: personId ? { personId, participantKey } : null,
    activity: { status: 'not_requested' },
  };
}

/** The saved person id stays on the response when the activity read fails. */
export function panelFromRead(input: {
  stageSync?: BuyerStageSync;
  stageTarget?: FubBuyerStage;
  participantKey: string;
  personId: number | null;
  referrioAgent: string | null;
  remote: RemoteResult | null;
  agentsDiffer: boolean;
}): PanelResponse {
  const link = input.personId ? {
    personId: input.personId, participantKey: input.participantKey,
    ...(input.stageSync ? { stageSync: input.stageSync } : {}),
    ...(input.stageTarget ? { stageTarget: input.stageTarget } : {}),
  } : null;
  if (input.remote?.state === 'unavailable' && input.remote.reason === 'not_configured') {
    return { officialScoring: false, access: 'allowed', link, activity: { status: 'not_configured' } };
  }
  if (!link) {
    return {
      officialScoring: false,
      access: 'allowed',
      link: null,
      activity: input.remote?.state === 'unavailable' ? { status: 'unavailable' } : { status: 'not_requested' },
    };
  }
  if (!input.remote) {
    return { officialScoring: false, access: 'allowed', link, activity: { status: 'not_requested' } };
  }
  if (input.remote.state === 'unavailable') {
    return { officialScoring: false, access: 'allowed', link, activity: { status: 'unavailable' } };
  }
  if (input.remote.state === 'not_found') {
    return { officialScoring: false, access: 'allowed', link, activity: { status: 'not_found' } };
  }
  if (input.remote.state === 'no_records') {
    return { officialScoring: false, access: 'allowed', link, activity: { status: 'no_activity', personStage: input.remote.personStage, coverageDetail: input.remote.coverageDetail ?? null } };
  }
  return {
    officialScoring: false,
    access: 'allowed',
    link,
    activity: {
      status: 'ready',
      personStage: input.remote.personStage,
      incomplete: input.remote.state === 'incomplete',
      latest: input.remote.latest,
      followUp: input.remote.followUp,
      fubAssignedUser: input.remote.fubAssignedUser,
      projectedClosings: input.remote.projectedClosings,
      referrioAgent: input.referrioAgent,
      agentsDiffer: input.agentsDiffer,
      freshnessNote: input.remote.freshness.note,
      coverageDetail: input.remote.coverageDetail ?? null,
    },
  };
}
