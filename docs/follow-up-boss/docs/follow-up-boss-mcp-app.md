Source: https://docs.followupboss.com/docs/follow-up-boss-mcp-app

---
updatedAt: 2026-11-23T22:54:46.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Follow Up Boss MCP App

Work your Follow Up Boss CRM from Claude or ChatGPT, with every change shown to you for review first.

The Follow Up Boss MCP App connects your Follow Up Boss account to AI assistants such as Claude and ChatGPT. Ask questions in plain language, like "Who should I follow up with today?" or "Move Jackson to Hot Lead and remind me to call Friday." The assistant answers from your Follow Up Boss data and shows the results as cards right in the chat.

The app signs in as you, so it sees the same contacts, deals and reports you can see in Follow Up Boss, and nothing more.

> 📘 You stay in control
>
> * **Every change is reviewed first.** Before anything is saved, the assistant shows a card with exactly what will change. Nothing is written until you press the confirm button.
> * **One record at a time, unless you ask for a bulk update.** Each confirmation changes one contact, task, deal or note. A [bulk contact update](#bulk-contact-updates) can change up to 100 contacts in one confirmation, after you review each one.
> * **Nothing is dialed, and nothing is sent unless an administrator turns sending on.** The assistant drafts texts and emails and looks up phone numbers. You place calls from Follow Up Boss yourself. If an administrator has turned on sending for your account, you can send a reviewed text or email from the chat by pressing Send. Otherwise you send it from Follow Up Boss.

This page covers the workflows and tools you can use today.

Workflows are grouped by what you're trying to do. Each one lists example requests and the tools it uses.

## Find and understand contacts

### Look up people

Search your contacts by name, tag, stage, source, custom field or activity date, or read everything on one contact's profile: all phone numbers and emails, relationships, assigned agents and custom fields.

> 👍 Try asking
>
> * "Who am I signed in as?"
> * "What are this contact's alternate phone numbers?"
> * "Show leads tagged pre-approved with no activity since August 1."
> * "Find people named Avery and let me pick the right one."

> 📘 Good to know
>
> * Results come back up to 25 at a time. Ask for more to see the next page.
> * If a field is empty or the assistant can't see it, it says so instead of guessing.

**Tools:** `get-current-user`, `query_people`, `render_people`

### Find the right contact

Find a contact by name, email or phone, or work out which contacts a call recording, transcript or note is about.

> 👍 Try asking
>
> * "Find Michael Jackson in Follow Up Boss."
> * "Which Sarah is the pre-approved buyer?"
> * "Who are the contacts mentioned in these meeting notes?"

> 📘 Good to know
>
> * When more than one contact matches, the assistant asks you to choose. It never picks one for you.
> * Looking up a contact never changes it.

**Tools:** `find_contact`, `identify_contact`

### Contact notes

Read a contact's recent notes, or draft a meeting note to add to their timeline.

> 👍 Try asking
>
> * "Show me Beth Buyer's five latest notes."
> * "Draft a meeting note for Beth about today's showing."

> 📘 Good to know
>
> * The assistant shows up to 10 recent notes at a time.
> * A drafted note is only added after you review it and confirm.

**Tools:** `list_notes`, `draft_meeting_note`

### Smart Lists

See your Smart Lists, their counts and filters, and who is in each one.

> 👍 Try asking
>
> * "Show my Smart Lists and their filters."
> * "Who is in my Past Clients Smart List?"

> 📘 Good to know
>
> * You can name a Smart List or describe it. The assistant finds the closest match.
> * People come back up to 25 at a time.

**Tools:** `query_smart_lists`, `get_smart_list_people`, `render_smart_list_people`

### Workspace

Open the Follow Up Boss workspace beside the chat to work through one Smart List, or point it at one contact.

> 👍 Try asking
>
> * "Open my workspace."
> * "Open my New Leads list in the workspace."

> 📘 Good to know
>
> * Without a list, the workspace shows your Smart Lists to choose from.
> * Where your assistant supports a side panel, the workspace stays open beside the chat. Otherwise it opens in the chat.
> * Opening the workspace changes nothing. An email you prepare there is saved to the contact in Follow Up Boss as an unsent draft only when you press Save to Follow Up Boss.

**Tools:** `open_workspace`

### Account data

Read the rest of your Follow Up Boss data: tasks, appointments, deals, calls, texts, emails, events, users, teams, ponds, automations, action plans, custom fields, templates, relationships and stages.

> 👍 Try asking
>
> * "Show my overdue tasks and the rest of this week."
> * "What's on my calendar tomorrow?"
> * "Show active deals in my Buyers pipeline."
> * "What was my last email with Dana about?"
> * "What stages and timeframes does our account use?"

> 📘 Good to know
>
> * These tools only read data. They never change anything.
> * Appointments come from Follow Up Boss only. Events in a synced Google or Outlook calendar aren't included, so a gap in your schedule doesn't guarantee you're free.
> * For emails, the assistant sees who the email was with, when it was sent and the subject line, but not the message itself. Open the contact in Follow Up Boss to read it.
> * If you don't have permission to see something in Follow Up Boss, the assistant tells you instead of showing an empty result.

**Tools:** `get_tasks`, `get_appointments`, `render_appointment_calendar`, `get_deals`, `get_pipelines`, `get_calls`, `get_text_messages`, `get_emails`, `get_events`, `get_users`, `get_teams`, `get_automations`, `get_action_plans`, `get_custom_fields`, `get_templates`, `get_relationships`, `get_stage_definitions`, `get_account_schema`

### Multi-step lookups

Answer questions that span several Follow Up Boss records in one step, such as the calls and texts for the people on a deal.

> 👍 Try asking
>
> * "Show the calls and texts for the first person on deal 12."
> * "List my overdue tasks and the appointments for the same people."

> 📘 Good to know
>
> * The assistant can run up to 25 lookups together, using a result from one in the next.
> * These lookups only read data. They never change anything or send messages.
> * Results include only approved fields, and leave out call transcripts, call summaries and template text.

**Tools:** `fub_reference`, `fub_execute`

## Know who to work next

### My daily brief

Get your day in one answer: today's appointments, tasks due today and overdue, leads with unanswered texts or emails from the last 14 days, and your top leads to follow up.

> 👍 Try asking
>
> * "What does my day look like?"
> * "Give me my morning brief."
> * "What's left for today?"

> 📘 Good to know
>
> * The brief covers only you. Managers can use the [Team daily brief](#team-daily-brief) for their team.
> * Calendar events synced from Google or Outlook aren't included, and calls don't count as unanswered messages.
> * If one section is slow or can't load, the rest of the brief still comes back and that section is marked unavailable.

**Tools:** `get_my_daily_brief`

### Needs follow-up

See which leads are due for follow-up today, overdue or coming up, or how many each agent has.

> 👍 Try asking
>
> * "Who should I follow up with today?"
> * "Show only overdue follow-ups."
> * "How many leads need follow-up for each agent?"

> 📘 Good to know
>
> * Follow-up timing depends on each lead's stage and age, your recent calls, texts and emails, open tasks and action plans.
> * Leads who reached out to you and haven't heard back come first.
> * A lead texting or emailing you doesn't count as follow-up from you.

**Tools:** `get_leads_needing_followup`, `get_needs_follow_up_counts`

### Unworked new leads

See new leads that no agent has called, texted or emailed yet.

> 👍 Try asking
>
> * "Which new leads haven't been contacted?"
> * "Show unworked leads from the last seven days."

> 📘 Good to know
>
> * You can look back from 1 to 30 days.
> * A lead visiting your site or messaging you doesn't count as being worked.

**Tools:** `get_unworked_new_leads`

### At-risk Zillow leads

See Zillow Preferred, Zillow Flex and Zillow inquiry leads from the last 90 days that haven't had a two-way conversation in 15 days, most urgent first.

> 👍 Try asking
>
> * "Which of my Zillow leads are at risk?"
> * "Any Preferred leads I haven't talked to in two weeks?"
> * "Show at-risk Zillow leads for Jamie."

> 📘 Good to know
>
> * A two-way conversation is a call of 2 minutes or more, or a message from both you and the lead, by call, text, email, Zillow message or inbox message.
> * Automated messages from Follow Up Boss don't count.
> * Texts sent from a personal phone aren't recorded in Follow Up Boss, so a lead you texted that way can still show as at risk.
> * Team leads see their agents' leads.

**Tools:** `get_at_risk_zillow_leads`

### Leads I can claim

See the First to Claim offers made to you and the leads in your ponds, with each lead's source, date, and price and area when shown.

> 👍 Try asking
>
> * "What leads can I claim?"
> * "What's in the Nurture pond?"

> 📘 Good to know
>
> * You claim leads in Follow Up Boss. The assistant never claims, assigns or moves a lead.
> * First to Claim offers expire after about 15 minutes, so often there are none open.

**Tools:** `get_claimable_leads`

### Declining engagement

Find leads whose activity has dropped off, with the dates and reasons behind each one.

> 👍 Try asking
>
> * "Which Showing Homes leads have gone quiet?"
> * "Find declining engagement for leads assigned to Jordan."

> 📘 Good to know
>
> * You can narrow results by stage, source, agent or number of quiet days.

**Tools:** `get_declining_engagement_leads`

### Re-engagement

Search your notes, or find contacts who have gone quiet along with their recent notes and signs they may be ready again, such as a pre-approval, a lease ending or a plan to wait.

> 👍 Try asking
>
> * "Search notes for price reduction."
> * "Find ten Nurture leads inactive for 90 days."
> * "Show stale leads whose notes mention pre-approval."

> 📘 Good to know
>
> * The signs come from what's recorded in your notes. They aren't predictions.

**Tools:** `search_notes`, `get_reengagement_candidates`

### Outreach opportunities and drafts

Find contacts across your database who are ready for outreach, then draft personal texts or emails for up to five of them, based on their recent texts and notes.

> 👍 Try asking
>
> * "Who in my database is ready for outreach?"
> * "Which past clients should I reach out to this week?"
> * "Draft texts to these five leads about their home search."
> * "Write a reengagement email for Dana and Marcus."

> 📘 Good to know
>
> * Each opportunity comes with the reason it was picked and a suggested next touch.
> * You can edit and copy each draft. The assistant never sends them.

**Tools:** `get_outreach_opportunities`, `draft_outreach_messages`

### Messages waiting on a reply

See calls, texts and emails from leads, and whether anyone has replied.

> 👍 Try asking
>
> * "Who messaged me and hasn't heard back?"
> * "Show missed calls and messages and whether we replied."

> 📘 Good to know
>
> * The default is the last 14 days.
> * If the assistant can't tell whether a reply was sent, it says so instead of assuming there wasn't one.

**Tools:** `get_messages_by_response_status`

## Lead a team

### Team daily brief

Give a manager a daily view of each agent's active leads, yesterday's conversations and follow-ups due. Open any agent's follow-up list, then draft a note on one of their leads.

> 👍 Try asking
>
> * "Give me today's team brief."
> * "Show Jordan's follow-up list."
> * "Draft a coaching note on this lead."

> 📘 Good to know
>
> * You see the agents you can see in Follow Up Boss.
> * A drafted note is only added after you review it and confirm.

**Tools:** `get_team_daily_brief`, `render_team_daily_brief`, `get_agent_follow_up_leads`, `render_agent_follow_up_leads`, `draft_manager_follow_up_note`

### Team performance

See each agent's leads, speed to action and leads not acted on, compared with the previous period, plus a weekly trend and where leads are sitting by stage.

> 👍 Try asking
>
> * "How is my team doing this month?"
> * "Who is slowest to respond to new leads?"
> * "Where are my leads getting stuck?"

> 📘 Good to know
>
> * The numbers match the Follow Up Boss Agent Activity report.
> * Admins see every agent, team leads see their team, and agents see only themselves.
> * Speed to action applies only to leads created automatically, such as leads from a lead source.

**Tools:** `get_team_performance`

### Activity reporting

Count calls and appointments for each agent, or compare conversations across your team.

> 👍 Try asking
>
> * "Show agent activity for the last seven days."
> * "How many conversations did Jordan have this month?"
> * "Compare conversation counts for my team."

> 📘 Good to know
>
> * A conversation is a call of 2 minutes or more.
> * Team comparisons include agents with no conversations.

**Tools:** `get_agent_activity_counts`, `get_agent_conversation_count`, `get_team_conversation_counts`

### Source performance

Compare your lead sources by how many people came in, how many were contacted, and the deals and closed deals they produced.

> 👍 Try asking
>
> * "Compare lead-source performance for the last 90 days."
> * "Which sources produce the most deals?"

> 📘 Good to know
>
> * Results are sorted by deals per person scanned. That isn't a conversion rate, and it can be higher than 1 because deals and people are counted over different windows.
> * You can narrow the report to specific sources or one agent.
> * If the scan couldn't cover everything, the numbers are marked as minimums.

**Tools:** `get_source_performance`

### Stage consistency

Find leads whose stage, timeframe, recent activity or notes don't line up.

> 👍 Try asking
>
> * "Find leads whose stage looks out of date."
> * "Which open leads have notes saying they closed?"

> 📘 Good to know
>
> * The assistant flags possible mismatches. It doesn't change any stages.

**Tools:** `get_stage_consistency_review`

## Update Follow Up Boss

Every tool in this group works the same way. The assistant prepares the change and shows it on a review card, and nothing is saved until you press the confirm button. Each confirmation changes one record, except a bulk contact update, which can change up to 100 contacts.

### Notes, stages, tasks and appointments

Add a note, change a stage, update contact details, add a relationship, create a task, book or change an appointment, or log a call you already had.

> 👍 Try asking
>
> * "Move Jackson to Hot Lead, add a pre-approval note, and remind me to call Friday."
> * "Book Beth for Friday at 2."
> * "Cancel my 3pm appointment with John."
> * "Log my 5-minute call with Dana: interested, wants a showing Saturday."

> 📘 Good to know
>
> * You can edit the proposed change on the card before confirming.
> * If the contact changes in Follow Up Boss before you confirm, the assistant asks you to review it again.
> * Logging a call records it on the contact. It doesn't place a call.
> * Appointment invitations aren't sent. The confirmation links to Follow Up Boss so you can send them there.

**Tools:** `interaction_update`, `appointment_update`, `log_call`

### Add a contact

Add a new contact, such as someone from an open house sign-in sheet.

> 👍 Try asking
>
> * "Add Jane Thomson as a new buyer lead from the open house."
> * "Add the next person on this sign-in sheet."
> * "Add Marcus Webb and assign him to Priya."

> 📘 Good to know
>
> * The assistant checks for an existing contact with the same email, phone or name first. If it finds one, you choose to use it or create a new contact.
> * Adding a contact doesn't send a message or start an action plan.

**Tools:** `create_contact`

### Deals

Create a deal, or change a deal's stage, value or projected close date.

> 👍 Try asking
>
> * "Create a deal for Beth in the Buyers pipeline."
> * "Move this deal to Under Contract."
> * "Change this deal's value to $625,000 and close date to December 15."

> 📘 Good to know
>
> * The review shows the pipeline, contacts, agents and before and after values.
> * Changing a deal never sends messages or reschedules tasks or appointments. The review tells you if an automation might run.

**Tools:** `render_deal_review`

### Assign a contact

Change a contact's assigned agent, co-agent, lender or pond.

> 👍 Try asking
>
> * "Assign Beth to Priya."
> * "Add Jordan as a co-agent for Marcus."
> * "Move Dana to the New Leads pond."

> 📘 Good to know
>
> * The review shows current and new assignments side by side.
> * Existing tasks keep their current assignees.
> * Follow Up Boss may send its usual assignment notifications.

**Tools:** `render_assignment_review`

### Bulk contact updates

Make one change to up to 100 contacts at once: add or remove tags, change their stage, reassign them to an agent, or move them to a pond.

> 👍 Try asking
>
> * "Tag these 12 open house leads with Spring 2026."
> * "Remove the Cold tag from everyone on this list."
> * "Move these contacts to the Nurture stage."
> * "Reassign these 30 leads to Priya and show me the change first."

> 📘 Good to know
>
> * The review lists each contact with its current and new value. You can untick contacts before you confirm. For 25 or more contacts, you also tick a box to confirm.
> * Contacts you can't see, contacts in Trash and contacts that already have the change are left out and counted.
> * The update doesn't start automations or action plans, or send messages to your contacts. Reassigning emails the new agent, and moving contacts to a pond notifies the pond's members.
> * Once the update finishes, you can undo a stage change, reassign or pond move from the card. Contacts that changed since are left as they are. Tag changes can't be undone, so ask for the opposite tag change instead.
> * Deleting, merging, exporting and moving contacts to Trash aren't available.

**Tools:** `bulk_update_people`

### Complete or reschedule a task

Complete, reopen or reschedule a task, or clear all of your overdue tasks in Follow Up Boss.

> 👍 Try asking
>
> * "Mark my call with Ava complete."
> * "Move my call-back task to Thursday at 9am."
> * "Reopen the task I completed by mistake."
> * "Clear all my overdue tasks."

> 📘 Good to know
>
> * To create a new task, ask for it directly or see [Notes, stages, tasks and appointments](#notes-stages-tasks-and-appointments).
> * To clear overdue tasks, the assistant counts yours and gives you a link that opens Follow Up Boss with the Clear Overdue Tasks confirmation ready. You confirm there. The assistant never changes several tasks at once.
> * Clearing overdue tasks in Follow Up Boss deletes them rather than marking them complete, and can't be undone.

**Tools:** `render_task_review`, `get_clear_overdue_tasks_link`

### Pause an action plan

Stop a contact's action plan when they ask you to hold off, or get a link to start one.

> 👍 Try asking
>
> * "Stop the drip on Dana. She asked us to hold off."
> * "Which action plans are running on this contact?"
> * "Start the buyer plan for Marcus."

> 📘 Good to know
>
> * The review lists each plan the contact is on, with its current step, so you can pick the one to pause.
> * Steps that already went out can't be recalled.
> * You can add a note about why you paused.
> * The assistant can't start action plans. It shows the plan and links you to the contact so you can start it in Follow Up Boss.

**Tools:** `pause_action_plan`, `render_action_plan_start`

### Pause your leads

See whether you're receiving leads or your leads are paused, and for how long. Pause your leads, change how long a pause lasts, or resume them.

> 👍 Try asking
>
> * "Am I receiving leads right now?"
> * "Did my team lead pause me?"
> * "Pause my leads for 2 hours."
> * "Resume my leads."

> 📘 Good to know
>
> * A pause covers both Follow Up Boss and Zillow leads and lasts up to 48 hours. A new pause replaces the current one.
> * Nothing changes until you confirm on the card.
> * You can change only your own pause. A team lead's pause can't be lifted here.
> * In voice mode, or anywhere a card can't be shown, the assistant can pause or resume your leads directly when you ask it to.

**Tools:** `render_lead_pause`, `set_lead_pause`

### Delete a note, task or deal

Delete a note, task or deal.

> 👍 Try asking
>
> * "Delete the note I just added on Dana."
> * "Delete my call-back task for Ava."
> * "Delete the 12 Oak St deal."

> 📘 Good to know
>
> * Deleted notes and tasks can't be recovered. A deleted deal no longer shows in your deals list, but Follow Up Boss keeps the record.
> * To delete or merge a contact, the assistant opens the contact in Follow Up Boss for you to do it there.
> * Agents can delete only deals assigned to them.

**Tools:** `review_delete_record`

## Reach out

### Messages and calls

Draft a text or email to a contact and send it once you've reviewed it, or get the number to call them.

> 👍 Try asking
>
> * "Draft a text to Beth saying I'll call this afternoon."
> * "Email Jackson a follow-up about yesterday's showing."
> * "What number do I call for Michael Jackson?"

> 📘 Good to know
>
> * Sending texts and emails from the chat is off until an administrator turns it on for your account. Texts and emails are turned on separately.
> * When sending is on, nothing goes out until you review the draft and press Send. Each message is sent once, to the contact on the card.
> * When sending is off, you send messages from Follow Up Boss. An email draft can be saved to the contact in Follow Up Boss as an unsent draft, and a text draft can be copied, with a link to open the contact in Follow Up Boss.
> * No call is placed. You call from Follow Up Boss or your device.

**Tools:** `draft_message`, `get_contact_phone`

## Help and feedback

### Account diagnostics

Find out why a lead is in a Smart List, which automations or action plans apply to a contact, or why the assistant can't see something.

> 👍 Try asking
>
> * "Why is this lead in my Hot Leads Smart List?"
> * "Which automations are running on Dana?"

> 📘 Good to know
>
> * Diagnostics only read data. They never change your account settings.

**Tools:** `inspect_fub_diagnostics`

### Report a problem

When the assistant can't complete your request, it can tell Follow Up Boss so the team can improve it.

> 📘 Good to know
>
> * Reports include only which tools were involved and what went wrong. They never include your conversation or contact details.

**Tools:** `report_fub_task_issue`

### Share feedback

Tell the Follow Up Boss team what you think, in your own words, without leaving the chat.

> 👍 Try asking
>
> * "I want to leave feedback about the follow-up list."
> * "Report a problem: the deal card showed the wrong owner."
> * "Suggest an improvement: let me snooze a lead for a week."

> 📘 Good to know
>
> * The assistant opens a form only when you ask. Nothing is sent until you press Submit.

**Tools:** `submit_fub_feedback`

### Request team access

If your account owner has turned off AI access for your team, the assistant tells you who the owner is and can ask them to turn it on.

> 👍 Try asking
>
> * "Why can't you see my leads?"
> * "Ask my account owner to turn AI access on."

> 📘 Good to know
>
> * The request goes out only after you say yes, and it notifies your account owner and admins.
> * Follow Up Boss sends at most one request per person every 7 days.
> * Once access is on, start a new chat to see all the tools.

**Tools:** `request_team_access`

## Tool reference

Your assistant uses these tools to answer your requests. Tools marked **Shows a card** display results in the chat. Tools marked **Prepares a change** show a review card, and nothing is saved until you confirm.

| Tool                              | What it does                                                                                                                             | Shows a card | Prepares a change | Workflow                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | :----------: | :---------------: | ----------------------------------------------------------------------------- |
| `get-current-user`                | Shows which Follow Up Boss user you're signed in as.                                                                                     |              |                   | [Look up people](#look-up-people)                                             |
| `query_people`                    | Searches your contacts by name, tags, fields, stage, source or activity dates, or reads one contact's full profile.                      |              |                   | [Look up people](#look-up-people)                                             |
| `render_people`                   | Shows a list of contacts as a card, or a picker when you need to choose one.                                                             |       ✅      |                   | [Look up people](#look-up-people)                                             |
| `find_contact`                    | Finds a contact by name, email or phone and asks you to choose when more than one matches.                                               |       ✅      |                   | [Find the right contact](#find-the-right-contact)                             |
| `identify_contact`                | Works out which contacts a call recording, transcript or note is about, and lets you confirm the match.                                  |       ✅      |                   | [Find the right contact](#find-the-right-contact)                             |
| `list_notes`                      | Shows a contact's most recent notes.                                                                                                     |       ✅      |                   | [Contact notes](#contact-notes)                                               |
| `draft_meeting_note`              | Drafts a meeting note for one contact for you to edit and review before it's added.                                                      |       ✅      |                   | [Contact notes](#contact-notes)                                               |
| `query_smart_lists`               | Lists your Smart Lists with their counts and the filters Follow Up Boss shares.                                                          |       ✅      |                   | [Smart Lists](#smart-lists)                                                   |
| `get_smart_list_people`           | Reads the people in one Smart List, a page at a time.                                                                                    |       ✅      |                   | [Smart Lists](#smart-lists)                                                   |
| `render_smart_list_people`        | Shows selected Smart List contacts as a card.                                                                                            |       ✅      |                   | [Smart Lists](#smart-lists)                                                   |
| `open_workspace`                  | Opens the Follow Up Boss workspace beside the chat on one Smart List, optionally pointed at one contact.                                 |       ✅      |                   | [Workspace](#workspace)                                                       |
| `get_tasks`                       | Reads tasks: today, overdue, completed, the rest of the week, or a date range.                                                           |              |                   | [Account data](#account-data)                                                 |
| `get_appointments`                | Reads appointments for today, tomorrow, the weekend or a date range, in your time zone.                                                  |              |                   | [Account data](#account-data)                                                 |
| `render_appointment_calendar`     | Shows your appointments as a calendar card.                                                                                              |       ✅      |                   | [Account data](#account-data)                                                 |
| `get_deals`                       | Reads deals by pipeline, stage, agent, contact, status or close date.                                                                    |              |                   | [Account data](#account-data)                                                 |
| `get_pipelines`                   | Reads your deal pipelines and their stages.                                                                                              |              |                   | [Account data](#account-data)                                                 |
| `get_calls`                       | Reads call records for a contact or phone number.                                                                                        |              |                   | [Account data](#account-data)                                                 |
| `get_text_messages`               | Reads text messages for a contact, thread or phone number.                                                                               |              |                   | [Account data](#account-data)                                                 |
| `get_emails`                      | Reads emails for a contact or thread: who each one was with, when it was sent and its subject line, but not the message itself.          |              |                   | [Account data](#account-data)                                                 |
| `get_events`                      | Reads lead events, such as inquiries and property views.                                                                                 |              |                   | [Account data](#account-data)                                                 |
| `get_users`                       | Reads the users on your account.                                                                                                         |              |                   | [Account data](#account-data)                                                 |
| `get_teams`                       | Reads your teams, groups and ponds.                                                                                                      |              |                   | [Account data](#account-data)                                                 |
| `get_automations`                 | Reads your automations and which contacts are enrolled in them.                                                                          |              |                   | [Account data](#account-data)                                                 |
| `get_action_plans`                | Reads your action plans and which contacts are enrolled in them.                                                                         |              |                   | [Account data](#account-data)                                                 |
| `get_custom_fields`               | Reads your contact and deal custom fields.                                                                                               |              |                   | [Account data](#account-data)                                                 |
| `get_templates`                   | Reads your email and text message templates.                                                                                             |              |                   | [Account data](#account-data)                                                 |
| `get_relationships`               | Reads a contact's relationships, such as a spouse or co-buyer.                                                                           |              |                   | [Account data](#account-data)                                                 |
| `get_stage_definitions`           | Reads your account's contact stages, deal stages and timeframes.                                                                         |              |                   | [Account data](#account-data)                                                 |
| `get_account_schema`              | Reads your account's setup in one step: stages, timeframes, users, custom fields, pipelines and templates.                               |              |                   | [Account data](#account-data)                                                 |
| `fub_reference`                   | Looks up the read-only Follow Up Boss lookups the assistant can combine in one step.                                                     |              |                   | [Multi-step lookups](#multi-step-lookups)                                     |
| `fub_execute`                     | Runs up to 25 read-only lookups together, using a result from one in the next. It never changes anything.                                |              |                   | [Multi-step lookups](#multi-step-lookups)                                     |
| `get_my_daily_brief`              | Gives you your day in one answer: appointments, tasks, unanswered messages and top follow-ups.                                           |              |                   | [My daily brief](#my-daily-brief)                                             |
| `get_leads_needing_followup`      | Lists the leads due for follow-up today, overdue or coming up, with the reason for each.                                                 |       ✅      |                   | [Needs follow-up](#needs-follow-up)                                           |
| `get_needs_follow_up_counts`      | Counts leads needing follow-up for each agent.                                                                                           |       ✅      |                   | [Needs follow-up](#needs-follow-up)                                           |
| `get_unworked_new_leads`          | Lists new leads that no agent has called, texted or emailed yet.                                                                         |       ✅      |                   | [Unworked new leads](#unworked-new-leads)                                     |
| `get_at_risk_zillow_leads`        | Lists Zillow leads with no two-way conversation in the last 15 days, most urgent first.                                                  |              |                   | [At-risk Zillow leads](#at-risk-zillow-leads)                                 |
| `get_claimable_leads`             | Lists the First to Claim offers and pond leads you can claim.                                                                            |              |                   | [Leads I can claim](#leads-i-can-claim)                                       |
| `get_declining_engagement_leads`  | Lists leads whose activity has dropped off, with the dates and reasons.                                                                  |       ✅      |                   | [Declining engagement](#declining-engagement)                                 |
| `search_notes`                    | Searches note text for words or phrases, such as "pre-approved" or "price reduction".                                                    |              |                   | [Re-engagement](#re-engagement)                                               |
| `get_reengagement_candidates`     | Finds contacts who have gone quiet and shows their recent notes and signs they may be ready again.                                       |              |                   | [Re-engagement](#re-engagement)                                               |
| `get_outreach_opportunities`      | Finds contacts across your database who are ready for outreach, with the reason and a suggested next touch for each.                     |       ✅      |                   | [Outreach opportunities and drafts](#outreach-opportunities-and-drafts)       |
| `draft_outreach_messages`         | Drafts personal texts or emails for up to five contacts, based on their recent texts and notes.                                          |       ✅      |                   | [Outreach opportunities and drafts](#outreach-opportunities-and-drafts)       |
| `get_messages_by_response_status` | Lists calls, texts and emails from leads and whether anyone has replied.                                                                 |       ✅      |                   | [Messages waiting on a reply](#messages-waiting-on-a-reply)                   |
| `get_team_daily_brief`            | Gives a manager a daily summary for each agent: active leads, yesterday's conversations and follow-ups due.                              |              |                   | [Team daily brief](#team-daily-brief)                                         |
| `render_team_daily_brief`         | Shows the team daily brief as a card.                                                                                                    |       ✅      |                   | [Team daily brief](#team-daily-brief)                                         |
| `get_agent_follow_up_leads`       | Lists one agent's leads to follow up with today, most urgent first.                                                                      |              |                   | [Team daily brief](#team-daily-brief)                                         |
| `render_agent_follow_up_leads`    | Shows one agent's follow-up list as a card.                                                                                              |       ✅      |                   | [Team daily brief](#team-daily-brief)                                         |
| `draft_manager_follow_up_note`    | Drafts a manager's note on one lead for you to edit and review before it's added.                                                        |       ✅      |                   | [Team daily brief](#team-daily-brief)                                         |
| `get_team_performance`            | Shows each agent's leads, speed to action and weekly trend, matching the Agent Activity report.                                          |              |                   | [Team performance](#team-performance)                                         |
| `get_agent_activity_counts`       | Counts calls and appointments for each agent over a date range.                                                                          |       ✅      |                   | [Activity reporting](#activity-reporting)                                     |
| `get_agent_conversation_count`    | Counts one agent's conversations (calls of 2 minutes or more) over a date range.                                                         |       ✅      |                   | [Activity reporting](#activity-reporting)                                     |
| `get_team_conversation_counts`    | Compares conversation counts across your team, including agents with none.                                                               |       ✅      |                   | [Activity reporting](#activity-reporting)                                     |
| `get_source_performance`          | Compares your lead sources by people, contact rate, deals and closed deals over a recent window.                                         |              |                   | [Source performance](#source-performance)                                     |
| `get_stage_consistency_review`    | Finds leads whose stage, timeframe or notes don't line up, such as a closed deal still in an active stage.                               |              |                   | [Stage consistency](#stage-consistency)                                       |
| `interaction_update`              | Prepares a note, stage change, contact detail update, relationship or new task for you to review.                                        |       ✅      |         ✅         | [Notes, stages, tasks and appointments](#notes-stages-tasks-and-appointments) |
| `appointment_update`              | Prepares a new, changed or cancelled appointment, or an appointment outcome, for you to review.                                          |       ✅      |         ✅         | [Notes, stages, tasks and appointments](#notes-stages-tasks-and-appointments) |
| `log_call`                        | Prepares a record of a call you already had, for you to review before it's logged.                                                       |       ✅      |         ✅         | [Notes, stages, tasks and appointments](#notes-stages-tasks-and-appointments) |
| `create_contact`                  | Prepares one new contact for you to review, and checks for possible duplicates first.                                                    |       ✅      |         ✅         | [Add a contact](#add-a-contact)                                               |
| `render_deal_review`              | Prepares a new deal, or a change to a deal's stage, value or close date, for you to review.                                              |       ✅      |         ✅         | [Deals](#deals)                                                               |
| `render_assignment_review`        | Prepares a change to a contact's agent, co-agent, lender or pond for you to review.                                                      |       ✅      |         ✅         | [Assign a contact](#assign-a-contact)                                         |
| `bulk_update_people`              | Prepares one bulk change to up to 100 contacts: add or remove tags, change the stage, reassign, or assign a pond, for you to review.     |       ✅      |         ✅         | [Bulk contact updates](#bulk-contact-updates)                                 |
| `render_task_review`              | Prepares completing, reopening or rescheduling one task for you to review.                                                               |       ✅      |         ✅         | [Complete or reschedule a task](#complete-or-reschedule-a-task)               |
| `get_clear_overdue_tasks_link`    | Counts your overdue tasks and links you to Follow Up Boss with the Clear Overdue Tasks confirmation ready, for you to confirm there.     |              |                   | [Complete or reschedule a task](#complete-or-reschedule-a-task)               |
| `pause_action_plan`               | Shows a contact's action plans so you can pick one to pause.                                                                             |       ✅      |         ✅         | [Pause an action plan](#pause-an-action-plan)                                 |
| `render_action_plan_start`        | Shows the action plan you want to start, with a link to start it in Follow Up Boss.                                                      |       ✅      |                   | [Pause an action plan](#pause-an-action-plan)                                 |
| `render_lead_pause`               | Shows whether you're receiving leads or paused, and prepares pausing, changing or resuming your own pause for you to confirm.            |       ✅      |         ✅         | [Pause your leads](#pause-your-leads)                                         |
| `set_lead_pause`                  | Pauses or resumes your own leads directly when you ask and no card can be shown, such as in voice mode.                                  |              |                   | [Pause your leads](#pause-your-leads)                                         |
| `review_delete_record`            | Shows one note, task or deal and what deleting it will do, before you confirm. For a contact, it links to the contact in Follow Up Boss. |       ✅      |         ✅         | [Delete a note, task or deal](#delete-a-note-task-or-deal)                    |
| `draft_message`                   | Drafts a text or email to one contact for you to edit and send from Follow Up Boss.                                                      |       ✅      |                   | [Messages and calls](#messages-and-calls)                                     |
| `get_contact_phone`               | Gets the phone number to call a contact, with a link to call from your device.                                                           |              |                   | [Messages and calls](#messages-and-calls)                                     |
| `inspect_fub_diagnostics`         | Explains why a lead is in a Smart List, which automations or action plans apply to a contact, and what your account can access.          |       ✅      |                   | [Account diagnostics](#account-diagnostics)                                   |
| `report_fub_task_issue`           | Lets the assistant tell Follow Up Boss when it couldn't complete your request. It includes no conversation or contact details.           |              |                   | [Report a problem](#report-a-problem)                                         |
| `submit_fub_feedback`             | Opens a form where you can share feedback with the Follow Up Boss team.                                                                  |       ✅      |                   | [Share feedback](#share-feedback)                                             |
| `request_team_access`             | When AI access is turned off for your team, asks your account owner to turn it on, but only after you say yes.                           |              |                   | [Request team access](#request-team-access)                                   |

### Card actions

These tools run only when you press a button on a card. Your assistant can't use them on its own.

| Tool                       | What it does                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `apply_interaction_update` | Saves a reviewed note, stage change, contact update, relationship or task.         |
| `apply_appointment_update` | Saves a reviewed appointment change. It doesn't send invitations.                  |
| `apply_log_call`           | Logs a reviewed call.                                                              |
| `apply_create_contact`     | Creates the reviewed contact.                                                      |
| `apply_pause_action_plan`  | Pauses the action plan you picked.                                                 |
| `apply_deal_update`        | Saves the reviewed deal.                                                           |
| `apply_contact_assignment` | Saves the reviewed assignment change.                                              |
| `apply_task_update`        | Saves the reviewed task change.                                                    |
| `apply_delete_record`      | Deletes the reviewed note or task, or marks the reviewed deal as deleted.          |
| `apply_save_email_draft`   | Saves the reviewed email to the contact in Follow Up Boss as an unsent draft.      |
| `send_sms`                 | Sends the reviewed text. Only available when an administrator turns on sending.    |
| `send_email`               | Sends the reviewed email. Only available when an administrator turns on sending.   |
| `apply_bulk_people_update` | Saves the reviewed bulk update for the contacts you left ticked.                   |
| `get_bulk_people_job`      | Checks the progress of a bulk update you confirmed.                                |
| `apply_bulk_people_undo`   | Undoes a finished bulk stage change, reassign or pond move after you confirm.      |
| `apply_lead_pause`         | Pauses, changes or resumes your leads after you confirm on the card.               |
| `record_fub_feedback`      | Sends the feedback you wrote when you press Submit.                                |
| `record_review_event`      | Records which button you pressed on a review card. It includes no contact details. |
