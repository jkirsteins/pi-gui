---
id: TASK-237
title: >-
  Lifecycle guards cannot be bypassed: shell writes, path spelling and case, and
  a protected, atomically written task state
status: To Do
assignee: []
created_date: '2026-12-07T21:45:36Z'
updated_date: '2026-12-13T17:44:44Z'
labels:
  - lifecycle
  - plugin
  - security
dependencies: []
priority: medium
type: bug
ordinal: 244000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lifecycle plugin keeps task state (stage, approved spec/plan fingerprints, and since PR #54 the task kind Spec/Plan) in state.json in the task folder. The edit guard only blocks the edit and write tools; an agent can still write the file with bash (redirects, sed -i, node -e). So "only the human can approve a design" and "only the human can switch the task kind" are enforced by prompts, not by a boundary. Found by the PR #54 (plan-tasks) review; it was there before that PR for every field in state.json.

Direction: keep human-approved facts where agent tools cannot write them, for example in the app's own store keyed by worktree, or signed with a key the agent processes never see, and have the plugin refuse state it cannot verify.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Writing the task state file through bash cannot change a task's stage, approvals or kind as the plugin sees them
- [ ] #2 A check fails when task state changed outside the plugin is accepted
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-26: Guard shell commands before approval
Why this exists: the edit guard refuses code edits while the stage is Discuss or Design, but it only covers pi's `edit` and `write` tools. A shell command can still change code before the design is approved: a redirect, `sed -i`, `git apply`, a script. The rule the guard stands for ("code cannot be written before approval", and anything that must always hold is enforced by code) therefore has a hole. This was accepted as a known gap for the MVP.

What is known:
- The guard is a `tool_call` hook in the lifecycle plugin that asks one function, `editAllowed(stage, absPath, root)`. Allowed paths before approval: `openspec/`, `backlog/`, and the plugin's own `.pi/task/`.
- The same hook sees shell tool calls and can block them with a visible reason.
- Shell cannot simply be switched off in Discuss and Design. The "verify, do not defer" rule requires the lead to test every assumption before the design is approved, in a throwaway spike if needed, and the Design -> Build gate script runs the repo's test command.

Nothing about the method is decided. The design does not cover this.

Open questions:
- How to tell a command that only reads from one that writes. A shell command line cannot be judged reliably from its text.
- Whether to block up front, or to compare the worktree before and after each command and refuse or undo changes outside the allowed paths.
- Where a throwaway spike may write while the guard is on.
- Whether build output and installed dependencies (for example `node_modules`, ignored by git) count as changes.
- How this fits with the broader task on limits for agents, which also needs to keep shell commands inside the worktree.

Acceptance criteria of TASK-26:
- [ ] #1 With the stage at discuss or design, a shell command that changes a tracked source file is refused or undone: git status --short shows no change outside openspec/, backlog/ and .pi/task/ afterwards, and the thread shows the reason
- [ ] #2 With the stage at design, read-only commands (git log, ls, the repo's test command) still run
- [ ] #3 With the stage at design, a throwaway spike can still be written and run in the place the design chooses for it
- [ ] #4 From build onward the guard blocks no shell command
- [ ] #5 node --test in plugins/lifecycle covers the cases above with a fake exec

### TASK-44: Edit guard resolves paths the way pi's tools do
Review finding (minor). The guard resolves a path with path.resolve, but pi strips a leading '@', expands '~' and does not follow symlinks. So '~/spike/a.ts' and '@openspec/x.md' are refused wrongly, '/tmp/wt/src/a.ts' is allowed when the root is '/private/tmp/wt', and a symlink under openspec/ can point at code. Fix: normalise as pi does and realpath the nearest existing ancestor.

### TASK-253: Edit guard compares paths by spelling, so a different case gets past it on macOS
Found during the review of PR #57 (designer-triages-review-findings). On a case-insensitive disk (macOS default), `plugins/lifecycle/src/guard.ts` compares paths by spelling. Example: `editAllowed("review", ".pi/task/STATE.json", ..., "implementer")` returns true, while `.pi/task/state.json` returns false, although both name the same file. So any non-lead role can edit the protected task state file through another spelling and skip `set_stage`. `PROTECTED_FILES` and the `openspec/` prefix checks have the same problem. PR #57 fixes only `isChangeSpec` (the approved-spec lock).

Acceptance criteria of TASK-253:
- [ ] #1 The guard refuses an edit to .pi/task/STATE.json (any letter case) for every role that may not edit .pi/task/state.json
- [ ] #2 The openspec/ prefix checks treat paths that differ only in letter case the same way
- [ ] #3 A guard unit test covers a mixed-case spelling for each protected path

### TASK-326: Write lifecycle task state atomically so a failed write cannot corrupt state.json
Open BLOCKING review finding from TASK-297 (PR #74, change `rework-approval-delta`). The user accepted the PR with it open and asked for it to be filed.

`writeState` (plugins/lifecycle/src/state.ts) writes `.pi/task/state.json` in place. If a write fails partway (for example a short write followed by ENOSPC), the file is left as invalid JSON, `readState` returns undefined, and the task loses its stage and rework reason. In PR #74, `setStage` (plugins/lifecycle/extensions/lifecycle.ts around line 1280) catches a failed `writeState` on approval, calls `restoreApprovedCopy()` to put the old approved copy back, and replies "Stage stays design", which is then false. The reviewer reproduced it with an injected short write followed by ENOSPC: the approved copy was restored but state.json was truncated.

Fix: write the state to a temp file next to state.json and rename it into place, so a failure leaves the previous state whole. This helper is shared by every lifecycle task.

Acceptance criteria of TASK-326:
- [ ] #1 A write of the task state that fails partway leaves the previous state.json valid and unchanged
- [ ] #2 After a failed state write on approval, the task keeps its stage and rework reason and the reply is true
<!-- SECTION:NOTES:END -->
