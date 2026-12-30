---
id: TASK-85
title: >-
  Never let a task stall silently: detect stalled leads and workers, tell the
  lead, then the workflow thread
status: To Do
assignee: []
created_date: '2026-12-06T14:31:20Z'
updated_date: '2026-12-30T06:34:32Z'
labels:
  - lifecycle
  - orchestration
milestone: m-1
dependencies:
  - TASK-22
priority: high
type: feature
ordinal: 84000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the lifecycle must never stop without someone knowing. TASK-22 closes the main hole (a worker finishes without telling its lead). This task is the backstop for every other way a task stops making progress with nobody told: a worker's run dies partway through a step, a lead's tool call never returns, a provider error ends the lead's run, the lead misreads a report or ends its turn without starting the next worker, a worker thread is deleted, or a notice fails to deliver.

The user's words (2026-12-30): "I've had an issue where a workflow lead doesn't know that a subtask worker (not lead) is not working and thus the entire task is stalling." Also: "i want to keep visual noise to a minimum, but i also want the lead to notice if the child task is doing something it shouldn't be doing."

Context: the 2026-12-06 incident in TASK-22 (lead idle about 2 hours in build, only the user's "we done?" restarted it), and the five workflow incidents from 2026-12-21 to 2026-12-29 in the notes. In all of them the user had to ask "stuck?" to find out. The workflow lead learns about a subtask only when it merges or fails, so it trusts a "running" label it cannot check.

Scope widened on 2026-12-30 (user agreed): the original task covered only an idle task lead. It now also covers workers that look running but make no progress, runs that ended in the middle of a tool call with no result, and escalation to the workflow thread when the subtask lead does not recover.

Definitions:
- Stalled lead: a task lead whose stage is build, pr, review or monitor (or discuss/design while not waiting on the user), whose run has ended or whose open tool call has had no result for a set time, with no direct child running or queued, no question card or dialog open in the lead thread, and no undelivered child notice.
- Stalled worker: a worker of a task (designer, implementer, reviewer, PR babysitter) that shows as running but has made no progress for a set time: no new transcript entry, and either no open tool call or one open far longer than a set limit.

Constraint from the user: keep visual noise to a minimum. Nothing is posted in any thread while work is progressing. Messages appear only when something is stalled.

Open questions:
- Where it lives: the app's orchestration layer knows children, run state, last activity and question cards; the lifecycle plugin knows role and stage. Probably needs both.
- The time limits (how long without progress counts as stalled, and the limit for one open tool call, given long e2e runs).
- A lead that ends its turn with a plain-text open question to the user is not stalled. The nudge text should tell the lead to use ask_user when it is waiting on the user.

Related tasks: TASK-22 (child completion notice, Done), TASK-228.2 (refuse user messages to read-only threads), TASK-345 (stuck "Working..." label, Done).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a lead is stalled as defined in the description, within 60 seconds it receives one message saying the stage, that no worker is running and no question is open, and that it must take the next lifecycle step or ask the user with ask_user
- [ ] #2 When a worker is stalled as defined in the description, its lead receives one message naming the worker, its last activity time and what it was doing
- [ ] #3 A run that ended in the middle of a tool call with no result counts as ended: a worker's lead gets a notice for it, and a lead whose own tool call never returned is treated as stalled
- [ ] #4 When the task runs in an epic workflow and its lead makes no progress within a set time after a nudge, the workflow thread receives one message naming the subtask, the stalled thread and its last activity time
- [ ] #5 No message is sent while work progresses, while a question card or dialog is open, or while a lead waits on the user
- [ ] #6 An idle lead or workflow thread starts a run on that message with no user input, and the message leaves a draft in its composer unchanged
- [ ] #7 After 2 consecutive nudges with no progress (no worker started, no stage change, no question card opened), no more nudges are sent, a Task stalled desktop notification is shown, and the lead's sidebar row shows a stalled mark
- [ ] #8 A user message in the lead thread resets the nudge count and clears the stalled mark
- [ ] #9 A lead whose run ended with a provider error is treated as stalled the same way
- [ ] #10 After an app restart a lead or worker that was already stalled is detected and handled the same way
- [ ] #11 Each criterion has a named test, and pnpm check exits 0
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30: Workflow incidents found by searching the user's "stuck?" messages (thread "Lead not woken after worker retry"):
1. TASK-360.13 (epic TASK-360), 2026-12-22 22:06: the implementer's run died in the middle of a bash call (disk full). Its lead got no message for 9 hours; the workflow lead trusted the running label and told the user "not stuck". Later every message to the implementer failed with "Session boundary ... is absent from the transcript".
2. TASK-473.8 (epic TASK-473), 2026-12-27 12:09: the lead's set_stage call (scenario checks) never returned a result or error; the lead sat idle about 8 hours until the workflow lead's status check.
3. TASK-473.26, 2026-12-29 10:03: same as 2, idle about 2.5 hours.
4. TASK-473.12, 2026-12-27 19:41: the implementer failed on a network error and the notice reached the lead, but the lead's own run then failed 4 times on the same outage (getaddrinfo ENOTFOUND api.anthropic.com) and nothing woke it.
5. TASK-473.18, 2026-12-27: the designer started on a model the Claude bridge did not know, got no role and refused to work; pi-gui blocked a second designer until the user archived it.
All five were found only because the user asked.
<!-- SECTION:NOTES:END -->
