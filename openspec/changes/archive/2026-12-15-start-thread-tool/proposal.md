## Why

An agent often finds a bug or a possible improvement that is outside its current task. Today it can only ask whether to file a backlog task. The backlog tools can create a task but cannot start work on it. The user then has to open New thread and retype the context. An agent cannot start a new top-level thread at all: `create_child_thread` starts a child that reports back to its parent, which is not what the user wants for unrelated work.

## What Changes

- A new agent tool `start_thread` with the parameters `title`, `prompt` and an optional `kind` (`spec` or `plan`). It starts an independent top-level thread in the caller's project, as if the user clicked New thread with Worktree selected:
  - In a git project, the thread runs in a new git worktree made from the project's primary checkout at its HEAD. In a folder that is not a git repository, it runs in the folder itself (Local), as New thread does there.
  - The thread is not a child of the caller. It does not report back, it is not selected, and the sidebar shows it as its own thread. In a lifecycle project it runs as its own task lead.
  - It uses the project's normal model and effort defaults. With `kind: "plan"` it starts as a Plan task through the existing `pi-gui-task-kind` flag.
  - It starts running at once. Its first turn skips the turn-slot limit, as a user's start does. Its first message is the prompt, preceded by the app-written origin header that names the calling thread. The timeline shows "From thread <caller title>". A prompt that already starts with such a header is refused, so the origin cannot be forged.
  - A child thread (a lifecycle worker, a helper, or any thread started with `create_child_thread`) cannot call it. It reports findings to its parent instead.
- New instructions for every thread that talks to the user (a lead, or a thread with no parent outside an active task): when it finds an out-of-scope bug or improvement, it asks the user on one `ask_user` card per finding. With a backlog, the options are "File a backlog task" and "Start a new thread". Without a backlog, they are "Start a new thread" and "Not now". It acts only after the user picks.
- The lead's backlog upkeep instructions point to these instructions instead of asking only whether to file.
- The PR babysitter no longer files out-of-scope review comments as backlog tasks itself. It reports them to the lead, which offers them to the user.

Out of scope: linking the new thread to a backlog task, filing and starting in one action, changing `create_child_thread`, starting threads in other projects, a custom timeline label for the tool, and instructions for threads that run without the built-in lifecycle plugin.

## Capabilities

### New Capabilities

- `start-thread-tool`: the `start_thread` agent tool, where its thread runs, its first message, its task kind, and who may call it.

### Modified Capabilities

- `epic-workflow`: a thread message makes a thread the task lead only when pi-gui started it for that, with the subtask lead flag `pi-gui-workflow-lead` or the `start_thread` flag `pi-gui-started-by`. The requirement came from the `jk` branch and gave the lead to any thread with no role, so a thread that only ran a shell command became a lead on any message from another thread. The delta rewords its scenario to set the workflow flag and adds one scenario for a thread with neither flag.
- `turn-slots`: the first message of a thread that `start_thread` started is not held at the gate. The delta restates the requirement's existing scenario about a child started over the limit without change, because an OpenSpec MODIFIED requirement replaces the whole requirement. It adds one scenario that proves the exception.
- `role-instructions`: out-of-scope findings are offered on a two-option card by threads that talk to the user; the lead's backlog upkeep points to it; the babysitter reports out-of-scope comments to the lead.

## Impact

- `apps/desktop/electron/orchestration/orchestration-runtime.ts`: the tool definition and a new bridge method.
- `apps/desktop/electron/runtime/runtime-bridges.ts`, `apps/desktop/electron/main.ts`: the bridge call from the runtime process to main.
- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: the tool's main-side work.
- `apps/desktop/electron/workspace/app-store-worktree.ts`, `apps/desktop/electron/workspace/app-store-workspace.ts`, `apps/desktop/electron/application/app-store.ts`: starting an unselected thread in a worktree or locally.
- `apps/desktop/electron/orchestration/child-parent-flag.ts`: the task kind flag, set only while the lifecycle built-in is on.
- `plugins/lifecycle/prompts/out-of-scope.md`, `plugins/lifecycle/prompts/out-of-scope-no-backlog.md` (new), `plugins/lifecycle/prompts/lead-backlog.md`, `plugins/lifecycle/prompts/babysitter.md`, `plugins/lifecycle/extensions/lifecycle.ts`.
- `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/test/lifecycle-thread-message-lead.test.ts`: the thread-message lead rule.
- Tests: `apps/desktop/tests/core/start-thread-tool.spec.ts` (new), `plugins/lifecycle/test/prompts.test.ts`.
