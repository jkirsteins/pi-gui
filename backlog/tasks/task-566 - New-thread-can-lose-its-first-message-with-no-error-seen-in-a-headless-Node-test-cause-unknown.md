---
id: TASK-566
title: >-
  New thread can lose its first message with no error (seen in a headless Node
  test, cause unknown)
status: To Do
assignee: []
created_date: '2026-12-31T12:16:37Z'
labels:
  - host
dependencies: []
references:
  - TASK-442.1
  - TASK-563.1
  - TASK-341
  - apps/desktop/electron/workspace/app-store-worktree.ts
priority: medium
type: bug
ordinal: 805000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found during the Rust feasibility study (TASK-442.1), at commit ac903c3f7. Not seen in the real app in that study.

## What happened
The real DesktopAppStore ran under plain Node 26.4.0 with no Electron, on macOS 27.0.1 (M1 Max, load average 30 to 600). startThreadFromPhone created the thread, but its first message never reached pi: no model request, nothing in the session file, no error, nothing queued.

| How the host was started | Result |
|---|---|
| From the Node script measure.mjs on macOS, no event tracing | 24 of 27 runs lost the message |
| Same script with event tracing on | passed |
| From a shell on macOS | more than 15 runs, all passed |
| Small Node scripts that spawn it the same way | 5 of 5 passed |
| Linux arm64 container | 12 of 12 passed |

Tracing hides it, which points to timing, but this is not proven.

## Where to look
startThreadFromPhone uses beginThreadStart in apps/desktop/electron/workspace/app-store-worktree.ts. The desktop New thread screen uses the same start code. The first message is sent in the background in afterPublish, through sendMessageToSession.

It can also come from the test setup: orchestration, scheduledTasks and workflows handlers were empty objects, views was a no-op proxy, and electron was a stub.

## How to repeat
1. Bundle a small host with esbuild, with electron aliased to a stub. Create DesktopAppStore with createMainHostHandlers and the stand-ins above.
2. Spawn out/main/runtime.js with child_process.fork, serialization "advanced", testMode true.
3. Use tests/helpers/scripted-openai-server.ts as the model: 40 chunks, 150 ms apart.
4. Use a new HOME, user data folder and git project for each run, and a clean environment (no PI_GUI_PROCESS_ROLE or PI_GUI_RUNTIME_CONFIG).
5. Call initialize, addWorkspace, then at once startThreadFromPhone with environment "local" and a prompt.
6. Start that host many times from a Node script: spawn with stdio ["ignore","pipe","pipe"]. Count model requests after 90 s.

TASK-341 (archived) is a different symptom seen once: no thread and no error banner.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause is found and recorded: a real pi-gui fault or the test setup
- [ ] #2 If it is a pi-gui fault, the first message of a new thread is always sent, or a visible error is shown and the text is kept
- [ ] #3 If it is a pi-gui fault, a test that fails without the fix covers it
<!-- AC:END -->
