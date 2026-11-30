# Dashboard metric report builder

Build on `codex/dashboard-report-builder` and publish a Vercel preview for review before any production merge.

## Implementation todos

1. Establish shared report configuration, validated independent section windows, and completed-calendar-quarter support. Preserve existing saved reports and schedules.
2. Assemble mixed-window reports using canonical dashboard metrics. Add standalone close rate and contracts, AHA / AHA OOS / AGIT transfer and contract breakdowns, overdue referral fee balances, and next-seven-day closings with agent designations and working deal/referral links.
3. Redesign Settings as a compact report builder with per-section controls, an email preview, editable recurring schedules, presets, and recipient-independent CSV downloads.
4. Verify date boundaries, channel scoping, operational balances, output parity, API persistence, desktop/mobile interaction, and the production build.
5. Commit and push the preview branch, wait for its preview deployment, and provide review links. Leave production merge for a later instruction.

## Decisions

- Referral channel means AHA / AHA OOS / AGIT.
- Upcoming closings defaults to the next 7 days and is adjustable.
- Existing delivery cadences stay daily / Monday weekly / first-of-month at 7 AM Mountain.
- Each output section names its own date window; operational lists reflect current outstanding fees and scheduled future closings.
- Existing close-rate cohort definition is retained and explained in the builder.
