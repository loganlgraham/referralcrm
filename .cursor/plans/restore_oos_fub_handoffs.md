# Restore the deployed FUB handoff rules

The November 30 OOS/FUB release was deployed from `codex/fub-afclead-mc-note` without being merged into `main`. Later `main` deployments omitted that implementation, suppressing OOS sends and their retry link.

1. Merge the previously deployed handoff branch into the current main history, preserving the dashboard/report and Mountain-time changes.
2. Verify the restored OOS assignment to Kristen Truong, OOS Referral and AFCLead tags, Logan Graham lender, MC contact note, intake link, and the AHA-only source/reengagement rules.
3. Run the affected tests and production build; review the combined diff.
4. Release from main so subsequent main deployments retain these rules, then verify the production revision and Parris Carter's handoff status.
