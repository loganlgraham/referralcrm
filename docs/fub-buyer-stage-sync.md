# Buyer stages in Follow Up Boss

Referrio updates FUB contact stages only for **AHA OOS and AGIT purchases**. AHA agents manage their own stages in FUB. All three groups still use the same FUB account for handoffs, contact details and activity.

Referrio checks the buyer’s assigned agent and the current purchase deal. An AHA or unknown agent designation blocks the update. Before an agent is assigned, a successful early OOS or AGIT handoff must match the linked borrower. The same rules apply to the admin button, automatic changes and retries.

A seller-only referral has no target. When a customer is buying and selling, the sale can close while the buyer is still in Showing Homes. A sale update never moves the FUB contact. Changing a stage in FUB does not change Referrio.

| Referrio purchase | FUB contact stage |
| --- | --- |
| New Lead or Paired before outreach | Lead |
| Paired with a logged first attempt | Attempted Contact |
| In Communication | Spoke with Customer |
| Active Lead | Showing Homes |
| Under Contract through Clear to Close | Under Contract |
| Closed, Payment Sent or Payment Received | Closed |
| Lost | Nurture |
| Lost because the contact is duplicate or invalid | Trash |
| Terminated without a follow-up decision | Nurture |

When a contract falls through, the buyer’s next status takes precedence. For example, a buyer still shopping returns to Showing Homes. A new pairing or outreach attempt preserves contact progress already recorded in FUB. An initial handoff that only adds a reengagement note also leaves the existing stage alone.

## Existing contacts

The next purchase update, first outreach attempt or saved borrower link triggers a sync. An admin can also open **Customer communication** on a linked referral and select **Sync buyer to** followed by the proposed stage when it differs from the stored FUB stage. Opening the page by itself does not send an update.

If two referrals share a FUB contact, Referrio leaves its stage alone while another active purchase is AHA or has an unverified designation. It also holds a move to Nurture or Trash that would conflict with another purchase. Verify the links before correcting the duplicate. When only the sale has a duplicate or invalid reason, the purchase never inherits that reason.

## Release and verification

1. Release the matching `update_stage` operation in the FUB Intelligence service first. It uses the existing signed handoff, reads the linked person, updates only the stage when needed and reads it back.
2. Release Referrio with the existing production AHA handoff settings and `CRON_SECRET`. The scheduled route `/api/cron/fub-buyer-stages` checks pending work every five minutes. Preview and fixture environments cannot make live stage writes.
3. On an OOS or AGIT test buyer, verify that an Active Lead appears as Showing Homes, that changing only a sale leaves the stage unchanged, and that closing the purchase moves it to Closed. Verify an AHA purchase has no stage update or sync button. Account automations triggered by stage changes can still run in FUB.

Changing a link clears work for the previous contact. A failed request leaves the CRM save intact. Retries read the current buyer status and check the current link again. The panel shows recent FUB confirmations while the stored activity feed catches up.
