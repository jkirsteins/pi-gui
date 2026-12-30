---
id: TASK-85
title: >-
  Never let a task stall silently: tell the workflow thread, or the lead outside
  a workflow, when a task goes quiet
status: To Do
assignee: []
created_date: '2026-12-06T14:31:20Z'
updated_date: '2026-12-30T06:50:27Z'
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
Why this exists: the lifecycle must never stop without someone knowing. TASK-22 tells a lead when a worker run it started ends. This task is the backstop for every other way a task stops making progress with nobody told: a worker's run dies partway through a step, a lead's tool call never returns, a provider error ends the lead's run, a worker cannot run at all, or the lead ends its turn without starting the next step.

The user's words (2026-12-30): "I've had an issue where a workflow lead doesn't know that a subtask worker (not lead) is not working and thus the entire task is stalling." And: "i want to keep visual noise to a minimum". On false alarms: "False alarms are no big deal. At worst they should cause the lead to investigate and do nothing. Confirm that the lead doesn't take it at face value, and applies its own judgement." On escalation: "Send to lead. Lead can escalate if needed. Or conversely tell the workflow lead directly."

Context: the 2026-12-06 incident in TASK-22 and five workflow incidents from 2026-12-21 to 2026-12-29 (see notes). In all of them the user had to ask "stuck?" to find out. The workflow lead learns about a subtask only when it merges or fails.

The rule (decided 2026-12-30): one quiet-task check at the task level, with one recipient.
- A task is quiet when it is not done, no thread of the task (lead or any worker) has written a new transcript entry for a set time, no question card is open in any of its threads, and it is not waiting in the merge queue.
- Recipient: the workflow thread when the task runs in an epic workflow, otherwise the task's lead. There is no second level of escalation.
- Why the workflow thread and not the subtask lead: in 3 of the 5 incidents the subtask lead was itself the stuck part (its run died on a provider outage, or its set_stage call never returned), so it could not have escalated. In every incident the workflow lead's status check is what got the task moving.
- A reply to a quiet-task message does not count as new activity.
- The set time is generous (for example 30 to 45 minutes). False alarms are acceptable: the recipient checks and does nothing. A command that looks open does not count as activity, because in TASK-360.13 a dead command looked open for 9 hours.

The message is a hint, not a fact. The recipient checks the threads' latest activity and the result of the lead's last step itself, and does nothing when the work is moving.

Covered elsewhere, not by this task:
- Threads that keep messaging each other without progress: visible to the user as colour-coded boxes in the transcript (TASK-530, Done).
- A task waiting on a card: visible as an open "Waiting for your answer" question in the transcript (TASK-530, Done). A card that never reaches the user is a separate bug in how cards are passed up.

Related tasks: TASK-22 (Done), TASK-530 (Done), TASK-228.2, TASK-345 (Done).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a task is quiet as defined in the description, one message goes to the workflow thread if the task runs in an epic workflow, otherwise to the task's lead; it names how long the task has been quiet and the last activity time of each of the task's threads
- [ ] #2 The message says it may be a false alarm and tells the recipient to check the threads and the lead's last step itself, and to do nothing when the work is moving
- [ ] #3 The instructions of the lead and the workflow lead say a quiet-task message is a hint to investigate, not a fact to act on
- [ ] #4 Nothing is sent while any thread of the task writes new entries, while a question card is open in any of its threads, or while the task waits in the merge queue
- [ ] #5 A quiet-task message to an idle recipient starts a run with no user input and leaves its composer draft unchanged
- [ ] #6 After 2 quiet-task messages for the same task with no new activity, no more are sent, a Task stalled desktop notification is shown, and the lead's sidebar row shows a stalled mark
- [ ] #7 A user message in the recipient's thread resets the count and clears the stalled mark
- [ ] #8 A task that was already quiet before an app restart is detected after the restart
- [ ] #9 Each criterion has a named test, and pnpm check exits 0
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

2026-12-30: Simplified with the user to a single quiet-task check (no new transcript entry in any thread of the task for a set time). The earlier stalled-lead and stalled-worker definitions are dropped. False alarms are accepted, provided the lead investigates before acting. Thread-to-thread loops and open cards are left to the transcript boxes from TASK-530.

2026-12-30: One level only. The quiet-task message goes to the workflow thread when the task runs in a workflow, otherwise to the task's lead. The earlier lead-then-workflow escalation is dropped.
<!-- SECTION:NOTES:END -->
