export type FubEnrollment = { id: number; automationId: number; name: string; status: string };
export type AutomationChoice = { id: number; name: string; previousId: number };
export type AutomationList = { personId: number; enrollments: FubEnrollment[]; choices: AutomationChoice[] };
export type ReferralAutomationList = AutomationList & { isAdmin: boolean; canStart: boolean };

export const FUB_NEW_LEAD_AUDIT_PLAYBOOK = '2.0- Playbook: Qualify- Start New Lead Audit Plan';
export type FubAuditPlaybookResult = {
  automationId: number;
  enrollmentId: number;
  name: string;
  status: string;
  alreadyStarted: boolean;
};
