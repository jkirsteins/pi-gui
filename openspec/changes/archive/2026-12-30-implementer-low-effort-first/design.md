# Design

## Context

- `assignRole` in `plugins/lifecycle/extensions/lifecycle.ts` sets a worker's effort once, from its brief.
- The gate runs in the lead's thread. The implementer is another thread, so the raise must cross threads.
- A confirmed model switch already does that: a file per worker session in the task folder, read in the worker's `before_agent_start`.
- `runChecks` in `src/gates.ts` returns its failures as text, mixed with the other failures of the gate. Only `buildToPr`, `monitorEntry` and `amend_contract` call it.

## Decisions

### 1. The gate reports a failed check through a callback

`GateRun` gets `onCheckFailed?: () => void`. `runChecks` calls it when a check's result is a timeout or a non-zero exit code, after the return for a stopped check. Reading the failure text would break when the wording changes.

- **A timeout counts.** The gate refuses the task for it, and the implementer must fix it. A hung test is often its own code.
- **A scenario without a check does not count.** Nothing ran, so it says nothing about the implementer's work. The gate into build refuses it anyway.
- **A stopped check does not count.** If the user stops the `set_stage` call, nothing is raised, also when an earlier check in that call failed.
- **Waived checks do not count.** If the user waives the checks while the gate runs, an earlier failure in that call raises nothing.

### 2. Only `set_stage` raises

`setStage` passes the callback to `scriptGate`. After the return for a stopped run, if a check failed, the checks are not waived and an implementer is recorded, it writes the raise. `check_gate` and `amend_contract` pass no callback. `check_gate` is a question and changes nothing today; it should stay so.

### 3. The raise is a file that stays

`src/model-switch.ts` gets `readEffortRaise(root, sessionId)` and `writeEffortRaise(root, sessionId, reason)`. The file is `effort-raises/<sessionId>.json` in the task folder and holds `{ reason }`. The reason is "a scenario check failed at the gate into <stage>".

A pending model switch is deleted when it is applied. The raise is not, so it also holds after a restart, and after something else lowers the effort. It is tied to the session id, so a new implementer thread starts without it (TASK-437.3).

### 4. The implementer applies it at the start of each run

`applyEffortRaise(ctx, place)` runs in `before_agent_start`, right after `applyModelSwitch`, so it sees the model the run will use. It does nothing when:

- the thread is not the implementer, or has no raise file;
- the current effort is `high` or above;
- `askPolicy(pi.events, sessionId)` gives a picked effort.

Else it calls `pi.setThinkingLevel("high")`. If the level changed, it shows one message of type `lifecycle-effort-raise`: "This thread's effort was raised from low to high. Reason: <reason>." At later runs the effort is already `high`, so there is no second message. A model without thinking levels leaves the level as it was and shows no message.

### 5. "Default" in the effort picker

The app reads `roles.json`, so Default for an implementer now means low. If the user chooses Default after a raise, the picker shows the brief's or role's effort until the next run, and then the plugin raises it again with a new note. That is right: Default means that pi-gui decides. The app is not changed for the short time in between.

## Assumptions, tested

1. **An effort set at the start of a run applies to that run's first request, also when a thread message starts the run: true.** Spike with the real pi SDK 1.12.0 and a local model server. The requests had effort `low`, then `high` in the run whose `before_agent_start` set it, then `high`, and `high` again after the session was closed and opened from its file.
2. **`askPolicy` gives the picks in a worker thread: true by reading the code, not run in the app.** `decisionPolicyOf` in `apps/desktop/electron/application/app-store.ts` returns the picks of the thread that asks and has no check for a lead. TASK-423.9 records picks per thread.
3. **The Claude bridge sends the new effort on the next turn: true.** Spike with the real bridge on Sonnet 5.6, four turns. Its log shows `low`, `low`, `high`, `high`.
4. **The prompt cache survives the change on Sonnet: true.** In the same spike, the first turn at `high` read 16,410 tokens from the cache and wrote 11. The turn before read 16,401 and wrote 9.

A copy of the plugin with this design passed the four new tests. Each of these mistakes made at least one of them fail: no check of the user's pick, a raise on any gate failure, no signal from `runChecks`, no signal for a timeout, and a signal for a scenario without a check.

## Size

The change has 28 scenarios, and 5 of them are new. The other 23 are there because OpenSpec copies a whole requirement when one line of it changes. Most of those lines are an implementer brief at `medium` that would now be refused. The code is about 50 lines in 4 files. The new default and the raise belong together: the default alone would leave failing tasks at low. So this stays one change.

## Review bar

The scenario checks prove, with the real plugin code and a fake pi:

- which gate results raise the effort and which do not, with real check commands;
- that a timeout gives the same signal as a failed check, and a scenario without a check gives none, with a fake command result;
- that the raise crosses from the lead to the implementer, stays, and shows one note;
- that a picked effort and an effort of high or above stay;
- the new default, the briefs it refuses, and the text of the lead's rule.

They leave out:

- a waiver during a gate. Review it by reading `runChecks` and `setStage`.
- the path of a pick from the app to the plugin in a running app (assumption 2);
- pi and the Claude bridge, which the spikes covered once;
- whether low effort saves money or makes more checks fail. A follow-up task measures that.

## Risks / Trade-offs

- Low effort can make more first attempts fail. Each costs one more round, at high. The limit of 3 failed attempts per scenario stays.
- A check can fail for a reason that is not the implementer's, such as a flaky test. The task then runs at high for the rest. That costs money but breaks nothing.
