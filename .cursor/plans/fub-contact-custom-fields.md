# FUB mortgage consultant and out-of-state agent fields

Populate the existing MC First, MC Last, MC Phone, and MC Email custom fields for AHA and AHA OOS handoffs. Populate OOS First, OOS Last, OOS Phone, and OOS Email only for AHA OOS, using the routed Referrio agent.

1. Build a separate, allowlisted custom-field payload from the current MC and routed agent. Omit missing values and all OOS fields for AHA.
2. Carry that payload through the existing handoff, including MC-only updates for existing AHA contacts. Keep the existing intake, ownership, notes, and automation rules.
3. Extend the trusted FUB integration to validate the eight existing text fields, apply supplied values, and verify the returned values. Keep older callers compatible.
4. Check AHA/OOS routing, missing values, reengagement, and retry behavior with focused tests, then verify both applications build.

This changes future handoffs. It does not replay completed handoffs or bulk-update existing contacts.
