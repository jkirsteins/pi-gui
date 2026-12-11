# Proposal

Backlog tasks: TASK-270, TASK-282.

## Why

PR #59 (TASK-219, epic workflow) was merged into `jk` before its last code was verified. The implementer had ported the tool `propose_epic_plan` to the new runtime process, and its next desktop e2e run failed before any workflow code ran. Nobody found the cause, so TASK-270 asks to prove the epic workflow on `jk` and fix what fails.

TASK-282 adds a bug found while starting an epic from a task lead: `propose_epic_plan` does not work from a thread in a task worktree. It replies "The backlog could not be read: Unknown backlog repository" and shows no card.

The investigation (see design.md) found:

- The earlier e2e failure was not caused by the port. The test harness passed the host app's `PI_GUI_PROCESS_ROLE=runtime` to the Electron app under test, so that app refused to write its catalog. The failure also happens on `jk` before PR #59. Commit 6194bdfd on `jk` already fixed it.
- On this branch all 8 epic-workflow checks pass, and pnpm check:architecture, typecheck and test:baseline pass.
- `pnpm lint` fails. `apps/desktop/src/app/App.tsx` has 1441 lines, one over its limit of 1440. The port's merge commit c3617c7b caused it: both merged sides had exactly 1440 lines.
- Two parallel `propose_epic_plan` calls save one workflow today. But no test proves it across the real process boundary.
- From a worktree thread, the workflow uses the worktree as its project. So the backlog read fails. When the backlog read is fixed, leads still start from the wrong place: the base branch resolves to the task branch, and lead worktrees are named after the caller's worktree instead of the project.

## What Changes

- Move the schema-skew notice markup out of `App.tsx` into its own component, so `App.tsx` is under its line limit again and `pnpm lint` passes. The notice looks and works the same.
- Add an e2e test in which a scripted model makes two `propose_epic_plan` calls in one reply, in a real runtime process. Both cards are confirmed in one step. The test checks that exactly one workflow is saved. To do this, the scripted model server gets a reply kind with several tool calls.
- A workflow's project is the primary checkout of the calling thread's workspace. A thread in a worktree of a project reads that project's backlog, and its leads start as new worktrees of that project. The calling thread is still the workflow thread.
- Add an e2e test that runs the epic from a Worktree thread.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: adds a requirement that a thread gets at most one workflow, also when the tool runs twice at once in the runtime process. Adds a requirement that a thread in a worktree of a project runs that project's epic.

## Impact

- `apps/desktop/src/app/App.tsx` and a new `apps/desktop/src/features/conversation/schema-skew-notice.tsx`.
- `apps/desktop/electron/application/app-store.ts` (new `projectWorkspaceIdOf`, used by `addWorkflow`) and the workflows host handler in `apps/desktop/electron/main.ts`.
- Tests: `apps/desktop/tests/core/epic-workflow.spec.ts` and `apps/desktop/tests/helpers/scripted-openai-server.ts`.
- No change to the runtime bridge, the host handlers' wiring or `createWorkflowOwner`.
- No migration. A saved workflow could only get a worktree as its project after a successful backlog read, and from a worktree that read always failed.
