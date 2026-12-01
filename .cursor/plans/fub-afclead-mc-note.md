# FUB referral contact details

1. Base changes on the currently deployed Referrio and FUB receiver commits. Verify Logan Graham's lender account and the supplied consultant directory.
2. Add AFCLead for AHA and AHA OOS, retaining OOS Referral and existing tags. Assign Logan's verified lender account without changing agent routing.
3. Resolve consultant full name, email, and direct phone from the supplied directory, falling back to the assigned consultant record for unlisted consultants. Send this as a separate note alongside the original intake, with safe retry handling.
4. Test both handoff paths, lender confirmation, note separation, and partial failures. Build and deploy both services to production, then verify deployment status and HTTP health.
