## Context

See proposal.md for why. The code this change touches, as it is today:

- `plugins/lifecycle/src/gates.ts`: `runChecks(root, scenarios, exec, run)` runs each distinct `Verified by` command once with `bash -lc`. `GateRun` has `signal` and `onProgress`. `buildToPr` and `monitorEntry` call `runChecks` after the cheap state checks. A run on clean code is recorded in the ledger (`checks.json`).
- `plugins/lifecycle/extensions/lifecycle.ts`: `scriptGate` builds the gate per stage and passes `run` through. `check_gate` and `set_stage` call `scriptGate`. `amendContract` calls `runChecks(root, amendment.checked, exec)` with no signal. `setStage` writes its final state from `next`, a copy of the state read at the start of the call. Its "task changed" check compares only some fields, so a field written by another thread while the gate runs is lost today. `taskStateBlock` builds the Task state message. `offerMerge` and the merged Done card build their body with `cardBody`.
- `plugins/lifecycle/src/state.ts`: `readState` copies only known fields, so a new field needs parsing there.
- `plugins/lifecycle/src/gate-agent.ts`: the design, scope and amendment checks are single model calls on text. They run no test.

## Goals / Non-Goals

Goals: everything in proposal.md.

Non-goals: changing GitHub CI or how a failing CI check blocks the merge (`merge-ready.ts` is not touched); the review stage and its fix rounds; how merging works; the rescue hatch for stuck tasks (backlog TASK-366); undoing a waiver; a per-gate or per-check waiver (the user rejected both); blocking test commands in workers' `bash` calls (the instructions cover workers).

## Spikes

All spikes ran on 2026-12-17 with Node v26.4.0 on macOS.

| # | Spike | Result |
| - | ----- | ------ |
| 1 | In `/tmp/waive-spike`, `nodeExec` ran `bash -lc "sleep 60 & echo started; sleep 60"` with an `AbortController` signal. A 500 ms `setInterval` read a JSON state file and aborted when it held `waived: true`. The file was rewritten 1 s after the start. | The call returned after 1052 ms with `killed: "abort"`. `pgrep -f "sleep 60"` found no process left. Watching the state file and aborting is enough to kill a running check, in any thread, through the existing process-group kill. |
| 2 | Read `apps/desktop/electron/conversation/app-store-composer.ts` (`answerCardAs`). | A typed reply without picking Confirm closes a confirm card as `cancelled`. Dismiss gives `confirmed: false`. So `ctx.ui.confirm` is true only for an explicit Confirm. A typed reply cannot record a waiver. |
| 3 | Read pi-coding-agent `docs/extensions.md` on message delivery. | A message typed while a run streams is a "steer" message. It is delivered after the current assistant turn finishes its tool calls. So "wrap up", typed while the lead's own `set_stage` runs a check, reaches the lead only after that gate ends. The user stops the lead's own gate with Stop, which already kills it (spec `gate-runs`). The state watch of decision 3 stops checks in every other thread: a worker's `check_gate`, or another lead session. |
| 4 | Read `gate-agent.ts` and the three checklists. | The independent checks send text to a model and run no command. They are not tests, so the waiver leaves them on. |
| 5 | Read `test/support/harness.ts`. | The harness has `role`, `confirm`, `hasUI`, `pushed`, `ready`, `gate` and `files`, and runs real commands. Every scenario check can be a test in one new file with no new harness feature. |

## Decisions

1. **A new tool, not a `set_stage` parameter.** A waiver is not a stage move and can come at any stage. `set_stage` already mixes many paths. A separate tool `waive_checks(reason)` keeps one job per tool, like `switch_task_kind` and `switch_worker_model`. It runs through `setStageQueue`, so it never interleaves with a state write of another tool in the same batch. It has no stage limit. It does not check for an earlier waiver: a second confirm writes the same kind of record again.
2. **State.** `TaskState.checksWaived?: { by: "user"; stage: Stage; at: number }`. `readState` keeps it when `by` is "user", `stage` is a stage and `at` is a finite number. The tool writes `{ ...latest, checksWaived }` from the state read after the card closes, as `switch_task_kind` does.
3. **One check in `runChecks`.** `GateRun` gets `waived?: () => boolean`. `runChecks` returns `[]` at once when `waived()` is true before a command. While a command runs, a `setInterval` of 500 ms calls `waived()`. When it turns true, it aborts a controller that is combined with `run.signal` through `AbortSignal.any` and passed to `exec`. After the command, when `waived()` is true, `runChecks` records no ledger run and returns `[]`. The interval is cleared in a `finally`. The extension passes `waived: () => readState(root)?.checksWaived !== undefined` from `scriptGate` and from `amendContract`. `buildToPr` and `monitorEntry` need no change: they already pass `run` through.
4. **The reply line.** After a gate into pr or monitor, after `check_gate`, and after the checks of `amend_contract`, the extension adds `Scenario checks were waived by the user and were not run.` when the latest state has `checksWaived`. The line comes from one constant.
5. **`set_stage` keeps a waiver written while it ran.** Its final write adds `checksWaived` from `latest` when `next` has none. The "task changed" check does not compare `checksWaived`: a waiver must not make a gate that passed fail.
6. **Task state line.** `taskStateBlock` adds `- Scenario checks: waived by the user in stage <stage>. Run no tests locally. GitHub CI still runs them.` after the kind line when the state has a waiver. Every thread of the task reads the same `state.json`, and `before_agent_start` sends a new Task state message when the block changed. So a worker learns of the waiver at its next run. The lead's instructions tell it to message each running worker, which starts that run.
7. **Cards.** `cardBody(pullRequests, summary, number, waivedStage?)` adds `Local scenario checks were waived by the user in stage <stage>.` as the last paragraph when `waivedStage` is given. `offerMerge` and the merged Done card pass the stage of the latest state's waiver. The Done cards for "completed" and "closed" endings do not change: those tasks are not merged.
8. **Instructions.** One rule in `always.md` covers every role and overrides rule 5. The lead, implementer and babysitter get one line each where they would otherwise run tests or decide to waive. The exact lines are in the spec.

## Risks / Trade-offs

- The lead's own running gate is not stopped by the words "wrap up". The user presses Stop for that (spike 3). The lead's instructions do not need to explain this; the user sees the Stop button.
- A worker in the middle of a long run sees the waiver only at its next run. The lead messages running workers, which covers this. A test run a worker started in `bash` before that is not killed.
- `runChecks` reads `state.json` twice a second while a check runs. The file is small and local.
- A waiver cannot be undone in this change. The user asked for "the rest of the task".

## Review bar

The scenario checks prove: who can record a waiver and that only an explicit confirm records it; the stored waiver record; that with a waiver no check command runs in the gates into pr and monitor, in `check_gate` and in `amend_contract`, while the pushed state still blocks; that a running check is killed with its process group when another thread records the waiver, that the gate then goes on, and that the waiver survives the `set_stage` write; the exact Task state line; the exact instruction lines; the waiver line on the merge card and the merged Done card.

They leave out, as an accepted risk: how pi-gui renders the confirm card on the real Electron surface; whether a model actually follows the instructions not to run tests; GitHub CI behaviour, which this change does not touch.
