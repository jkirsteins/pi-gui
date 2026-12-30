## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push.
- [x] 0.2 Read `design.md`. Use its names and file paths. Run `pnpm install` if the worktree has no `node_modules`.
- [x] 0.3 In `apps/desktop/package.json`, add `test:core:tree-branch-switch`, `test:core:tree-command` and `test:core:remote-api` next to `test:core:task-pills`, in the same form (`pnpm build && node scripts/run-core-spec.mjs <spec>`). Keep a script that already exists.

## 1. Save the switch (Decisions 1 and 2)

- [x] 1.1 Write `packages/pi-sdk-driver/test/branch-switch.test.mts` with the driver scenario. Use the real supervisor with a temporary agent folder, as `context-edit-transcript.test.mts` does. See it fail.
- [x] 1.2 Add `saveBranchSwitch` and `chosenLeafId` to `packages/pi-sdk-driver/src/session-supervisor.ts`. Call them from `navigateSessionTree`, from the extension's `navigateTree` and from `getSessionTree`. See the test pass.
- [x] 1.3 Write `apps/desktop/tests/core/tree-branch-switch.spec.ts` with the two desktop scenarios. Use `startStopWorkRig`, `timeUntil` and `rig.server.requests`. For the time, switch back and forth 4 times and compare the median with 150 ms, because one slow frame on a busy machine is not a defect.
- [x] 1.4 Run the existing tree tests 10 times in a row. Report both results, with the cause of each failure.
  - The test that switches branches must pass 10 of 10: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-command --grep "opens /tree from the composer" --repeat-each=10`
  - The whole `tree-command.spec.ts`: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-command --repeat-each=10`

## 2. Extension and phone (Decisions 3 and 4)

- [x] 2.1 Add both extension scenarios to `tree-branch-switch.spec.ts`. See them fail on the old branch on screen.
- [x] 2.2 Add `transcript` to `SessionUpdatedEvent`, send it from the extension's `navigateTree`, and use it in `handleSessionEvent` in `apps/desktop/electron/application/app-store.ts`.
- [x] 2.3 Add the phone scenario to `apps/desktop/tests/core/remote-api.spec.ts`. Apply the received changes to the first snapshot and compare the result.

## 3. Finish

- [x] 3.1 Run `external-change-sync.spec.ts`, `transcript-staleness.spec.ts` and `pnpm --filter @pi-gui/pi-sdk-driver test`.
- [x] 3.2 Run lint and typecheck. Check that no count in `scripts/client-core-ratchet.json` goes up.

## Scenario checks

### thread-branch-switch

#### A branch switch is saved and shown

- The chosen branch shows at once and stays after a thread switch: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-branch-switch --grep "The chosen branch shows at once and stays after a thread switch"`
- The chosen branch survives a restart: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-branch-switch --grep "The chosen branch survives a restart"`
- A thread reopens at the chosen point for each kind of switch: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "A thread reopens at the chosen point for each kind of switch" packages/pi-sdk-driver/test/branch-switch.test.mts'`

#### A switch by an extension is saved and shown

- An extension switches the branch and sends a message: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-branch-switch --grep "An extension switches the branch and sends a message"`
- A switch by an extension survives a restart: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:tree-branch-switch --grep "A switch by an extension survives a restart"`

#### The phone shows the switched branch

- A phone with the thread open drops the old branch: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/desktop run test:core:remote-api --grep "A phone with the thread open drops the old branch"`
