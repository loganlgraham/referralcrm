# Review incoming referrals with matching borrower emails

1. Keep webhook retries separate from new emails. Match a trimmed, case-insensitive borrower email against non-deleted referrals and serialize simultaneous imports for that address.
2. Hold the new intake outside referrals and reporting. Update a changed loan number on the existing referral with a silent history note. Flag a number already owned by another file.
3. Give admins an actionable bell item. Only acceptance creates a separate transfer with normal admin tasks. Keep pending reviews available until a decision.
4. Send the identified MC a branded message with the assigned agent's contact information and LOS instructions. Confirm a signed change request before notifying admins by bell and branded email. Never create a referral or reassign an agent on that request.
5. Check normal intake, duplicate delivery, decisions, loan history, permissions, and email behavior using synthetic data. Preserve the existing local FUB work and verify compatibility with the newer main branch.
