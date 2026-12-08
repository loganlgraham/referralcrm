# FUB notes client attribution

1. Trace the shared AHA and AHA OOS summary path and identify how note authors and client names reach the summarizer.
2. Label note authors and dates explicitly, provide the referral's client identity separately, and instruct the summarizer to keep client identity distinct from authorship.
3. Add regression coverage for Kristen Truong as the note author, another person as the client, missing client names, hidden notes, and both handoff routes.
4. Run the focused notes and handoff tests plus application type checking, then review the diff. Existing FUB notes are outside this code change.
