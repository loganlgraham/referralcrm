# Try closing surveys locally

Use Node 24 in a checkout without Next.js environment files. Run `npm ci` once to install dependencies, then run `npm run survey:lab`. The first run may download a MongoDB binary. Open [the survey lab](http://127.0.0.1:4317/login?callbackUrl=/survey-lab) and sign in as `surveyadmin` with password `survey-demo`. The optional accounts `surveyagent` (AHA), `surveyoos` (out of state), and `surveymc` use the same password so you can check what each role sees.

The lab runs the CRM with fictional data and a temporary database. It captures emails locally. Restarting the command clears the inbox, resets the referrals and invalidates old survey links. Use only fictional details. Stop the server with Ctrl+C. If port 4317 is occupied, use `SURVEY_LAB_PORT=4318 npm run survey:lab` and follow the URL printed in the terminal.

## Walk through a closing

1. Open **Sam Davis** and choose **Closed**. Check the closing date and financing in the popup, then click **Confirm**. A new **Send surveys** task should appear. The test inbox should stay empty.
2. On this same referral, go to **Team → Outreach → Send surveys**. Select the agent, MC and client. Try deselecting one person for the client to rate. Open **Preview & edit email** for one recipient and change the subject and message. Add a courtesy copy with a fictional address.
3. Send the surveys and verify that the task clears. Return to **Survey lab** and refresh the test inbox. Each recipient should have one invitation. The client email has no logo. The courtesy copy should have no answer link.
4. Open **Answer survey** on each invitation. Try giving high scores while mentioning a process issue such as repeated paperwork. Reopen a completed invitation to check that it cannot be submitted twice.
5. Open [Feedback & insights](http://127.0.0.1:4317/feedback). Review the original comments, individual scores and agent–MC pairs. Under **Program**, choose **Draft action plan** and check the comments behind the recommendations. The lab uses keyword matching. Live AI calls and external email delivery are disabled.

## More examples

| Referral | What to check |
| --- | --- |
| Taylor Reed | Try a completed transaction with all three invitations available. |
| Robin Day | An agent introduction to AFC cannot receive surveys. |
| Kit Moore and Fran Allen | The client rates the person who helped with closing and can describe how they chose another agent or lender. |
| Riley Chen | The client can share what shaped both decisions without a numerical rating. |
| Pat Ellis | One survey per person covers the purchase and sale. Each agent rates the other and the MC. The MC rates both agents. The client can rate all three. |
| Drew Allen | The same agent handled both sides and receives one invitation. |
| Ari Blake and Carmen Miles | Compare the default wording for lost referrals and terminated contracts. Both are kept separate from closing NPS. |
| Alex Rivers | Try a second send with different recipient selections. |

When both deals have closed, sending or skipping a combined survey resolves both deals’ survey tasks. If you send a separate invitation before the other side closes, the original survey stays separate. Any respondent can skip an individual rating. Skipped ratings and comments about choosing another provider do not affect NPS.
