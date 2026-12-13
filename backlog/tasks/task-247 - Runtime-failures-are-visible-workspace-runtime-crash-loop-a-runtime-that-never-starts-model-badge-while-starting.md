---
id: TASK-247
title: >-
  Runtime failures are visible: workspace runtime crash loop, a runtime that
  never starts, model badge while starting
status: To Do
assignee: []
created_date: '2026-12-08T15:37:27Z'
updated_date: '2026-12-13T17:45:11Z'
labels:
  - desktop
  - runtime
  - ux
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/49
  - openspec/changes/pi-runtime-process/specs/runtime-recovery/spec.md
priority: medium
type: bug
ordinal: 256000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-147 (PR #49) runs Settings work (model lists, MCP status, skills, extension lists) in a shared "workspace runtime" process. Like thread families, it has a crash-loop guard: after 3 crashes in a row it is not restarted. Thread families then show "The pi runtime keeps crashing" with a Restart button, but the workspace runtime has no such status or button. Once its guard trips, Settings stays broken with no explanation until the user quits and reopens the app. Found in review fix round 1 of PR #49 (finding 6).

This goes against the user's rule for responsiveness: a wait or failure is acceptable only when the UI says so; it must never look silently broken.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the workspace runtime's crash-loop guard trips, the places that depend on it (Settings model, MCP, skill and extension lists) show that the pi runtime keeps crashing, instead of empty or stale content
- [ ] #2 A Restart action starts the workspace runtime again and resets its crash count, without restarting the app
- [ ] #3 A test that crashes the workspace runtime repeatedly checks the visible state and that Restart recovers Settings
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-256: Report a pi runtime that never finishes starting, with a Retry
Why: after TASK-147, the pi-gui window opens at once and shows "Starting pi..." wherever a pi runtime process is not ready, and quit always works. But if a runtime process never finishes starting (never created, or never answers its first message), "Starting pi..." shows until the user quits, with no explanation and no way to try again. Left out of TASK-147 by the user's choice on 2026-12-08 to keep that change small; this was TASK-254's second criterion. Rare: in the hangs seen, the utility process was never created.

Acceptance criteria of TASK-256:
- [ ] #1 A runtime process (a thread family's or the workspace runtime) that does not become ready within a bounded time is shown as failed to start, instead of Starting pi... forever
- [ ] #2 The failed state offers Retry, which starts the runtime again and shows Starting pi... while it starts
- [ ] #3 A test that holds the runtime from starting checks the failed state with an injected clock and that Retry recovers it

### TASK-258: New thread's model badge says "No models available" while pi starts
Why: review note on TASK-147 (PR #49, round-3 confirmation). While the pi runtime starts, the New thread screen shows "Starting pi..." but its model badge still reads "No models available" (`model-onboarding.ts` around lines 33-41), which is wrong and contradicts the status line. The models are simply not known yet.

Acceptance criteria of TASK-258:
- [ ] #1 While pi starts, New thread's model badge does not say No models available, and shows that pi is starting instead
- [ ] #2 Once pi is ready, the badge shows the models as before
- [ ] #3 A test with the runtime start gate held checks the badge text during startup and after release
<!-- SECTION:NOTES:END -->
