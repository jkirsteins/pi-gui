---
id: TASK-250
title: >-
  Managed background processes: a tool to start long-running processes, with a
  UI to see and stop them
status: To Do
assignee: []
created_date: '2026-12-08T17:29:43Z'
updated_date: '2026-12-12T12:37:28Z'
labels:
  - desktop
  - runtime
  - ux
  - tools
dependencies:
  - TASK-283
references:
  - https://github.com/jkirsteins/pi-gui/pull/49
  - apps/desktop/electron/runtime/runtime-families.ts
  - apps/desktop/electron/runtime/child-tracking.ts
  - >-
    backlog/tasks/task-305.14 -
    Confirmation-cards-show-evidence-a-screenshot-carousel-by-default-plus-a-live-preview-link-when-one-runs.md
priority: high
type: feature
ordinal: 259000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: decided by the user on 2026-12-08 during review of TASK-147 (PR #49). TASK-147 runs pi in one process per thread family, and every process that a family's commands started (shell commands and anything they left in the background, for example `npm run dev &`, `ssh -fN -L ...`, `sleep 300 &`) is killed whenever that family's process stops: a clean idle stop (60 s with no thread of the family in use), a crash, or Restart pi. Nothing a task started outlives it silently.

Some processes must outlive a turn on purpose: a dev server the user tests in a browser, a tunnel, a long build or data job a scheduled task checks on later. They need an explicit way to start them, so their lifetime is managed and visible instead of depending on hidden events such as which thread is on screen.

Direction from the user: expose it as a tool (for example a pi tool from a pi-gui built-in extension, or an MCP tool) that the agent calls to start a process, plus a UI that shows what is running and lets the user stop it. pi-gui runs these processes outside any family's pi process (like the MCP hub from TASK-214), so idle stops and crashes do not end them. Their lifetime ends when the user stops them, or when their thread or task is archived or reaches done.

Until this lands, a background process started with `&` dies about 60 s after its task goes idle. The tool's description must tell agents that plain background commands do not survive and that this tool is the way to keep something running. The lifecycle plugin must not depend on this tool (it stays generic; plain pi has no such tool).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An agent can start a named long-running process with a command and working folder through a tool, and can list, read the recent output of, and stop the processes it started
- [ ] #2 A process started through the tool keeps running when its thread family's pi process stops idle, crashes or is restarted
- [ ] #3 The UI shows each running managed process with its thread, command and state, and the user can stop it from there
- [ ] #4 Managed processes of a thread or task end when that thread or task is archived or a lifecycle task reaches done
- [ ] #5 Background processes started without the tool still end when their family's pi process stops, and the tool's description tells agents so
- [ ] #6 Quitting pi-gui ends every managed process, or asks first if any is running
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-08: TASK-147 dropped the 60 s idle stop. A family's pi process now lives until its task is archived or done, or the app quits, so background processes started with `&` survive while their task is open. This task is still useful for visibility and explicit stop, but no longer urgent for dev servers.

2026-12-09: TASK-283 (project actions, user-run scripts) builds the run owner, run records, sidebar run rows nested under the project, and the main-area run view, all outside the pi runtime processes. This task should reuse them: an agent-started process is the same run object with "started by <thread>" in its header, so this task mainly adds the agent tool. Consider TASK-283 a prerequisite.

2026-12-12: TASK-305.14 (High) lets a merge card carry a live preview link, for example to a dev server. A managed background process from this task is the natural way to keep that preview running while the card waits.
<!-- SECTION:NOTES:END -->
