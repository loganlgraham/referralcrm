# Settings report audit — December 8, 2026

Verified with read-only queries against the connected MongoDB Atlas `referralCRM` cluster, database `test`. The deal IDs match those in the supplied report. All periods use America/Denver. No production records were changed.

## Record checks

| Module | Verified result | Finding |
| --- | --- | --- |
| New contracts, Nov 30–Dec 6 | 8 distinct buyer referrals: AHA 2, AHA OOS 6; AFC only 5, both 3, agent only 0 | Matches. Uses the latest non-terminated contract per referral in the window. |
| Upcoming closings, Dec 8–14 | 2, closing Dec 12 and Dec 14 | Matches both linked deals. |
| December closings | 2 using the assigned agent | Matches. These are closing-date events, independent of referral received date. |
| Old December pipeline | 13 active referrals received in December; $3,204,694 in their pre-approval amounts | Matches the calculation, but is not the current pipeline. |
| Old December under-contract count | 13 open contracts with a payment invoice/update date in December | Matches the calculation but uses a different population from the preceding 13. |
| Current pipeline, all dates | 347 shopping referrals without an open contract; 21 open contracts; $125,970,458 estimated property value | Correct current snapshot. Shopping pre-approvals are $120,151,049; open-contract property values/fallback pre-approvals are $5,819,409. This is property value, not fee revenue. |
| YTD close rate | 191 eligible closed deals / 981 referrals = 19.5% | Matches the documented deal-based calculation. The deals belong to 187 distinct referrals; unique-referral conversion would instead be 19.1%. |
| Close-rate channels | AHA OOS 111/647, AHA 77/313, AGIT 3/15 | Matches, but the old breakdown omitted 6 unclassified referrals with no eligible closings. |
| December participation | AFC 1/2 = 50%; AHA OOS agent 2/2 = 100%; no AHA closings | The AHA rate has no denominator and should be “—”, not 0%. |
| MC transfers, Nov 30–Dec 6 | 11; individual counts 3, 3, 2, 1, 1, 1 | Every consultant count matches, including original-MC attribution after reassignment. |
| Referrals received, Nov 30–Dec 6 | AHA 4, AHA OOS 7, Unpaired 1; total 12 | Matches. Unpaired referral explains 12 received versus 11 transfers. |
| YTD revenue | $644,007.60 | All 12 displayed monthly amounts match after whole-dollar rounding. |
| Funnel, Sep 10–Dec 8 | 166 → 155 → 109 → 39 → 25 → 15; Lost 35; old Terminated 1 | Ran the actual funnel helper on all 166 histories. Every conversion percentage, average duration, and lost-reason bucket matches. |
| Terminated deals, Nov 30–Dec 6 | 3; Inspection 2, Changed Mind 1; lost fees $812 | Matches the three linked deals. Two referrals predate Sep 10. One legacy deal uses an update-date fallback because it has no saved termination date. |

## Why the termination totals differed

The dedicated section counts terminated **deals** dated in its selected window, from referrals of any age. The funnel's terminal figure describes **referral status** within a received-date cohort. A terminated contract can leave its referral shopping again or lost; a referral can also have several contracts. The two figures do not measure the same thing, even with identical date ranges.

## Implemented changes

- Keep termination totals, reasons, and lost fees only in the termination section. Disclose legacy date estimates.
- Keep lost-referral reasons in the received-referral funnel and explain its cumulative stage counts.
- Replace the overlapping executive overview with a revenue summary; leave contract, conversion, and closing counts in their own modules.
- Keep consultant counts in the transfer module and intake-channel totals in the referrals-received module.
- Separate shopping referrals from actual open contracts, using current records regardless of selected historical dates.
- Show close-rate unclassified referrals and preserve unknown-state revenue so breakdowns reconcile.
- Show participation denominators; exclude missing choices from both rates and outside-provider counts; use “—” for no known outcomes.
- Apply the referral-channel filter consistently to historical metrics, upcoming closings, and overdue payments while preserving actual agent details.
- Align revenue-by-state with the same payment-date population as the revenue trend. Revenue summary distinguishes closing-date generated/outstanding fees from payment-date received revenue.
- Correct legacy seller deals without an explicit deal-side field being labeled as buyers.
- Apply the same section definitions and explanations to preview, email, CSV, and scheduled reports.

## Validation

133 focused report, dashboard, API, UI, and calculation tests passed. TypeScript and the optimized production build passed. The build used a local placeholder database setting and fetched the existing Google Fonts. Changes are local and have not been deployed.
