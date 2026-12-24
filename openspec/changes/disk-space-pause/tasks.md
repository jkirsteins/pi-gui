## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and test ids. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Levels and settings (Decisions 1, 2, 3, 8, 13)

- [x] 1.1 Write the tests "readings move the level between normal, low and critical with a 2 GB margin" and "saved turn settings without the disk fields load with the disk pause on" in the new file `apps/desktop/tests/unit/disk-space.spec.ts`. Run both `Verified by` commands and see them fail.
- [x] 1.2 Add the three settings to `TurnSlotSettings`, its defaults, `validateTurnSlotSettings`, `toTurnSlotSettings`, the strict decoder key list and `request-validation.ts` (Decision 8).
- [x] 1.3 Add `apps/desktop/electron/turn-gate/disk-monitor.ts` (Decisions 1 and 2) and `apps/desktop/contracts/disk-space.ts` (Decision 3). Wire the monitor in `app-store.ts`, `diskSampleMs` in `main.ts`, `diskSpace` in the state, and the `feedDiskFree` test hook (Decision 13).
- [x] 1.4 Run both `Verified by` commands and see them pass. Commit and push.

## 2. The turn gate and user messages (Decisions 4 and 5)

- [x] 2.1 Write the test "the low disk level holds low-priority starts and the critical level holds every start" in `apps/desktop/tests/unit/turn-gate.spec.ts`. See it fail.
- [x] 2.2 Add `setDiskLevel`, the `forced` flag and the two disk reasons to `TurnGate`, and wire the monitor to it (Decision 4).
- [x] 2.3 Queue a user message at the critical level in `app-store-composer.ts` (Decision 5).
- [x] 2.4 Run the `Verified by` command and the whole `turn-gate.spec.ts` unit file, and see them pass. Commit and push.

## 3. Stop and continue at the critical level (Decision 6)

- [x] 3.1 Write the test "a critical disk level stops every running tree and later continues only the trees it paused" in `apps/desktop/tests/unit/thread-pause.spec.ts`. See it fail.
- [x] 3.2 Add the tree cause, the saved `cause` field, `setDiskCritical`, `continueDiskTrees` and `DISK_NOTE` to the pause owner and store, and call `setDiskCritical` from the app store.
- [x] 3.3 Run the `Verified by` command and the whole `thread-pause.spec.ts` unit file, and see them pass. Commit and push.

## 4. Desktop display (Decisions 9 and 10)

- [x] 4.1 Write the tests "a full disk stops a running turn, holds new messages, and both go on when space returns", "low disk pauses a scheduled run and the banner shows in every view" and "the disk settings default, refuse a bad value and survive a restart" in the new file `apps/desktop/tests/core/disk-space.spec.ts`. Reuse the rig, held replies, `feedLoad`-style hook call and scheduled-task firing of `apps/desktop/tests/core/turn-gate.spec.ts`. See them fail.
- [x] 4.2 Add the chip texts, sidebar marks and titles, the disk-tree pause header, the Settings "Disk space" group and the banner (Decisions 8, 9 and 10). Add the new strings to `apps/desktop/src/i18n/messages/en.ts`.
- [x] 4.3 Run the three `Verified by` commands and see them pass. Commit and push after each one that passes.

## 5. The new thread wait (Decision 7)

- [x] 5.1 Write the test "a worktree start waits for disk space and goes on when space returns" in `apps/desktop/tests/core/disk-space.spec.ts`. See it fail.
- [x] 5.2 Add the `disk` step and `waitForDiskSpace` (Decision 7).
- [x] 5.3 Run the `Verified by` command and `apps/desktop/tests/core/new-thread-start.spec.ts`, and see them pass. Commit and push.

## 6. Failure summary on the desktop (Decision 12)

- [x] 6.1 Write the test "a failed worktree start shows the real error line above the raw error" in `apps/desktop/tests/core/new-thread-start.spec.ts`. See it fail.
- [x] 6.2 Add `apps/desktop/contracts/failure-summary.ts` and the summary and raw error in `thread-start-surface.tsx`, with styles.
- [x] 6.3 Run the `Verified by` command and the whole `new-thread-start.spec.ts` file, and see them pass. Commit and push.

## 7. The phone (Decision 11)

- [x] 7.1 Write the tests "the disk line goes to the phone first and clears" and "failed setup steps project their summary and their raw error" in `apps/desktop/tests/unit/phone-view.spec.ts`. See them fail.
- [x] 7.2 Put the disk line first in `projectLimits`. Add `ToolCall.error` to the protocol crate, regenerate its TS and Swift types, and project the failed step's label and raw error.
- [x] 7.3 Run both `Verified by` commands, `phone-view.spec.ts`, `phone-projection.spec.ts`, `node --test scripts/remote-protocol-types.test.mjs` and `cargo test --locked -p pi-remote-protocol`, and see them pass. Commit and push.
- [x] 7.4 Write `testFailedStepOpensTheFullError` in `apps/ios/PiUITests/DemoTests+Transcript.swift`. See it fail.
- [x] 7.5 Add `ToolRowView.detail` in the core, regenerate its view types, add the demo error, and make the failed row with a detail open the `failed-step-detail` sheet in `ToolGroupView.swift`.
- [x] 7.6 Run the `Verified by` command, `cargo test --locked -p pi-remote-core`, `pnpm check:ios`, and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testToolCallsFold`, and see them pass. Commit and push.

## 8. Close

- [x] 8.1 Run every `Verified by` command of both spec files once more, and the baseline checks of `docs/ci-baseline.md`.
- [x] 8.2 Look at the banner at the low and the critical level, and at a failed start, in screenshots from the e2e runs, in light and dark mode.
- [x] 8.3 Review the diff for unused code and duplicate paths, simplify, and rerun the affected checks. Commit and push.
