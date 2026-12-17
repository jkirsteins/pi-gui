## 1. Waiver record and tool

- [x] 1.1 Write `plugins/lifecycle/test/lifecycle-waive-checks.test.ts` with the tests "a confirmed card records the waiver" and "nothing but the user's confirm records a waiver". See them fail.
- [x] 1.2 Add `checksWaived` to `TaskState` and `readState` in `src/state.ts` (design decision 2).
- [x] 1.3 Register `waive_checks` in `extensions/lifecycle.ts`, queued on `setStageQueue` (design decision 1). Commit and push with the OpenSpec change.

## 2. No check runs with a waiver

- [x] 2.1 Write the tests "a waived task runs no scenario check and the other gate parts still block" and "a waiver recorded during a check kills it and the gate goes on". See them fail.
- [x] 2.2 Add `waived` to `GateRun` and honour it in `runChecks` (design decision 3). Pass it from `scriptGate` and `amendContract`.
- [x] 2.3 Add the reply line to `set_stage`, `check_gate` and `amend_contract` (design decision 4).
- [x] 2.4 Keep `checksWaived` from `latest` in the final write of `setStage` (design decision 5). Commit and push.

## 3. Threads and cards learn of the waiver

- [x] 3.1 Write the tests "the task state and the instructions carry the waiver" and "merge and Done cards name the waiver". See them fail.
- [x] 3.2 Add the Task state line (design decision 6) and the four instruction lines from the spec.
- [x] 3.3 Add the waiver line to `cardBody` and pass it from `offerMerge` and the merged Done card (design decision 7). Commit and push.
