# Proposal

## Why

When `.pi/task/state.json` exists but cannot be read (not valid JSON, or an unknown stage), the lifecycle treats it as missing. The next message a lead receives then writes `{ "stage": "discuss" }` over it, so the task's stage, name, change and approved-spec fingerprint are lost without a word. Found while investigating TASK-146.

TASK-146 itself (the lifecycle not loading at all) is fixed by the lifecycle being a pi-gui built-in, so this change covers only the state file.

## What Changes

- Loading the task state tells a missing file apart from an unreadable one, and says why it is unreadable.
- An unreadable state file is never overwritten by the lifecycle.
- The lead thread is told: a lifecycle message in the thread (once per problem), a warning in the dock, and a note in the system prompt on every turn, all naming the file and the reason.
- `set_stage` refuses while the file cannot be read and leaves it unchanged. The edit guard keeps treating the stage as discuss meanwhile.
- `openspec/changes/archive/2026-12-06-simplify-sidebar-thread-indicators/design.md` is Prettier-formatted, so `pnpm check` passes.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `task-state`: unreadable task state is reported and kept, instead of counting as absent.

## Out of scope

- Warnings for the lifecycle failing to load its own files or for `git` failing. With the lifecycle bundled, these were judged not worth it (user decision, 2026-12-06).
- Any check outside the plugin.
- Repairing an unreadable state file automatically.

## Impact

- `plugins/lifecycle/src/state.ts`, `plugins/lifecycle/extensions/lifecycle.ts`, tests in `plugins/lifecycle/test/`.
