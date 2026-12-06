# Design

## Context

- `readState` returns undefined both when `.pi/task/state.json` is missing and when it cannot be parsed or holds an unknown stage.
- The `input` handler writes `{ stage: "discuss" }` when `readState` returns undefined, so it overwrites an unreadable file. `set_stage` would also write over it.
- `stateOf` falls back to stage discuss when the state is undefined. The edit guard therefore already treats an unreadable state as discuss, which is the safe default.
- The plugin already shows text to the user in two ways: a `before_agent_start` result `message` with `display: true` (the "Lifecycle: role ..." announcement) and the shared dock status line (`src/dock.ts`).

## Decisions

### 1. `loadState` tells missing from unreadable

`state.ts` gains `loadState(root)`, returning `{ state }`, `{ missing: true }` or `{ error }`. `readState` stays as the shortcut for callers that only need a valid state.

### 2. Unreadable state is kept and reported

While `loadState` reports an error:

- the `input` handler still makes the thread the lead but writes the state file only when it is missing;
- `before_agent_start` adds a section to the system prompt on every turn, shows the problem in the dock, and shows a displayed lifecycle message the first time in the thread;
- `set_stage` returns the problem and writes nothing;
- the edit guard keeps using stage discuss through `stateOf`.

The warning text and the once-per-thread rule live in a small pure module, so they can be tested without a fake pi.

### 3. What is removed from the earlier draft

The first version of this branch also warned when the plugin's own files could not be read, made `loadAssets` read every prompt at load, warned when `git` failed in a task worktree, and added a desktop end-to-end test. These are removed: the lifecycle is now bundled with the app, and the existing test "a new thread has the bundled lifecycle tools, prompts and usage warning without any install" already fails if the built-in stops loading.
