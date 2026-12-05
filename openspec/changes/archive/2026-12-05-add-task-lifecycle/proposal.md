## Why

This fork is used to improve itself. Every change should follow one lifecycle, from a conversation to a merged pull request, with acceptance criteria agreed before any building and with the right model on each kind of work. Without code that enforces this, the rules live only in prompts and are forgotten.

## What Changes

- Add a pi package, `plugins/lifecycle`, loaded by pi and pi-gui, that gives every task thread a role, a stage and gates.
- Worker threads take their model and effort from their role: implementation on Sonnet, everything else on Opus. Agents choose effort, never model.
- A task moves through fixed stages. The stage changes only through a tool that runs that step's gate.
- Until the design is approved, code in the task's worktree cannot be edited.
- A design is approvable only when the OpenSpec change validates and every scenario names a runnable check.
- Building is finished only when every check passes, everything is pushed and a pull request exists.
- Review is finished only when no blocking finding is open; a task is done only when its pull request is merged.

## Capabilities

### New Capabilities

- `role-models`: which model and effort each role runs on, and how a worker thread is told its role.
- `task-stages`: the stages of a task and how threads are named after role and stage.
- `edit-guard`: what can be edited before the design is approved.
- `design-gate`: the checks a design must pass before building starts.
- `build-gate`: the checks before a pull request is marked ready, including that nothing is left unpushed.
- `review-gate`: when review is clear and when a task is done.
- `task-state`: where a task's state lives and how a task worktree is recognised.

## Impact

- New folder `plugins/lifecycle/` (TypeScript, run directly by Node and by pi). No change to the desktop app's code.
- New `openspec/` specs for these capabilities.
