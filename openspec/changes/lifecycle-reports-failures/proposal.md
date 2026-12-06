# Proposal

## Why

On 2026-12-06 the task lifecycle stopped running in every new thread, and nothing said so. An agent then built a change straight in code in an OpenSpec project, skipping the change and leaving a living spec stale (TASK-146).

The cause: the running app was built before the lifecycle became a pi-gui built-in and loaded it only through a `packages` entry in `~/.pi/agent/settings.json`. After the built-in was merged, that entry was removed, so the lifecycle loaded from nowhere. Current builds load the built-in whatever the settings say, but no test proves that for a task worktree, the place where losing the lifecycle does harm.

It was silent because the lifecycle has failure paths that end in "do nothing": a factory that throws is dropped by pi with only a load error, a failing `git` turns the lifecycle off for the thread, and an unreadable state file counts as absent and is overwritten by the next message.

## What Changes

- A desktop end-to-end test proves that a thread in a task worktree of an OpenSpec project runs under the lifecycle when the user's pi settings install no packages.
- The lifecycle plugin reports, in the thread and in the dock, when it should apply but cannot:
  - its prompts or roles table cannot be read: the plugin still loads and warns instead of throwing;
  - `git` fails in a folder that looks like a task worktree of an OpenSpec project: the plugin warns, and tries again on the next turn instead of keeping the failure for the whole thread;
  - `.pi/task/state.json` exists but cannot be read: the plugin warns, never overwrites the file, and `set_stage` refuses until it is fixed. The edit guard treats the stage as discuss meanwhile.
- The model is told the same thing in its system prompt, so it does not carry on as if the lifecycle applied.

## Capabilities

### New Capabilities

- `lifecycle-failures`: The lifecycle runs in task worktrees of OpenSpec projects without any install, and says so visibly when it should apply but cannot.

### Modified Capabilities

- `task-state`: unreadable task state is reported and kept, instead of counting as absent.

## Out of scope

- Any check outside the plugin. If the user switches "Task lifecycle" off in Settings, nothing warns (user's decision, 2026-12-06).
- Errors thrown by the plugin's event handlers after it loaded. pi reports them as extension errors.
- Detecting the plugin being loaded twice (built-in plus a leftover `packages` entry).

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/src/state.ts`, new `plugins/lifecycle/src/failures.ts` and tests in `plugins/lifecycle/test/`.
- `apps/desktop/tests/core/extensions.spec.ts`: one new end-to-end test.
