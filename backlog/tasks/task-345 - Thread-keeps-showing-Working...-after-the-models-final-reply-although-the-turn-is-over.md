---
id: TASK-345
title: >-
  Thread keeps showing "Working..." after the model's final reply, although the
  turn is over
status: Done
assignee: []
created_date: '2026-12-12T11:22:58Z'
updated_date: '2026-12-25T22:32:15Z'
labels:
  - desktop
  - bug
  - session
dependencies: []
references:
  - packages/pi-sdk-driver/src/session-supervisor.ts
  - packages/pi-sdk-driver/src/turn-capture.ts
  - plugins/lifecycle/extensions/lifecycle.ts
  - apps/desktop/electron/orchestration/orchestration-runtime.ts
  - >-
    backlog/tasks/task-120 -
    Do-not-block-lead-turn-settle-on-the-merge-ready-gh-check.md
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 387000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user sees a thread that has clearly finished (its last reply ends with "What's next?") still marked as running: "Working..." in the header and under the transcript, the Stop button in the composer, and a spinner on the sidebar row. They cannot tell whether the agent is still doing something or waiting for them, and a message sent then may look like it interrupts work.

Seen on 2026-12-12 in pi-gui thread 01a269ea-4ebd-77af-b8f9-af26fe654a5b (worktree i-d-like-to-file-a-dc88b4, lifecycle lead in stage discuss, model claude-bridge/claude-opus-5-5):
- The session file shows the final assistant message (stopReason "stop") at 11:19:27.076Z. Nothing else was written until the user's next message at 11:20:34Z. The thread showed "Working..." in between (screenshot shared in the thread that filed this, not stored).
- The turn-capture checkpoint for that run (~/Library/Application Support/pi/turn-checkpoints/checkpoints.json) closed at 11:19:27.078Z, and its "after" snapshot took 203 ms. The turn-capture agent_settled handler had therefore already run, so it is not the cause. The next run started at 11:20:33.796Z, when the user's message arrived.
- Only extension installed besides pi-gui's built-ins: npm:pi-claude-bridge@0.13.2, which registers no agent_end or agent_settled handlers.
- Known mechanism (from TASK-120): pi awaits extension agent_settled handlers before it publishes agent_settled, and pi-sdk-driver marks the session idle only on that event (packages/pi-sdk-driver/src/session-supervisor.ts). Other handlers on that path: plugins/lifecycle/extensions/lifecycle.ts (two agent_settled handlers, both expected to return early in discuss) and apps/desktop/electron/orchestration/orchestration-runtime.ts (agent_end -> pushPullRequests).
- Not ruled out: the run went idle in the runtime, but the state push to the renderer was late or lost. Many other threads were running at the time (see the TASK-281 responsiveness epic, for example TASK-281.4 on coalescing state pushes).
- pi-gui wrote no log file for this, so the slow step could not be named from the outside.

Related: TASK-120 (lead turn settle blocked on the merge-ready gh check; same mechanism, a different handler), TASK-281 (responsiveness epic), TASK-85 (never let a lead go idle silently).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The step that kept the thread in Working after its final reply is identified and recorded in this task, with evidence
- [x] #2 After the model's final reply, the header, transcript, composer and sidebar row leave the Working state within 2 seconds unless the model or a tool is still running
- [x] #3 A message sent right after the final reply starts a new turn at once, and is not held behind hidden end-of-run work
- [x] #4 A regression test reproduces the stuck Working state (for example with a slow end-of-run step or a delayed state push) and fails without the fix
- [x] #5 When an end-of-run step is slow, pi-gui logs which step it was and how long it took, so the next occurrence can be diagnosed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-stuck-working-after-final-reply

Root cause (AC #1), from the designer's investigation (full evidence in openspec/changes/fix-stuck-working-after-final-reply/design.md, section Root cause):
- 2026-12-12 case: a stale state refresh wrote "running" back over the idle status. Main awaits driver.sendUserMessage (which resolves only after the run settles), then calls refreshState(). The catalog still said running at that moment (spike: 2 of 2 runs; runCompleted arrived 47-599 ms later). The refresh is slow on the user's catalog (356 workspaces, 1352 threads), so it landed after main had applied idle and replaced the thread record with running. Screenshot evidence: "Used 6 tools" (only added by runCompleted) together with "Working..." with no duration (status running with runningSince undefined), which only a rebuild from stale data can produce.
- Ruled out for that case: a slow end-of-run handler (turn-capture finished 2 ms after the reply; claude-bridge and lifecycle in discuss do nothing).
- Second, systematic cause: turn-capture awaits the closing snapshot inside pi's agent_settled, holding idle and any next message. In the last 500 checkpoints: median 1.3 s, p90 2.2 s, 210 hit the time limit; at least 42% of 469 runs stayed Working more than 2 s after the final reply (max 14.9 s).
- Fix: main keeps each thread's live status from its own events for refresh and hydration; turn-capture no longer awaits the closing snapshot inside agent_settled; slow end-of-run handlers and late run-end pushes are logged to <userData>/logs/end-of-run.jsonl.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #251. A stale state refresh no longer writes "running" over the idle status: main applies each thread's live status at the state write and at hydration. Turn-capture no longer holds the end of the run or the next message on its closing snapshot. Slow end-of-run handlers (agent_end, agent_before_settle, agent_settled) and late run-end pushes are logged to <userData>/logs/end-of-run.jsonl. Covered by 6 scenarios in openspec/specs/run-end.
<!-- SECTION:FINAL_SUMMARY:END -->
