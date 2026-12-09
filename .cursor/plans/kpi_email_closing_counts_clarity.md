# Show closing volume separately from the close-rate calculation

1. Reconcile the regenerated report against live MongoDB and the deployed helpers. Confirm closing-date volume independently of the referral-received cohort, including exact channel membership changes.
2. Update each existing close-rate row to state its closing-date count separately from the closings attributable to referrals received in the selected period. Preserve the calculation, settings, time windows and FUB routing. Include closing counts even when there are no referrals in the received cohort.
3. Verify HTML, text, preview and CSV outputs with regression cases for 129 period closings versus 111 closings from 635 received referrals, empty cohorts, and unclassified closings. Run report/API checks and the production build, then publish the follow-up under the user's existing commit-and-push authorization.
