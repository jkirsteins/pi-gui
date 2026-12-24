---
id: TASK-345
title: >-
  Thread keeps showing "Working..." after the model's final reply, although the
  turn is over
status: In Progress
assignee: []
created_date: '2026-12-12T11:22:58Z'
updated_date: '2026-12-24T14:21:05Z'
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
- [ ] #1 The step that kept the thread in Working after its final reply is identified and recorded in this task, with evidence
- [ ] #2 After the model's final reply, the header, transcript, composer and sidebar row leave the Working state within 2 seconds unless the model or a tool is still running
- [ ] #3 A message sent right after the final reply starts a new turn at once, and is not held behind hidden end-of-run work
- [ ] #4 A regression test reproduces the stuck Working state (for example with a slow end-of-run step or a delayed state push) and fails without the fix
- [ ] #5 When an end-of-run step is slow, pi-gui logs which step it was and how long it took, so the next occurrence can be diagnosed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-stuck-working-after-final-reply
<!-- SECTION:NOTES:END -->
