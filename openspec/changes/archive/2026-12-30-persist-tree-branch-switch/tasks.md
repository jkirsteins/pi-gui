## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push.
- [x] 0.2 Read `design.md`. Use its names and file paths. Run `pnpm install` if the worktree has no `node_modules`.
- [x] 0.3 In `apps/desktop/package.json`, add `test:core:tree-branch-switch`, `test:core:tree-command` and `test:core:remote-api` next to `test:core:task-pills`, in the same form (`pnpm build && node scripts/run-core-spec.mjs <spec>`). Keep a script that already exists.

## 1. Save the switch (Decisions 1 and 2)

- [x] 1.1 Write `packages/pi-sdk-driver/test/branch-switch.test.mts` with the driver scenario. Use the real supervisor with a temporary agent folder, as `context-edit-transcript.test.mts` does. See it fail.
- [x] 1.2 Add `saveBranchSwitch` and `chosenLeafId` to `packages/pi-sdk-driver/src/session-supervisor.ts`. Call them from `navigateSessionTree`, from the extension's `navigateTree` and from `getSessionTree`. See the test pass.
- [x] 1.3 Write `apps/desktop/tests/core/tree-branch-switch.spec.ts` with the two desktop scenarios. Use `startStopWorkRig`, `timeUntil` and `rig.server.requests`. For the time, switch back and forth 4 times and compare the median with 150 ms, because one slow frame on a busy machine is not a defect.
- [x] 1.4 On the final code, after section 2, run the existing tree tests 10 times in a row. Report both results, with the cause of each failure.
  - The test that switches branches must pass 10 of 10: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-command --grep "opens /tree from the composer" --repeat-each=10`
  - The whole `tree-command.spec.ts`: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-command --repeat-each=10`

## 2. Smaller scope (Decision 3)

Pull request #324 at `508012422` also updates the open thread after an extension's switch. Take that part out with new commits. Do not rewrite history.

- [x] 2.1 Add the phone scenario to `apps/desktop/tests/core/remote-api.spec.ts`. Apply the received changes to the first snapshot and compare the result.
- [x] 2.2 Set these files back to their text at `a439dacc5`, the commit of `jk` that this branch has merged: `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/conversation/app-store-timeline.ts`, `packages/session-driver/src/types.ts`. This removes `applySwitchedBranch`, `transcript` and `switchedAt`.
- [x] 2.3 Delete `packages/pi-sdk-driver/src/tree-switch-extension.ts`, `packages/pi-sdk-driver/test/branch-switch-order.test.mts`, `packages/pi-sdk-driver/test/branch-switch-reply.test.mts` and `apps/desktop/tests/unit/switched-branch.spec.ts`. None of these tests checks that a switch is saved.
- [x] 2.4 In `packages/pi-sdk-driver/src/session-supervisor.ts`:
  - remove `sendSwitchedBranch`, `liveTranscript`, the hidden extension, `treeSwitchFirst` and their imports. `getTranscript`, `extensionsOverride` and the return type of `sessionUpdatedEvent` go back to their text at `a439dacc5`;
  - the extension's `navigateTree` calls pi, then `saveBranchSwitch` when the switch was not cancelled, then `syncRecordAfterSessionMutation(record, { emitUpdate: true })` as at `a439dacc5`;
  - keep `saveBranchSwitch`, `chosenLeafId` and their other calls.
- [x] 2.5 Check with `git diff a439dacc5 -- packages/*/src apps/desktop/electron` that only `session-supervisor.ts` differs, by about 24 lines.
- [x] 2.6 In `apps/desktop/tests/core/tree-branch-switch.spec.ts`, delete "An extension switches the branch and sends a message" and the `send` argument of `/jump`. Let `/jump` call `ctx.ui.notify("Jump done", "info")` after the switch. Rewrite "A switch by an extension survives a restart": run `/jump`, wait for "Jump done" and for an idle thread, call `triggerWindowActivation`, check the branch, restart, check the branch, send "three", and check the model input. See it fail without the `saveBranchSwitch` call in the extension's `navigateTree`.
- [x] 2.7 Update the title and the description of pull request #324 to this scope, with the known gap.

## 3. Finish

- [x] 3.1 On the final code, run `external-change-sync.spec.ts`, `transcript-staleness.spec.ts`, `remote-api.spec.ts` and `pnpm --filter @pi-gui/pi-sdk-driver test`. In `remote-api.spec.ts`, "a phone archives a thread with the thread it started" also fails on `jk` at `8bb96e4e3` (TASK-364). The other tests must pass.
- [x] 3.2 On the final code, run lint and typecheck. Check that no count in `scripts/client-core-ratchet.json` goes up.

## Scenario checks

### thread-branch-switch

#### A branch switch is saved and shown

- The chosen branch shows at once and stays after a thread switch: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-branch-switch --grep "The chosen branch shows at once and stays after a thread switch"`
- The chosen branch survives a restart: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-branch-switch --grep "The chosen branch survives a restart"`
- A thread reopens at the chosen point for each kind of switch: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "A thread reopens at the chosen point for each kind of switch" packages/pi-sdk-driver/test/branch-switch.test.mts'`

#### A switch by an extension is saved

- A switch by an extension survives a restart: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-branch-switch --grep "A switch by an extension survives a restart"`

#### The phone shows the switched branch

- A phone with the thread open drops the old branch: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:remote-api --grep "A phone with the thread open drops the old branch"`
