# KPI closing dates and agent classification

Apply the user's reporting rules without changing inbound lead routing or Follow Up Boss handoffs.

1. Separate reporting classification from intake routing. For referral cohorts, prefer the assigned agent's AHA/AHA OOS/AGIT designation over the original mailbox. For deal metrics, prefer the deal's agent, then the corresponding buy/sell agent, then the referral's assigned agent. Retain intake information as a fallback where no agent classification exists.
2. Apply these rules consistently to dashboard, report preview, email, scheduled reports and CSV. Count closings by closing date. Keep close rates tied to the received-date cohort, including monthly trend buckets, so later closings credit the month the referral was received. Keep numerator and denominator populations aligned. Update descriptions to explain the distinction.
3. Add regression coverage for prior-year referrals closing this year, referrals closing in later months, mismatched intake/agent channels, separate buy/sell agents and payment-agent fallbacks. Run focused report/dashboard checks and the production build. Independently verify that existing FUB routing and push tests still pass and that no FUB handoff code or stored routing fields changed.

No production data updates, sends, deployment, commits or pushes are part of this task.
