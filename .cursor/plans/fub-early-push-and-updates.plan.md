---
name: Send available referral details and fill in missing contacts later
todos:
  - id: initial-owner
    content: Ask for the intended designation only when no Referrio agent is assigned. Show AHA OOS and AGIT first, with AHA as the last option.
    status: pending
  - id: early-send
    content: Send available information once, save the FUB customer link and track which details were confirmed.
    status: pending
  - id: contact-update
    content: Offer an update on the same customer when new agent or MC details become available.
    status: pending
  - id: verification
    content: Verify early sends, updates, Paired automation, conflicts and retries in both repositories.
    status: pending
---

# Send available referral details and fill in missing contacts later

## Customer communication

Keep one button at the top right. Keep **Open in FUB ↗** visible whenever the customer is linked.

| Situation | Button | What happens |
| --- | --- | --- |
| First send | **Push to FUB** | Send available customer and intake details. Leave missing contacts blank. |
| Waiting for an assignment | **Sent to FUB ✓** | Show the selected designation, such as “Waiting for AGIT agent details.” |
| New details available | **Update FUB** | Name exactly what can be added, such as “OOS agent” or “Mortgage consultant and AGIT agent.” |
| Update confirmed | **Sent to FUB ✓** | Keep the link and return to the sent state until more details become available. |

## First manual push without a Referrio agent

Use a persistent confirmation in the existing pop-up style. Ask **Which type of agent will handle this referral?** Lead with AHA OOS and AGIT, which account for nearly all early sends. Keep AHA available as the last option. Show the FUB recipient alongside each choice. Require an explicit selection before enabling **Push to FUB**. **Cancel** closes without sending. A missing MC alone never triggers this prompt. If an agent is already assigned, use their verified designation as usual.

| Choice | Initial FUB agent on a new record | Lead source | When the agent is assigned in Referrio |
| --- | --- | --- | --- |
| AHA OOS | Kristen Truong | Referrio | Keep Kristen and fill the missing OOS fields |
| AGIT | Kristen Truong | Referrio | Keep Kristen, fill the same OOS fields and verify the AGIT tag |
| AHA | Logan Graham, broker account | AFC | Transfer to the verified AHA agent |

For AGIT, apply and verify `AGIT` on the customer's first push even if the agent details are missing. Keep `OOS Referral`, `AFCLead` and the verified MC acronym when available. When adding details later, confirm the same FUB customer still carries `AGIT` and merge it if missing. Keep the AGIT designation in Referrio and show it in the card.

The connected account has two active users named Logan Graham. Verify the broker (ID 2) separately from the existing lender (ID 6). Verify Kristen Truong (ID 3) in the same account. Use IDs and verify account, role and active status before sending. Stop for review if the destination cannot be confirmed. Preserve existing FUB owners. Require an email or phone when creating a customer.

Save the choice with the FUB send, separate from the referral's actual assignment, intake and reporting. Reuse it on retries. Only transfer a newly created AHA record if Referrio placed it with Logan temporarily and he still holds it. For a different final designation or an ownership change in FUB, show the discrepancy for review before changing ownership or tags. The current integration cannot correct the lead source through a later contact update.

## Implementation

1. Allow a manual push before pairing. Save the confirmed customer ID. Separate a successful send with unavailable details from a failed send. Omit placeholder notes. Defer any MC-dependent note until the necessary details exist. Preserve note visibility, existing customer protections and the original intake MC tag rule.
2. Track confirmed fields per referral and linked FUB customer. Refresh the button after agent and MC changes. On update, verify the saved link has not changed and read the current FUB fields. Only fill blank fields with known values. Keep conflicting values intact and flag them for review. For both OOS and AGIT, use the assigned Referrio agent's first name, last name, phone and email in the four OOS fields. Use the equivalent MC fields for a new consultant. Verify the saved values before marking them sent.
3. Reuse the same contact for manual updates and automatic Paired sends. Never recreate a contact, repeat a delivered note or restart an automation. Keep AHA audit eligibility tied to a confirmed agent handoff and the current stage. Exclude temporary ownership and field updates from new handoff counts. Preserve the OOS, AGIT and reengagement exclusions.
4. Test both contacts missing, either missing, assignment in either order, partial contact details, existing FUB values, changed links, legacy sends, Paired after a manual push, simultaneous clicks and uncertain outcomes. Check desktop and mobile with isolated records.
