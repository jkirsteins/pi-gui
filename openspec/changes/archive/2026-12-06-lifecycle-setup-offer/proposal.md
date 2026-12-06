# Proposal

## Why

The task lifecycle only switches on in a task worktree of a project that has `openspec/config.yaml`. In a git project without OpenSpec, a thread looks like a task thread but runs as a plain pi thread: no stages, no edit guard, no always-push. Nothing says so, and the user assumes the lifecycle rules apply (TASK-115, seen in the Wordlike project). Agents outside the lifecycle, such as a thread in the primary checkout or another tool like Claude Code, also have no instruction that points them to OpenSpec, so they change code without it.

## What Changes

- A thread the user starts in a task worktree of a git project without OpenSpec is told the lifecycle is off and why, and the user gets a question card that recommends setting it up.
- Accepting runs the setup in the primary checkout: OpenSpec is initialised, the root `AGENTS.md` gets a short lifecycle section, every `AGENTS.md` gets a `CLAUDE.md` symlink next to it, and only those files are committed. The thread that accepted continues under the lifecycle when its worktree is still untouched. Every later thread starts under it.
- Declining is remembered for the project, and later threads are not asked again. A new `lifecycle_setup` tool runs the same setup when the user asks for it later. It also works in a project that already has OpenSpec and then only adds what is missing.
- A thread in a task worktree that runs without the lifecycle shows "Lifecycle off" in its status line above the message box.

## Capabilities

### New Capabilities

- `lifecycle-setup`: offering, running and remembering the setup that switches the task lifecycle on in a project: OpenSpec, the agent instruction files, and the marker for threads that run without the lifecycle.

### Modified Capabilities

None.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: the offer at thread start, the `lifecycle_setup` tool, the status line marker, and the prompt for threads without the lifecycle.
- New `plugins/lifecycle/src/setup.ts` with the setup itself, and new `plugins/lifecycle/prompts/no-lifecycle.md`.
- New tests in `plugins/lifecycle/test/` and a new desktop core test with its `test:core:lifecycle-setup-offer` script.
- The setup needs the `openspec` command on the user's machine, as `backlog_init` needs `backlog`. The plugin stays repository-agnostic.
