---
name: Push to FUB from Customer communication
overview: Keep automatic sends on Paired, add a manual push at every stage and route both by the current Referrio agent's designation.
todos:
  - id: receiver-tags
    content: Allow the exact AGIT tag in the FUB integration and test merging it with OOS tags and existing tags.
    status: pending
  - id: fub-routing
    content: Route both kinds of FUB send by the assigned agent's AHA, AHA OOS or AGIT designation. Keep intake and reporting independent.
    status: pending
  - id: manual-send
    content: Support all stages, preserve automatic Paired sends and apply the New Lead Audit rules to both paths and retries.
    status: pending
  - id: card-actions
    content: Put the send button and customer link in Customer communication and remove the manual action from the status card.
    status: pending
  - id: refresh-and-recovery
    content: Refresh the saved link and send result after a push, assignment change, or retry. Prevent duplicate handoffs.
    status: pending
  - id: verification
    content: Test all stages, access, routing, existing contacts, failed sends, and responsive layouts with isolated data.
    status: pending
---

# Push to FUB from Customer communication

Keep automatic FUB sends when a referral moves to **Paired** from the detail page or referral table. An authorized admin can also push at any stage without changing the referral's status. Both paths share one send history. Staff with FUB access can open the linked customer in a new tab and keep Referrio open.

## FUB routing

Use the **current Referrio assigned agent's designation** for both automatic and manual sends, even when the original intake mailbox differs. Apply this to imported referrals, manually entered referrals and agent introductions to AFC with a designated agent. The FUB assignment never changes the agent in Referrio.

| Referrio designation | FUB assignee | Tags on a normal handoff | New Lead Audit |
| --- | --- | --- | --- |
| AHA | Assigned agent's verified FUB user | `AFCLead`, MC acronym | Eligible at early stages only |
| AHA OOS | Kristen Truong | `OOS Referral`, `AFCLead`, MC acronym | Never |
| AGIT | Kristen Truong | `OOS Referral`, `AFCLead`, MC acronym, `AGIT` | Never |

- Use the original intake MC acronym when available and unambiguous. Preserve existing tags. Keep AHA reengagement rules for customers with an existing FUB agent, including retaining that agent and skipping the playbook.
- An eligible first AHA send can start the playbook at New Lead, Paired, In Communication or Active Lead. At **Under Contract, Closed, Lost or Terminated**, send the record and skip the playbook. Leave existing enrollments alone. Check the current stage again before starting or retrying automation.
- Keep the existing side selection. Seller referrals use the sell-side agent. Buyers and dual-sided referrals use the buy-side agent. A sell-side update on a dual-sided referral cannot trigger a second send.
- When the agent or designation is missing, keep the button visible with guidance to complete the assignment. Do not infer a destination from the mailbox. Require a verified user for AHA and a unique Kristen Truong match for both AHA OOS and AGIT.

## Card behavior

- Place **Push to FUB** at the top right of **Customer communication**. Put **Open in FUB ↗** immediately to its left when the customer is linked. On narrow screens let the link wrap below the title. Keep the existing activity, automations and link management controls.
- Remove **Send to Follow Up Boss** from **Where are they now?**. Reselecting the current stage must never act as a manual send.
- Show the action on every referral for admins with FUB access. If an agent, destination or verified FUB account is missing, keep the button visible and explain what is needed beside it. Keep current viewer permissions for the record link. Managers with viewing access cannot push.
- A saved link and a completed push mean different things. An already linked customer can still be due for a first push. A completed push shows **✓ Sent to FUB** in the same spot and keeps the link available. Repeated clicks must never create another customer, repeat notes or restart automation.
- While sending, disable the action. Offer **Retry** for known incomplete steps and **Check status** when the result is pending or unclear. Show the actual result without saying the referral moved to Paired.

## Implementation sequence

1. **Accept the AGIT tag.** The [FUB receiver](https://github.com/loganlgraham/fub-intelligence-agent/blob/main/lib/intelligence/referrio-handoff.ts#L16-L18) currently rejects `AGIT`. Extend its allowed tags by that exact value, verify the saved tags and keep invalid tags blocked. Test the full AGIT combination, preservation of existing tags and repeat requests. The receiver needs to support the tag before Referrio starts sending it.
2. **Separate outbound routing from intake.** Add a shared FUB-specific rule using `routingAgent` in `src/lib/referral-routing.ts`. Use it for the card, agent mapping, authorized FUB context, Paired trigger, send preview and execution. Keep the existing mailbox and agent suggestion logic, reporting, fee rules and verified FUB account unchanged. Preserve the real Referrio agent in the notes. Keep the current MC fields for all three designations and the OOS agent fields for AHA OOS. Only AHA uses the individual FUB mapping and existing AFC source and reengagement rules.
3. **Separate sending from stage changes.** Use the existing `/api/referrals/[id]/fub-send` flow. In `src/lib/server/mock-fub-send.ts`, scope the Paired check to the automatic path. Keep access, customer, approval and environment checks. Revalidate agent, designation and destination on the server, including changes between AHA OOS and AGIT where the FUB user stays the same. Flag conflicting partial sends for review. Preserve lender, note order and agent visibility rules. Manual pushes never call the status API, change a deal, reset time in stage or trigger status emails or tasks.
4. **Move the controls.** In `referral-detail-client.tsx`, show the card to authorized staff even when assignment is incomplete. Keep access to saved links independent of send readiness and preserve account and referral checks. In `intelligence-panel.tsx`, build the link from the verified domain and the authorized borrower's positive FUB person ID using `/2/people/view/{personId}`, `target="_blank"` and `rel="noopener noreferrer"`. Remove the duplicate link in `referral-automations.tsx` and the manual action in `status-changer.tsx`. Update the assignee text and mapping controls in `referral-header.tsx`.
5. **Keep the card current.** Refresh the saved link and send state after automatic or manual sends, assignment changes, mapping changes and link edits. Show the link for existing records and as soon as a push saves a customer, even after a partial send or when activity is unavailable. Respect link corrections and removals. Offer manual link review if a prior removal prevents saving a new link. Never reconstruct a customer URL from a name, old attempt or referral ID.
6. **Verify in isolation.** Test all eight stages for each designation, conflicting mailbox and agent designations in both directions, agent-created referrals, missing assignments, both sides, changed designations and unauthorized users. Verify manual then Paired, Paired then manual, concurrent clicks and interrupted retries produce one handoff. Check corrected links, the new-tab destination, mobile layout and removal of the old link. Run focused tests in both repositories, application type checks and browser checks using the isolated fixture. No replay of past handoffs or bulk changes to FUB records.
