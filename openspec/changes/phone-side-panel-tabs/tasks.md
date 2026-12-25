## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install`.
- [x] 0.2 Read `design.md` first. It has the names, the file paths and the code shapes. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Desktop board function (Decision 1)

- [x] 1.1 Create `apps/desktop/contracts/workflow-board.ts`. Move `nodeState`, `NodeState`, `designApprovals` and `DesignApproval` into it from `apps/desktop/src/features/workflows/workflow-board.tsx`, unchanged. Add `BoardModelRow`, `BoardModelStep`, `BoardModelAttention`, `WorkflowBoardModel` and `workflowBoard` as Decision 1 says.
- [x] 1.2 Change `WorkflowBoard` in `workflow-board.tsx` to draw from `workflowBoard(...)`. Keep every element, test id and text. Keep the toggles, folds, hover, focus and `relatedTasks` in the component.
- [x] 1.3 Run `pnpm --dir apps/desktop run typecheck`, `pnpm check:architecture` and `node --test scripts/remote-protocol-types.test.mjs`.
- [x] 1.4 Run the existing board e2e tests, unchanged: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses|board steps|board summary and attention banner|merged rows fold inside an open step|board highlights related rows|highlight clears when its row's step collapses|one click approves every listed design and nothing else|step toggles belong to one workflow|the board shows in the workflow tab, not above the transcript"`. All must pass.

## 2. Protocol (Decision 3)

- [x] 2.1 Create `crates/pi-remote-protocol/tests/workflow_board.rs` with `the_board_round_trips_and_a_snapshot_without_it_is_unchanged` from `specs/remote-protocol/spec.md`. See it fail to build.
- [x] 2.2 Add the six types and the `workflow` fields to `envelope.rs`, export them from `lib.rs`, and fix every `StateSnapshot` and `StateChange` struct literal (`rg "StateSnapshot \{|StateChange \{" crates`). Regenerate the TypeScript and Swift types with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Add the README line. Run the scenario's `Verified by` command, then `cargo test -p pi-remote-protocol`.

## 3. Phone projection (Decisions 2 and 4)

- [x] 3.1 Add "the phone gets the workflow board as the desktop computes it, live" and "a large board is cut and every message still fits" to `apps/desktop/tests/unit/phone-view.spec.ts`, as `specs/desktop-remote-api/spec.md` says. Build the workflows in the tests with `WorkflowView` values and the leads' open cards in `sessionExtensionUiBySession`. See them fail.
- [x] 3.2 Add `projectWorkflow`, the constants and `BOARD_KINDS` to `phone-projection.ts`; the `workflow` diff to `phone-view.ts`; the follow-up rules to `snapshotMessages`; the board to `PhoneView.refresh()`. Run both `Verified by` commands, then `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts apps/desktop/tests/unit/phone-projection.spec.ts`.

## 4. Core (Decision 5)

- [x] 4.1 Create `crates/pi-remote-core/tests/workflow_board.rs` with `the_open_workflow_thread_shows_its_board_and_follows_changes` and `approve_designs_answers_each_listed_design_through_its_own_lead`. Change the assertions in `tests/intent.rs` as the modified scenarios in `specs/remote-client-core/spec.md` say. See them fail.
- [x] 4.2 Add the mirror fields and `refresh_workflow_blocks`, the view types and texts, the always-present intent, `Event::ApproveDesigns`, `PendingCommand.approval`, `approval_error` and `approve_designs`, and the `diagram_source` search. Run the five `Verified by` commands of `specs/remote-client-core/spec.md`.
- [x] 4.3 Change the demo as Decision 7 says. Run `cargo test -p pi-remote-core` and `node scripts/check-rust.mjs`.

## 5. iOS (Decision 6)

- [x] 5.1 Write the tests: reword and rename the three tests in `apps/ios/PiUITests/DemoTests+Intent.swift`, create `apps/ios/PiUITests/DemoTests+SidePanel.swift` with the three workflow tests, and change `LayoutTests.swift` to wait for `side-panel-button`, all as `specs/ios-app/spec.md` says.
- [x] 5.2 Change `ThreadScreen.swift`; create `SidePanelSheet.swift` and `WorkflowPane.swift`; turn `IntentSheet.swift` into `IntentPane.swift`. Run `node apps/ios/scripts/ios.mjs lint`.
- [x] 5.3 Run every `Verified by` command of `specs/ios-app/spec.md`. Then run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests` to check that the other demo tests still pass.
- [x] 5.4 Make `apps/ios/scripts/ios.mjs test` take the per-worktree lock and give its `simctl` calls time limits, replacing a simulator that does not answer, as Decision 8 says. Run `node --test apps/ios/scripts/ios.test.mjs`.
- [x] 5.5 Add the test `parallel test runs of one worktree take turns and a simulator that does not answer is replaced` to `apps/ios/scripts/ios.test.mjs`, and the `PI_IOS_TEST_LOCK` and `PI_IOS_SIMCTL_MS` overrides to `ios.mjs`, as Decision 8 and `specs/ios-app/spec.md` say. Run the scenario's `Verified by` command, then `node --test apps/ios/scripts/ios.test.mjs`. Commit the spec and design edits of this round with it.

## 6. Finish

- [x] 6.1 Run `pnpm format:check`, `pnpm lint` and `pnpm test:desktop-unit`. Review the diff for code nobody uses, duplicate paths and leftover names (`intent-button`, `IntentSheet`, `showsIntent`).
