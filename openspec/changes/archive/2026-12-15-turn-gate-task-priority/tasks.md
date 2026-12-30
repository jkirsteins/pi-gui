# Tasks

Write each scenario's test first, see it fail, then implement. `design.md` names the files and the code shapes.

## 1. Gate facts

- [x] 1.1 Add `taskOf(key: string): string`, `queuedKeys(): Iterable<string>` and `now(): number` to `TurnGateFacts` in `apps/desktop/electron/turn-gate/turn-gate.ts`.
- [x] 1.2 Implement them in `turnGateFacts()` in `apps/desktop/electron/application/app-store.ts`: `taskOf` walks a child key -> parent key map built from `state.orchestrationChildren` and rebuilt only when that array changes identity, and stops on a key seen twice; `queuedKeys` lists the keys of `sessionState.queuedComposerMessagesBySession` with a non-empty list; `now` is `performance.now()`.
- [x] 1.3 In `makeGate` in `apps/desktop/tests/unit/turn-gate.spec.ts`, add a parent map, a queued set and a fake clock, with `taskOf` walking the parent map.

## 2. Oldest started task first

- [x] 2.1 Write the unit test "waiting starts go to the oldest started task first" in `apps/desktop/tests/unit/turn-gate.spec.ts`, following the scenario "An older task's hand-off passes newer waiting starts".
- [x] 2.2 In `TurnGate`, add `ranks`, the task bookkeeping at the start of `walk()` (before its early return) that ranks tasks seen running or granted, and the sort key from design Decision 3. Rank a task when one of its starts is granted.
- [x] 2.3 Run the new test and the existing test "the gate counts running turns without an open question and grants held starts in order".

## 3. Task place and the idle grace

- [x] 3.1 Write the unit test "a task keeps its place until its whole tree has been idle for 30 seconds", following the scenario "Short gaps, open questions and queued messages keep the place, 30 idle seconds lose it".
- [x] 3.2 Add `TASK_IDLE_GRACE_MS = 30_000`, `idleSince` and the two rules from design Decision 4 to the task bookkeeping.

## 4. The load floor

- [x] 4.1 Add `loadFloor` to `TurnSlotSettings`, `DEFAULT_TURN_SLOT_SETTINGS` (1) and `validateTurnSlotSettings` in `apps/desktop/contracts/desktop-state.ts` (design Decision 7). Fix every place that type-checks against the full type.
- [x] 4.2 Write the unit test "under high load a held start still starts while fewer turns than the floor run", following the scenario "The floor starts the oldest task's held start first".
- [x] 4.3 Change the load check in `walk()` as design Decision 6 shows.
- [x] 4.4 Add thread X running to the unit test "high load holds scheduled runs, reviewers and babysitters only", as its scenario now says.

## 5. The setting in Settings and on disk

- [x] 5.1 Write the unit test "saved turn settings without the load floor load with the floor 1" in `apps/desktop/tests/unit/turn-gate.spec.ts`, using `decodePersistedUiState` as `apps/desktop/tests/unit/notification-preferences.spec.ts` does.
- [x] 5.2 Add `loadFloor` to `expectTurnSlotSettings` in `apps/desktop/electron/ipc/request-validation.ts`, and to the known keys and `toTurnSlotSettings` in `apps/desktop/electron/persistence/app-store-persistence.ts`.
- [x] 5.3 Write the e2e test "the load floor setting defaults to 1, refuses a bad value and survives a restart" in `apps/desktop/tests/core/turn-gate.spec.ts`, following its scenario and the existing test "the agent turns settings default, refuse a bad value and survive a restart". Before the restart, poll the state until `turnSlotSettings.loadFloor` is 2.
- [x] 5.4 Add the "Always allow at least" row and its strings (design Decision 7).

## 6. Existing e2e scenarios with a running turn

- [x] 6.1 "a busy machine pauses a scheduled run and a reviewer, then resumes them": feed the normal readings and check both paused threads while A's reply is still held, then release A and check A's reply.
- [x] 6.2 "archiving a paused scheduled run records no run": hold thread C's reply open before the high reading, release it in `finally`.
- [x] 6.3 "a parent shows its child's high-load pause": hold thread C's reply open before the high reading, release it in `finally`.

## 7. Checks

- [x] 7.1 Run every scenario's `Verified by` command in `specs/`.
- [x] 7.2 Run `pnpm check`.

## Review fix round 1

- [x] RF1.1 (rule 3: the check missed a failure the review bar covers, "unstarted tasks after started ones"). Only the test changes; `apps/desktop/electron/turn-gate/turn-gate.ts` stays as it is. In `apps/desktop/tests/unit/turn-gate.spec.ts`, test "waiting starts go to the oldest started task first" (keep the name):
  1. Add `parent.set("U1", "U");` next to the other `parent.set` lines.
  2. After the last line, `expect(gate.waitReason("M")).toBe("slot");`, append in this order:
     ```ts
     running.add("N");
     gate.update();
     // The user's own message starts U without asking the gate.
     running.add("U");
     gate.update();
     request("U1");
     await flush();
     expect(gate.waitReason("U1")).toBe("slot");

     running.delete("B1");
     gate.update();
     await flush();
     expect(granted).toEqual(["A11", "B1", "N"]);

     running.delete("N");
     gate.update();
     await flush();
     expect(granted).toEqual(["A11", "B1", "N", "U1"]);
     expect(gate.waitReason("M")).toBe("slot");
     ```
  3. Prove that the test now catches the defect: in `walk()` in `turn-gate.ts`, change the unranked bucket in `sortKey` from `1` to `0` (`: [0, firstOrder.get(task) ?? request.order, request.order]`). Run the scenario's `Verified by` command and see it fail on the last `toEqual` (it grants M, not U1). Put the `1` back and see it pass. Do not commit the mutation.
  4. Commit the test together with the spec edit in `specs/turn-slots/spec.md` (the new AND line in "An older task's hand-off passes newer waiting starts"), then push.
     Why it failed before: ranks and request `order` come from two separate counters. In the old test the unranked tasks N and M happened to have higher first-request numbers (2, 3) than the ranks of A and B (0, 1), so merging the two buckets kept the right order by chance. In the new step, U has rank 3 and M has first request 3, so the tie goes to M's lower request number and the mutant grants M.
