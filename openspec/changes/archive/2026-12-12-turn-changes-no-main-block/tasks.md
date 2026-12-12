## 1. get-turn-changes reads the live workspace list

- [x] 1.1 Create `apps/desktop/tests/core/turn-changes-main-block.spec.ts` with the test "a 50-file turn blocks main for less than 20 ms". Copy the scripted provider and the setup of `turn-changes-card.spec.ts` (agent settings, `initGitRepo`, `lifecycle.setup declined`, `writeProjectExtension`, `commitAllInGitRepo`). Change `FILES` to `Array.from({ length: 50 }, (_, index) => "file-" + index + ".txt")`.
- [x] 1.2 Before launch, write 500 child files to `<userDataDir>/orchestration-children/seed-child-<i>.json`. Each file is `{ version: 1, child }`. `child` has `id: "seed-child-<i>"`, `parentWorkspaceId` and `childWorkspaceId` set to the workspace path, `parentSessionId: "seed-parent"`, `childSessionId: "seed-session-<i>"`, `title: "Seed child <i>"`, `goal: "seed goal"`, `status: "complete"`, `latestTranscript: "fixture"`, `transcript: []`, `createdAt` and `updatedAt` `"2026-01-01T00:00:00.000Z"`, and 80 `evidence` records. Each evidence record is `{ id: "command:seed-child-<i>-<e>", childThreadId: "seed-child-<i>", kind: "command", source: "command", status: "passed", title: "Command or tool run", detail: "Sent message to thread <e>" + 200 spaces, toolName: "send_message_to_thread", command: "git status", parentSessionId: "seed-parent", childSessionId: "seed-session-<i>", createdAt: "2026-01-01T00:00:00.000Z" }`.
- [x] 1.3 Launch with `launchDesktop(userDataDir, { agentDir, initialWorkspaces: [workspacePath], scrubProviderEnv: true, testMode: "background", envOverrides: { PI_GUI_LAG_PROBE: "1", PI_APP_TEST_LAG_PROBE_INTERVAL_MS: "250" } })`. After `waitForWorkspaceByPath`, assert `(await getDesktopState(window)).orchestrationChildren.length` is 500, so the seed cannot silently stop working.
- [x] 1.4 Start a thread with the prompt "edit files". Wait until the assistant text "Edited the files" is visible and the `turn-changes` card contains "Edited 50 files". Take `finishedAt = Date.now()`. Poll `readRecordings(userDataDir)` (from `tests/helpers/lag-probe-records.ts`) until a main `summary` record has `at > finishedAt + 500`. Sum `sections["ipc:pi-gui:get-turn-changes"].calls` and `.total` over all main summary records. Assert calls > 0 and total < 20.
- [x] 1.5 Run the scenario's command. Confirm it fails on current code (design spike C measured about 145 ms).
- [x] 1.6 In `apps/desktop/electron/main.ts`, in the options of `new ReviewOwner(...)`, change `validateTask` and `isTaskCheckout` from `store.snapshot().workspaces.some(...)` to `store.getWorkspaceRecords().some(...)`. Keep both predicates as they are.
- [x] 1.7 Run the scenario's command again. It passes.
- [x] 1.8 Run the command of the scenario "The changes card and the task summary show the same data as before". All tests pass.

## 2. Turn summaries run at most 4 git processes at a time

- [x] 2.1 Add the test "50 uncached turns run at most 4 git processes at a time" to `apps/desktop/tests/unit/review-owner.spec.ts`. Skip it on `win32`. Use `fixture()`. Take `beforeTreeOid` from `rev-parse HEAD^{tree}`, then `git add example.txt` and take `afterTreeOid` from `git write-tree`. Build 50 turns with `checkpointId: "turn-<i>"`, `checkoutId: "checkout"`, `repositoryPath: checkoutPath`, both tree ids, `capturedAt`, complete `coverage` and `entryIds: ["entry-<i>"]`. Create a `ReviewOwner` with `{ ...options, checkpoints: { listTurns: async () => turns, resolve: async () => ({ state: "unavailable", code: "unused", message: "unused" }) } }`.
- [x] 2.2 In the same test, write an executable `git` wrapper (mode 0o755) into a temporary folder:
  ```sh
  #!/bin/sh
  mkdir "$PI_TEST_GIT_RUNS/$$"
  ls "$PI_TEST_GIT_RUNS" | wc -l >> "$PI_TEST_GIT_PEAKS"
  sleep 0.05
  "$PI_TEST_REAL_GIT" "$@"
  code=$?
  rmdir "$PI_TEST_GIT_RUNS/$$"
  exit $code
  ```
  Find the real git with `sh -c "command -v git"`. Save `process.env`, prepend the wrapper folder to `PATH`, set `PI_TEST_GIT_RUNS`, `PI_TEST_GIT_PEAKS` and `PI_TEST_REAL_GIT`, call `getTurnChanges({ target: firstTask })`, and restore `process.env` in `finally`. Assert the result is available with 50 turns, the peaks file has 50 lines, and the largest number in it is at most 4.
