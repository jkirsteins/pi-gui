---
id: TASK-85
title: Never let a task lead go idle silently in an active stage
status: To Do
assignee: []
created_date: '2026-12-06T14:31:20Z'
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
Why this exists: the lifecycle must never stop without someone knowing. TASK-22 closes the main hole (a worker finishes without telling its lead). This task is the backstop for every other way a lead can end up idle with nothing in flight: it misreads a report, ends its turn without starting the next worker, a worker thread is deleted, a notice fails to deliver, or a provider error ends the lead's run.

Context: see the 2026-12-06 incident in TASK-22. The lead sat idle for about 2 hours in stage build with no running child and no open question; nothing in the app noticed. Only the user's "we done?" restarted it.

Definition of stalled: a lead thread (lifecycle role lead) whose stage is build, pr or review, whose run has ended, with no direct child running or queued, no question card or dialog open in the lead thread, and no undelivered child notice from TASK-22. Discuss and design wait on the user by design; monitor waits on the babysitter's scheduled task; done is finished.

Open questions:
- Where it lives: the lifecycle plugin (agent_end hook, knows role and stage) or the app's orchestration layer (knows children and question cards). Probably needs both pieces of data.
- A lead that ends its turn with a plain-text open question to the user is not stalled. The nudge text should tell the lead to use ask_user when it is waiting on the user, so the next end of turn is recognised.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a lead run ends and the lead is stalled as defined in the description, within 60 seconds the lead receives one message saying the stage, that no worker is running and no question is open, and that it must take the next lifecycle step or ask the user with ask_user
- [ ] #2 No such message is sent when a direct child is running or queued, when a question card or dialog is open in the lead thread, or when the stage is discuss, design, monitor or done
- [ ] #3 An idle lead starts a run on that message with no user input, and the message leaves a draft in the lead's composer unchanged
- [ ] #4 After 2 consecutive nudges with no progress (no worker started, no stage change, no question card opened), no more nudges are sent, a Task stalled desktop notification is shown, and the lead's sidebar row shows a stalled mark
- [ ] #5 A user message in the lead thread resets the nudge count and clears the stalled mark
- [ ] #6 A lead whose run ended with a provider error is treated as stalled the same way
- [ ] #7 After an app restart a lead that was already stalled is detected and handled the same way
- [ ] #8 Each criterion has a named test, and pnpm check exits 0
<!-- AC:END -->
