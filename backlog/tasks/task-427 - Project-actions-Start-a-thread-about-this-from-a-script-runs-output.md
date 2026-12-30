---
id: TASK-427
title: 'Project actions: "Start a thread about this" from a script run''s output'
status: To Do
assignee: []
created_date: '2026-12-16T16:41:30Z'
labels:
  - desktop
  - ux
  - actions
dependencies: []
references:
  - apps/desktop/src/features/project-runs/run-view.tsx
  - apps/desktop/contracts/project-runs.ts
  - apps/desktop/electron/project-runs/script-run-owner.ts
  - TASK-283
  - TASK-284
  - TASK-288
priority: medium
type: feature
ordinal: 532000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why

Requested by the user on 2026-12-16. Project actions (TASK-283) run a repo's scripts without an agent and show the output in a run view in the main area. When a run fails (example: `package:dir` failed with exit code 1 because Vite could not resolve the import "uqr" from `apps/desktop/src/features/settings/phone-pairing-code.tsx`), the user today has to copy the output by hand, open a new thread and paste it to get an agent to investigate. The user wants one action on any script run's output that starts a thread which already has the output as context, so the investigation starts directly.

## Context the new thread needs

The run record (`ScriptRunRecord` in `apps/desktop/contracts/project-runs.ts`) and the output snapshot (`getScriptRunOutput`) already hold what is needed: script name, command (argv), checkout folder, branch label, start time, duration, end state (succeeded, failed, stopped), exit code or signal, and the output text.

The output can be long (build logs, up to the run view's scrollback). The output given to the thread should be stripped of terminal colour codes and capped to a size a prompt can carry, keeping the end of the output, where errors usually are, and saying when it was cut.

## Open questions for the discuss stage

- Does the new thread start right away with a message asking it to investigate, or open with the context prefilled in the composer so the user can add their own question first?
- Where does the new thread run: a new worktree like "New thread", or the run's own checkout folder?

Related tasks: TASK-283 (project actions, done; built the run view), TASK-288 (archived post-MVP run view extras, including Copy output), TASK-284 (worktree runs).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The run view of any script run (running or ended, whatever its outcome) offers a "Start a thread about this" action
- [ ] #2 Using it starts a new thread in the run's project and selects it
- [ ] #3 The new thread receives as context the script name, command, checkout and branch, end state with exit code or signal, and the run's output without terminal colour codes
- [ ] #4 Output longer than a fixed cap is cut from the start, keeping its end, and the context says it was cut
<!-- AC:END -->
