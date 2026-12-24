## Why

In the Merge stage the lead's CI ring and Ready badge go stale. Today only the lead's own turn end re-checks the pull request (`refreshMergeReady` in the lead's `agent_settled`). The PR Babysitter wakes every 10 minutes, but its turns never update the stored state or the lead's title. So when CI finishes, or the babysitter fixes a failure quietly, the idle lead still shows `[CI]` or plain, and no merge card appears. This is TASK-201, acceptance criteria 1 and 2.

## What Changes

- Lifecycle plugin, babysitter side: when a PR Babysitter's turn settles in the monitor stage, the plugin emits a new extension-bus event `pi-gui:parent-command` with its session id and the command `/lifecycle-merge-check`.
- Desktop app: the orchestration runtime extension passes the event to main. Main runs that extension command in the thread's parent (the lead), through the same path card buttons use (`runExtensionCommand`). That path opens the lead's session if it is not loaded. An extension command does not start a model turn.
- Lifecycle plugin, lead side: a new command `/lifecycle-merge-check`. In an idle lead in the monitor stage it runs the same code as the lead's own monitor turn end: `refreshMergeReady` (with its existing race handling), the rename to `[CI]`, `[Ready]` or `[Merge]`, and the merge card, or the automatic `merge-approved` message for an epic workflow lead. A busy lead ignores the command, because its own turn end refreshes.
- The lead renames itself, in its own plugin instance. So no outside rename can fight with `nameLead` or the turn-end rename.

Not in this change: the CI rule and the ready rule; how the desktop and the phone draw the marks (the separate "Phone CI waiting mark" task, change `phone-ci-waiting-mark`); not blocking the lead's turn end on `gh` and logging each result (both stay open in TASK-201); a timer in the lead.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-stages`: the PR Babysitter's turn end refreshes the lead's CI and Ready state, title and merge card, through the new `/lifecycle-merge-check` command.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: the monitor part of the lead's `agent_settled` moves into a function; a new command; the babysitter's `agent_settled` emits the event. Plugin test fakes get a no-op `registerCommand`.
- `apps/desktop/electron/orchestration/orchestration-runtime.ts`, `runtime/runtime-bridges.ts`, `main.ts`, `orchestration/app-store-orchestration.ts`, `application/app-store.ts`: the new event, bridge method and store method.
- New tests: `plugins/lifecycle/test/lifecycle-merge-check.test.ts`, `apps/desktop/tests/core/babysitter-merge-refresh.spec.ts`.
