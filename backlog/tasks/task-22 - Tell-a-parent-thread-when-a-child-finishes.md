---
id: TASK-22
title: Tell a parent thread when a child finishes
status: Done
assignee: []
created_date: '2026-12-05T18:03:53Z'
updated_date: '2026-12-06T19:36:28Z'
labels:
  - fork
  - plugin
  - lifecycle
  - orchestration
milestone: m-1
dependencies:
  - TASK-11
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
priority: high
type: feature
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: a lead starts workers and must learn when each one finishes. Today the parent is told only if the worker remembers to call send_message_to_thread. When it forgets, the task stops silently until the user nudges the lead. The lifecycle must never stop on its own; this is the main hole.

Incident 2026-12-06 (task "Parent activity rollup", PR #11): implementer thread 01a24b4f-6080-7308-bbd1-de0d0d5ea442 (claude-sonnet-5-5) finished at 12:29:40 with a plain final reply and no send_message_to_thread call, although prompts/implementer.md was in force (its lifecycle message lists it). The lead 01a24b49-14a0-7308-bbd1-de0607321df2 got nothing and sat idle from 12:23:47 until the user asked "we done?" at 14:27. About 2 hours lost.

Investigation findings:
- The only child -> parent path is the worker calling send_message_to_thread, as asked by prompts/implementer.md, verifier.md, reviewer.md and babysitter.md. Nothing in code enforces it.
- When a report is sent, waking works: lead 01a24ac0-1286-7308-bbd1-dda024c06b89 got a report at 10:52:43 and acted at 10:52:49.
- The app already detects completion: projectSupervisionLoop in apps/desktop/electron/orchestration/app-store-orchestration.ts sets gate "wake" with reason "Child completed; parent review is ready." Nothing consumes the "wake" gate. It only appears as a label in list_threads output; runOrchestrationSupervisionTick in apps/desktop/electron/application/app-store.ts only persists and emits state.
- Survey of all 31 worker threads on 2026-12-06: verifier, reviewer and babysitter (claude-opus-5-5) reported at the end of every run. The implementer (claude-sonnet-5-5) skipped the report in 6 of 24 runs, and 4 of 9 implementer threads ended on an unreported run. Skips cluster on follow-up runs (fix rounds, babysitter requests) and on lead briefs that end with "Report back: ...", which the model reads as "answer in your own thread".
- Conclusion: instruction-only reporting is not reliable. The app must deliver the notice.

Suggested direction (not binding): act on the existing "wake" transition and deliver a notice to the parent with deliverBackgroundInstruction, which leaves the parent's composer draft alone, starts a run when the parent is idle and queues when it is busy. Put the child's final reply in the notice so the lead can act without read_thread. This is pi-gui app code, not a pi runtime patch.

Open questions:
- Keep or drop the reporting instruction in the role prompts once this lands. AC #8 makes both coexist without a double report.
- Whether lead briefs should stop saying "Report back" in the meantime.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a child's run ends with a completed reply and the child sent no message to its parent during that run, the parent receives exactly one message that names the child (title and thread id), its status completed, and the text of the child's final reply
- [ ] #2 An idle parent starts a run on that message with no user input
- [ ] #3 A parent that is running when the child finishes gets the message after its current turn as a queued follow-up, and the message is not lost
- [ ] #4 Delivering the message leaves the text and attachments of a draft in the parent's composer unchanged
- [ ] #5 A child run that fails, is stopped by the user, or ends without a reply produces the message with status failed, stopped or incomplete respectively
- [ ] #6 A child that stops with a question or dialog open for the user produces the message with status waiting for input
- [ ] #7 Every finished run produces its own notice, including follow-up runs started by send_message_to_thread, not only the child's first run
- [ ] #8 If the child called send_message_to_thread to its parent during that run, no automatic notice is added for that run
- [ ] #9 One finished run never produces more than one notice, including when the app restarts after the run ended
- [ ] #10 A child run cut off because the app quit produces a notice with status stopped after the app starts again
- [ ] #11 No notice is delivered to an archived parent
- [ ] #12 Each criterion above has a named test in apps/desktop/tests/core/child-completion-notice.spec.ts or a unit spec, and pnpm check exits 0
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Second incident 2026-12-06 (task "Archived thread on startup", PR #16, worktree i-have-this-bug-i-0d48af). Lead 01a24c4e-1355-7427-8226-5a40e7b0c250 sent review fix round 1 to implementer 01a24c53-fcdf-7427-8226-5a4d9683fa7e (claude-sonnet-5-5) at 17:25:50. The implementer's first run did report (send_message_to_thread at 17:20:14), but its fix-round run ended at 17:33:04 with a plain final reply and no send_message_to_thread. The lead's own turn ended at 17:33:23, so the child finished while the lead was still running. The lead sat idle with no spinner anywhere until the user asked "are you stuck?" at 17:42:21. About 9 minutes lost. This matches the follow-up-run pattern (AC #7) and the busy-parent case (AC #3). TASK-85 (stalled mark, Task stalled notification) is the backstop that would have made the idle state visible.

Decision 2026-12-06 (user): an automatic notice is sent only for child runs the parent started, meaning the run from create_child_thread's brief and every run started by the parent's send_message_to_thread. Scheduled-task runs (PR Babysitter wake-ups) and runs started by the user typing in the child thread produce no notice. Reason: babysitter wake-ups every 10 minutes would otherwise start a lead run each time, mostly to read "nothing changed". The worker reporting instructions in the role prompts stay, because the babysitter's scheduled runs still rely on them; AC #8 prevents a double report. OpenSpec change: child-completion-notice.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #21 (merge commit fac28e6a) as OpenSpec change child-completion-notice, now openspec/specs/child-completion-notice/spec.md. When a child run that its parent started (create_child_thread brief or the parent's send_message_to_thread) ends and the child did not message its parent, the app delivers one notice to the parent with title, child thread id, status (completed, failed, stopped, incomplete, interrupted) and the final reply cut at 4000 characters. Scheduled runs and user-typed runs send no notice. A persisted noticeDue marker keeps it at most once per request across restarts. AC #6 (waiting-for-input notice) was dropped by design. Follow-ups from review: TASK-137, TASK-138, TASK-139.
<!-- SECTION:FINAL_SUMMARY:END -->
