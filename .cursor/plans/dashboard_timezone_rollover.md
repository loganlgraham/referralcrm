# Correct dashboard timezone rollover

The dashboard computes preset periods in the server timezone while displaying browser-local dates. At UTC midnight on November 30, Mountain Time, This Month incorrectly queries December.

1. Use America/Denver for dashboard period boundaries, comparison periods, and trend buckets; preserve explicit report timestamps and add rollover/DST regression coverage.
2. Align dashboard preset labels and current/next-month closing counters with Mountain Time.
3. Run focused dashboard tests and source typechecking; report the cause and local fix without deploying.
