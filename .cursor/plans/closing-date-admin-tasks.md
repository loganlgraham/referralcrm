---
name: Closing tasks follow deal closing dates
overview: Anchor closing-related admin tasks to each deal's closing date, reschedule open tasks when dates change, and preserve completed work and manual scheduling.
todos:
  - id: closing-task-scheduling
    content: Add per-deal closing task rules, Mountain-time date calculations, and idempotent reconciliation including existing tasks.
    status: pending
  - id: closing-task-triggers
    content: Reconcile closing tasks when deals are created, edited, closed, terminated, or removed, including referrals with both buy and sell deals.
    status: pending
  - id: closing-task-verification
    content: Test date shifts, daylight saving time, separate deals, task history, manual scheduling, missing dates, and lifecycle transitions; run source type checking.
    status: pending
isProject: false
---

# Closing task scheduling

- Keep contract-entry tasks and the ten-day midway check on their current schedule.
- Anchor document confirmation at closing minus 7 calendar days, closing confirmation at minus 3, closing-status/map/congratulations tasks at plus 1, and fee receipt at plus 10.
- Apply the next-day rule to AHA/AGIT closing congratulations and survey tasks too.
- Use 8:00 AM America/Denver, with calendar arithmetic independent of the server timezone and daylight saving transitions.
- Give each deal a stable task cycle so changing its date updates open tasks rather than adding copies. Label the deal/side in task descriptions.
- Preserve completed/dismissed tasks and manual due-date overrides/snoozes. Retain the existing contract-relative fallback until a closing date is supplied.
- Keep post-closing work after the deal closes, dismiss obsolete pre-closing work, and stop tasks for terminated/deleted/outside-agent deals. Fee follow-up stops when no balance remains.
- Adapt legacy referral-level closing tasks conservatively to the matching contract entry; preserve their resolution history. Reconcile existing open closing tasks through the scheduled closing-reminder run as well as deal mutations.
- Verify behavior with focused scheduling/reconciliation and API tests; no live database mutation or deployment is needed for this code change.
