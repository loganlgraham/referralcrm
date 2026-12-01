# Dashboard report refinements

Continue on `codex/dashboard-report-builder` and update the existing draft PR and preview deployment.

1. Add row-end grip handles for moving report sections, with pointer/touch and keyboard support. Preserve the selected order in all report outputs, presets, and schedules.
2. Show close rate for AHA OOS, AHA, and AGIT using canonical received-period cohort definitions and clear denominators.
3. Break new contracts into mutually exclusive assigned-agent only, AFC only, both, neither, and missing-information groups as needed. Keep channel totals and avoid double-counting referrals with multiple deals.
4. Restrict overdue balances to eligible deals closed at least seven calendar days ago with at least $50 outstanding after receipts.
5. Verify drag behavior, saved order, cohort and contract classifications, inclusive overdue thresholds, and the production build. Push and wait for the preview deployment; keep production unmerged.
