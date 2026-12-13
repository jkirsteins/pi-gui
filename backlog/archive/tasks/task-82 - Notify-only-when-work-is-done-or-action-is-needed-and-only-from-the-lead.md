---
id: TASK-82
title: Notify only when work is done or action is needed, and only from the lead
status: Done
assignee: []
created_date: '2026-12-06T13:04:36Z'
updated_date: '2026-12-07T08:50:14Z'
labels:
  - notifications
  - lifecycle
dependencies: []
references:
  - apps/desktop/electron/platform/notification-manager.ts
  - apps/desktop/tests/core/notifications.spec.ts
priority: medium
type: bug
ordinal: 81000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: desktop notifications fire at useless moments. Every finished run in any thread posts "Agent finished responding", including worker threads (implementer, verifier, reviewer, babysitter) whose turn ending means nothing to the user. The notifications that matter get lost in the noise.

Goal: notify only at points where (a) a piece of work is actually done, or (b) the user is expected to act. These should come from the lead thread only, since the lead is the one talking to the user; worker threads report to the lead, not to the user.

Where it happens today:
- apps/desktop/electron/platform/notification-manager.ts handleEvent(): runCompleted -> "Agent finished responding" (any thread, any role); runFailed -> error message; hostUiRequest that requiresAttention -> dialog/notice body.
- Covered by apps/desktop/tests/core/notifications.spec.ts.

Candidate moments worth a notification (to confirm in discuss):
- Lead asks the user something (ask_user card, set_stage approval card).
- Lead reaches a stage that waits on the user (design approval, PR ready, review blocked after 2 fix rounds, monitor waiting for merge, done).
- Lead turn ends and the lead is now idle waiting for the user (as opposed to waiting for a worker).
- A failure the user must handle.

Open questions:
- Plain threads with no lifecycle role: keep today's behaviour, or also quiet down?
- Should a worker's failure or a worker's blocking question ever notify the user directly, or always go through the lead?
- Does the lead's "waiting for a worker" turn-end count as idle? Probably not, but it needs a signal to tell the two apart (e.g. a lifecycle-set flag or the stage).
- Is this policy owned by the lifecycle plugin (preferred: plugins first, no policy in the fork) with the notification manager just honouring a per-session "suppress" or "notify with this text" signal?

Related: TASK-22 (parent told when a child finishes) - once the lead is woken by worker reports, worker turn-end notifications are pure noise.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A worker thread (implementer, verifier, reviewer, babysitter) finishing a run produces no desktop notification
- [ ] #2 The lead asking the user a question (ask_user or a stage approval card) produces one desktop notification
- [ ] #3 The lead reaching a stage that waits on the user produces one notification naming the task and what is expected
- [ ] #4 A lead turn that ends while waiting for a worker produces no notification
- [ ] #5 Notification policy lives outside the fork's notification manager, which only applies a per-session signal
- [ ] #6 apps/desktop/tests/core/notifications.spec.ts covers the worker-silent and lead-notifies cases and pnpm check exits 0
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: quiet-notifications. Decided in discuss: workers notify for nothing (dialogs included); the lead notifies only for its cards, its failures, reaching monitor (once) and done (through the archive offer card), never on a turn end; threads without a role keep failures and dialogs but lose finished-run notifications; the Background completion setting is removed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #38 (merge commit f8d59e46), OpenSpec change quiet-notifications (archived as 2026-12-07-quiet-notifications, main spec openspec/specs/desktop-notifications/spec.md). No thread notifies on a finished run; workers never notify (lifecycle plugin mutes them via pi-gui:notifications-muted); the lead notifies only for its dialogs (including the merge and archive offer cards), warning/error notices and failures; the Background completion setting is removed. Follow-ups: TASK-191, TASK-192, TASK-193, TASK-199.
<!-- SECTION:FINAL_SUMMARY:END -->
