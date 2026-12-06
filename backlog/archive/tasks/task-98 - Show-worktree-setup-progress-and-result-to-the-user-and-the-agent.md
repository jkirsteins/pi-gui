---
id: TASK-98
title: Show worktree setup progress and result to the user and the agent
status: To Do
assignee: []
created_date: '2026-12-06T15:22:38Z'
updated_date: '2026-12-06T15:42:23Z'
labels:
  - fork
  - desktop
  - worktrees
  - ux
dependencies:
  - TASK-94
references:
  - apps/desktop/electron/workspace/app-store-worktree.ts
priority: medium
type: feature
ordinal: 95000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-94 runs a project's setup command when a worktree is created, but running it is only half the fix. The original problem was an agent that did not know the worktree had no dependencies and spent turns working that out. If setup runs silently, the agent can still start while `pnpm install` is half done, or work in a worktree whose setup failed, and misread the errors as bugs in the code. The user also needs to see that setup is running and whether it failed, without opening a log file.

Expected timings, for choosing between "wait for setup" and "tell the agent": in this repo setup takes about 14s with a warm pnpm store (7.7s install + 6.2s `pnpm build:shared`, measured 2026-12-06), and minutes with an empty store.

Open questions for design:
- Does a message sent while setup is running wait until setup finishes, or go to the agent straight away with a note that setup is still running? Prior art (Codex cloud, Dev Containers) waits for setup to finish. Waiting is simpler for the agent but delays the first reply.
- Where the status appears in the UI (thread header, timeline row, sidebar marker) so it stays consistent with the Codex-style timeline.
- How the agent is told: the system prompt, a context message, or a tool result. It must survive compaction for as long as the information is still relevant.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While a worktree's setup command is running, its thread visibly shows that setup is in progress (Playwright e2e on the real Electron app)
- [ ] #2 When setup finishes, the thread shows success or failure; a failure shows the exit code and a way to open the full log (Playwright e2e)
- [ ] #3 An agent turn in a worktree whose setup failed has the failure, exit code and log path in its model context (test asserting on the context sent to the model)
- [ ] #4 No agent turn starts in a worktree whose setup is still running without the model being told setup is unfinished; either the turn waits for setup or the context says so (test)
- [ ] #5 A worktree with no setup command shows no setup status and adds nothing to the model context (test)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: archived together with TASK-94, which it depends on; see the note there for the measurements. Replaced by TASK-95.
<!-- SECTION:NOTES:END -->
