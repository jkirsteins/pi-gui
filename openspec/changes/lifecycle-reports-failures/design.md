# Design

## Context

- pi loads an inline extension factory inside a try/catch. A factory that throws is recorded as a load error and the session runs without it (`loadExtensionFromFactory` and `loadInlineExtensions` in pi-coding-agent `dist/core/extensions/loader.js` and `dist/core/resource-loader.js`). `createLifecycle` reads `roles.json` eagerly in the factory and each prompt file lazily in `before_agent_start`, so a missing file either drops the whole plugin or throws from a handler.
- `locate()` caches its result in `place` for the thread. When `git rev-parse` fails, `findCheckout` returns undefined and `place` becomes a non-git place with `active: false`, kept for the rest of the thread.
- `readState` returns undefined both when `.pi/task/state.json` is missing and when it cannot be parsed. The `input` handler then writes `{ stage: "discuss" }` over a corrupt file, and `set_stage` would also write over it.
- The plugin already shows text to the user in two ways: a `before_agent_start` result `message` with `display: true` (the "Lifecycle: role ..." announcement) and the shared dock status line (`src/dock.ts`).
- The plugin cannot report its own absence. Checks outside it are out of scope by the user's decision.

## Decisions

### 1. Failures are values, gathered in one place

A new pure module `src/failures.ts` holds the warning texts and decides what to show for a list of problems. `lifecycle.ts` collects problems from three sources: asset loading, locating the checkout, and reading the state. Pure code keeps the texts and the once-per-thread rule testable without a fake pi.

### 2. Asset loading never throws out of the factory

`createLifecycle` reads `roles.json` and every prompt file at load. If any read fails, it registers a reduced extension: a `before_agent_start` handler that, in a task worktree of an OpenSpec project, adds the warning to the system prompt and shows it once in the thread and in the dock. No tools are registered in that mode, so a model never sees `set_stage` without the rules behind it.

Alternative considered: keep throwing and let pi-gui show the load error. Rejected: that is a check outside the plugin, and pi-gui only shows load errors in Settings.

### 3. "Should apply" without git

When `git` fails, the plugin cannot ask git where the checkout is. It walks up from the thread's folder to the first `.git`. If that `.git` is a file (a linked worktree) and `openspec/config.yaml` sits next to it, the lifecycle should apply and the plugin warns. A failed locate is not cached; the next turn tries again.

### 4. Unreadable state is kept, not replaced

`state.ts` gains `loadState(root)`, returning `{ state }`, `{ missing: true }` or `{ error }`. `readState` stays for callers that only care about a valid state. While the state is unreadable:

- the thread is warned (system prompt every turn, transcript once, dock every turn);
- the `input` handler still assigns the lead role but does not write the file;
- `set_stage` refuses with the reason and leaves the file unchanged;
- the edit guard uses stage discuss, the safe default.

### 5. Regression test at the app level

The root cause was the app having no lifecycle for task worktrees once the settings entry was gone. The end-to-end test launches the real app with agent settings `packages: []`, opens a linked worktree of a repository with `openspec/config.yaml`, sends a message through the scripted OpenAI server and checks the model request and the transcript. It fails when the built-in is not registered in `apps/desktop/electron/main.ts`.

## Risks

- A warning on every turn could be noisy. The transcript shows it once per thread and problem; the system prompt and dock carry it every turn because the model and the user must keep knowing.
