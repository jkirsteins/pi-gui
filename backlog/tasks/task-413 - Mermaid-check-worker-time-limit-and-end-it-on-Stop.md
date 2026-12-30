---
id: TASK-413
title: 'Mermaid check worker: time limit and end it on Stop'
status: To Do
assignee: []
created_date: '2026-12-16T09:41:41Z'
labels:
  - desktop
  - runtime
dependencies: []
priority: medium
type: bug
ordinal: 504000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found as a review NOTE on PR #161 (OpenSpec change validate-mermaid-diagrams, branch pi/bug-with-mermaid-r-d59dbc, head 87f196c6), which adds a Mermaid parse check for card tools and a validate_mermaid tool. Not fixed there because it is not blocking.

apps/desktop/electron/runtime/mermaid-check.ts (about lines 43-60) starts a worker_thread for each check with no time limit, and the tool's abort signal is never passed in. With a worker forced to stall (/tmp/pi-gui-pr161-worker-check.cjs), validate_mermaid stayed pending 250 ms after the signal was aborted; only worker.terminate() settled it. pi's session.abort() awaits waitForIdle(), so a parse that hangs would hang Stop and keep the worker (about 80 MB) alive. No real Mermaid input that hangs the parser was found.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Aborting a tool call that runs the Mermaid check terminates its worker and settles the call
- [ ] #2 A check that runs past a time limit is terminated and the card tool call fails with a clear error, never shows the card unchecked
<!-- AC:END -->
