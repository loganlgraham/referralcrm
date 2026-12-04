# FUB referral note cleanup

1. Start from current main on `codex/fub-referral-notes` and trace the normal handoff and existing reengagement path.
2. Export only the original intake body, removing email headers, SendGrid open-tracking links, and excessive whitespace while retaining useful body content and the existing Referrio link.
3. Build a concise summary from all referral notes visible to agents, excluding hidden notes before summarization. Provide tidy fallback content when summarization is unavailable.
4. Send intake, mortgage consultant details, then the notes summary so FUB displays the summary first. Preserve receipts for each note so retries cannot duplicate earlier notes, and retain the dedicated reengagement behavior.
5. Verify cleanup, privacy filtering, note ordering, retry behavior, and both AHA handoff routes with focused tests and the application build.