- [x] 2.3 Run the scenario's command. Confirm it fails on current code (design spike E measured a peak of 50).
- [x] 2.4 In `apps/desktop/electron/workbench/review-owner.ts`, add `const MAX_TURN_SUMMARY_GIT_RUNS = 4;`, the fields `private turnSummaryRuns = 0;` and `private readonly turnSummaryQueue: (() => void)[] = [];`, and the method `private async limitTurnSummary<T>(run: () => Promise<T>): Promise<T>`. When `turnSummaryRuns` is below the limit, increment it and run. Otherwise await a promise whose resolver is pushed to `turnSummaryQueue`; the slot passes to it without changing the counter. In `finally`, shift the next resolver and call it, or decrement `turnSummaryRuns` when the queue is empty.
- [x] 2.5 In `turnChangedFiles`, wrap the `summarizeGitTreeChanges(...)` call in `this.limitTurnSummary(() => ...)`. Keep the cache, the `catch` that deletes a failed entry, and the eviction loop as they are.
- [x] 2.6 Run the scenario's command again. It passes. Run all of `apps/desktop/tests/unit/review-owner.spec.ts`. All tests pass.

## 3. Finish

- [x] 3.1 Run the commands of all three scenarios. All pass.
- [x] 3.2 Run `pnpm check`. It passes.

## Review fix round 1

Both findings only tighten test assertions. No scenario text and no `Verified by` command changes.

- [x] R1.1 Scenario 1 must prove the seed kept its evidence. In `apps/desktop/tests/core/turn-changes-main-block.spec.ts`, in the test "a 50-file turn blocks main for less than 20 ms", replace the line `expect((await getDesktopState(window)).orchestrationChildren.length).toBe(CHILDREN);` with:
  ```ts
  const loaded = (await getDesktopState(window)).orchestrationChildren;
  expect(loaded).toHaveLength(CHILDREN);
  expect(loaded.map((child) => child.evidence.length)).toEqual(Array(CHILDREN).fill(EVIDENCE));
  ```
  `CHILDREN` (500) and `EVIDENCE` (80) are the existing constants at the top of the file. Why: a loader that drops the seeded evidence still loads 500 children. The state copy then gets cheap, and the old code passes. The reviewer showed this. The new line fails in that case. Checked in a scratch build: `getDesktopState(...).orchestrationChildren` holds 80 evidence records for each of the 500 children, and the test still fails on the old lookup (140 ms).
- [x] R1.2 Scenario 3 must prove each input turn got its own summary. In `apps/desktop/tests/unit/review-owner.spec.ts`, in the test "50 uncached turns run at most 4 git processes at a time", replace `expect(result.state === "available" && result.turns.length).toBe(50);` with:
  ```ts
  expect(result).toEqual({
    state: "available",
    turns: turns.map((turn) => ({
      checkpointId: turn.checkpointId,
      checkoutId: "checkout",
      entryIds: turn.entryIds,
      files: [{ path: "example.txt", lines: { added: 1, removed: 1 } }],
    })),
  });
  ```
  The order is the input order, because `getTurnChanges` keeps the order of `listTurns`. Why: an owner that does all 50 reads but returns 50 copies of the first summary passes the length check. Checked in a scratch build: the new assertion passes with the limiter, and it fails when the owner returns 50 copies of the first summary.
- [x] R1.3 Run the `Verified by` commands of scenarios 1 and 3. Both pass. Run all of `apps/desktop/tests/unit/review-owner.spec.ts`. All tests pass. Commit and push.
