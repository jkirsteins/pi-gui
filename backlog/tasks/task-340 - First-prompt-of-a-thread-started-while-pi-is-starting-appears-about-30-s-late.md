---
id: TASK-340
title: First prompt of a thread started while pi is starting appears about 30 s late
status: Done
assignee: []
created_date: '2026-12-11T20:49:05Z'
updated_date: '2026-12-13T23:08:47Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/85
  - apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx
parent_task_id: TASK-281
priority: medium
type: bug
ordinal: 372000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the TASK-62 designer (change quit-promptly-with-open-connections, PR #85) with a deterministic spike. Every runtime was held with `PI_APP_TEST_RUNTIME_START_GATE`, then a thread was started from the New thread surface and the gate was released. The thread opened at about +5.9 s, but its first prompt appeared in the transcript only at about +35.9 s, and the reply came right after. This happened in 4 of 4 runs. It looks like a 30 s timeout when the first message is sent before pi is ready. A user who starts a thread right after launch may wait about 30 s for anything to happen.

Repro: core e2e, runtimes held at `PI_APP_TEST_RUNTIME_START_GATE`. Type a prompt, click Start thread, then release the gate. Measure the time from the thread opening until the prompt appears in the `transcript`. Related: epic TASK-281 (responsiveness).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A thread started while pi is still starting shows its first prompt in the transcript within 2 s of pi becoming ready
- [ ] #2 A core test with the runtime start gate held proves it and fails on the old code
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: first-prompt-while-pi-starts
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: Not a bug in pi-gui. The 30 s delay came from the TASK-62 spike's test code: after the thread opened, it called inputValue() on the New thread prompt field, which no longer existed, so Playwright waited for its 30 s default action timeout before the transcript check ran. With pi held at the start gate, the first prompt appears 0.4 to 0.9 s after pi is ready on current jk and on the old code (the commit the spike ran on and the one TASK-340 was filed against). The existing runtime-process.spec.ts test ("new thread shows Starting pi and starts the thread once pi is ready") already guards against a large delay.
<!-- SECTION:FINAL_SUMMARY:END -->
