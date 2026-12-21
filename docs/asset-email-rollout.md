# Asset email delivery

Production delivery supports all eligible accounts. Pilot mode remains available as a restricted test switch.

## Rules

- Each maintenance occurrence can send one email per selected recipient at each stage. The first goes out at the configured reminder threshold, the second when due and the last seven days after the due date. Date schedules use South African calendar days. Usage schedules start the seven-day clock when the sender first observes a reading at or above the threshold. Skipped stages are never sent together. Completion and cancellation stop reminders. A recurring occurrence has its own delivery keys.
- Earlier pilot sends count toward their original stage. Older single-message deliveries suppress duplicate early reminders. An ambiguous prior delivery also suppresses the due email.
- The assigned dealer receives an owner's completion email only with current maintenance report access. When a dealer records the work, only the owner receives a completion email. Self-managed owner completions and unknown actors generate no completion email. A custom reminder address does not grant report access.
- Problem creation, resolution and maintenance completion use committed history transitions. The main owner mailbox receives problem reports and resolutions even when the owner recorded them. Other recipients need logged-problem permission and are excluded when they are the authenticated actor.
- Problem emails include the note, reporter/time, first attached photo when available, and a signed-in problem page. Current permissions are checked on opening. Completion links open the existing maintenance detail page.
- Maintenance and problem preferences are per recipient, per category, per asset or account. “All asset updates” for an asset blocks both categories. Existing maintenance opt-outs and tokens remain valid. GET does not change preferences; POST requires explicit same-origin confirmation. Opt-outs do not change saved work.
- Active asset, recipient identity, permissions, category preferences and current record status are checked again immediately before delivery.
- Atomic database claims deduplicate simultaneous polls. Persisted email payloads are reused for retries with the same provider key. Retry cooldown is 15 minutes, at most ten attempts, and retries stop after 23 hours to avoid provider key expiry duplicates. Unresolved attempts retain an error for operator review rather than silently resending later.

## Pilot and launch

The one-minute pilot uses MAINTENANCE_REMINDER_TEST_MODE=true and a valid MAINTENANCE_REMINDER_TEST_SINCE. All final recipient addresses must exactly match the pilot mailbox; other users' messages are never redirected there. The pilot keeps its pagination cursor between ticks.

Broad rollout requires MAINTENANCE_REMINDER_ENABLED=true, test mode off and an explicit MAINTENANCE_REMINDER_ROLLOUT_SINCE timestamp. Missing or invalid timestamps fail closed. MAINTENANCE_REMINDER_OWNER_IDS can restrict owner accounts. No broad rollout is enabled by this code.

Upcoming records must be newly created or updated since that cutoff. Activity events start no earlier than the persisted first initialization of activity-v1 and the configured cutoff; no historical backfill. Unattempted activity remains eligible after outages; events are checked in rotating batches of 200. Already-attempted deliveries keep the 23-hour retry safety limit. The production server runs the sender every minute without a logged-in user. Problem and completion events run all day; maintenance reminders run from 07:00 SAST. Owner pagination continues between ticks. No external cron is required on the always-running Railway service.

The main owner should receive a problem email when logging or resolving their own problem, including through an owner-linked app. To test the pilot notification, report a new problem on an asset owned by the pilot mailbox; confirm one email arrives and repeated polls do not resend it. Verify problem and completion links, opt-outs, revoked sharing, recurring occurrences and that each reminder stage sends only once before enabling other recipients.

Weekly summaries are intentionally deferred.


## Operations

The admin-only /admin/asset-emails page shows the current sending scope, worker heartbeat, provider-accepted totals, unfinished deliveries and event-processing errors. A heartbeat older than five minutes needs attention. Provider acceptance is not proof of inbox delivery. Exhausted attempts require checking the provider record before any manual resend; the page deliberately does not bypass duplicate protection.

Launch: deploy this revision first, then set MAINTENANCE_REMINDER_TEST_MODE=false, MAINTENANCE_REMINDER_ENABLED=true, MAINTENANCE_REMINDER_ROLLOUT_SINCE to the explicit launch timestamp, and MAINTENANCE_REMINDER_OWNER_IDS to empty. Verify Railway SUCCESS and check the worker logs for production mode with ownerRestricted false. Preserve the existing cutoff when expanding an active rollout. Roll back sending by setting both enabled and test mode false. Keep the cutoff unchanged across redeploys. Existing schedules predating the cutoff become eligible only after being updated; no blanket historical email backfill.

For an authorised delivery check, set MAINTENANCE_DELIVERY_PROBE to a unique 8–64 character lowercase alphanumeric or hyphenated run ID. The sender claims it once, sends only to the fixed pilot address, and checks Resend for up to two minutes. Clear the variable afterwards. Acceptance alone does not confirm delivery.
