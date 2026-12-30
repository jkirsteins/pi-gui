---
id: TASK-399
title: 'macOS: no process pi-gui starts outlives pi-gui (quit, crash or force-quit)'
status: Done
assignee: []
created_date: '2026-12-15T17:37:23Z'
updated_date: '2026-12-30T02:40:27Z'
labels:
  - desktop
  - runtime
  - macos
dependencies: []
priority: high
type: bug
ordinal: 484000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: on 2026-12-15 macOS showed "pi-gui was closed. Allow this app to run in the background in the future?". The macOS log showed the chain: an agent's e2e test run started an Electron test app (via Playwright, which puts it in its own process group). pi-gui quit at 18:22:31 and its own process exited, but the test app kept running. pi-gui only ends the process groups its runtime spawned detached (child-tracking.ts), so anything that moved to a new group or session escaped. macOS still counted pi-gui as running because the test app was in pi-gui's coalition. A Dock force-quit at 18:29:07 ended it and triggered the prompt. Three node test processes had also been orphaned for 5 days in a dead app's coalition.

The user wants leaks eliminated, not reduced: hygiene, and no reason for macOS to ever show this prompt.

Findings verified in a spike (C, proc_pidinfo with PROC_PIDCOALITIONINFO = 20, no special rights): every process pi-gui starts lands in pi-gui's resource coalition, and a fully daemonized process (setsid + double fork, reparented to launchd) stays in it. Only processes launched through launchd/LaunchServices (open -a, launchctl, XPC) leave it. macOS has no public "kill my coalition when the leader dies" switch, so pi-gui must do the killing: on quit, by a watchdog when pi-gui dies, and by a sweep on next launch.

Decisions: macOS only in this task (Windows and Linux are follow-up tasks). Intentional hand-offs such as "Open in editor" must survive quit. When pi-gui does not own its coalition (started from a terminal, dev mode, tests), it must never kill the terminal or the test runner.

Related tasks: TASK-285 (orphaned script runs after a hard kill; its first point is covered on macOS by this task), TASK-250 (managed background processes that should outlive a turn on purpose).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a normal quit, no process started by pi-gui, directly or through agents, is still running, including ones in their own process group or session
- [ ] #2 After pi-gui crashes or is force-quit, its leftover processes are ended without user action
- [ ] #3 Apps pi-gui hands off on purpose, such as Open in editor, keep running after quit
- [ ] #4 pi-gui started from a terminal never kills the terminal or processes it did not start
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: contain-child-processes
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #313: https://github.com/jkirsteins/pi-gui/pull/313
<!-- SECTION:FINAL_SUMMARY:END -->
