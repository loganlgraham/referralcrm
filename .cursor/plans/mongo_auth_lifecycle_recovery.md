# Mongo authentication and connection lifecycle recovery

1. Replace the legacy MongoDB auth adapter with the maintained MongoDB 6 adapter, resolving the current shared client separately for each adapter operation. Preserve NextAuth 4 authentication behavior and avoid connecting during module loading.
2. Upgrade the Vercel database-pool helper to the verified version that uses request deadlines and clamps idle timers, without changing MongoDB pool sizes or timeout settings.
3. Preserve an existing client after a successful primary ping even when Mongoose's heartbeat-based readiness getter is stale, while retaining explicit close and replacement protections.
4. Add regression coverage using the actual adapter and Mongoose readiness behavior, then run focused tests and a production build before review.

This change addresses confirmed application and helper lifecycle defects. It does not assume that every observed Atlas connection timeout has the same cause.
