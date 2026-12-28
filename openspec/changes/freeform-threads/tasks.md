## 1. The Freeform mark and the plugin (design decisions 1 and 2)

- [x] 1.1 Add `freeform?: boolean` to the harness in `plugins/lifecycle/test/support/harness.ts`; it writes `pi-gui-freeform` in the worktree's git folder. Write "a Freeform worktree and the primary checkout run with no lifecycle, also after a restart" in `plugins/lifecycle/test/freeform.test.ts` and see it fail.
- [x] 1.2 Add `plugins/lifecycle/src/freeform.ts` with `FREEFORM_MARK`, `isFreeform(root)` and `markFreeform(root)`. Add `&& !isFreeform(checkout.root)` to `active` in `locate`. Delete the `passive` branch and `prompts/passive.md`.

## 2. Plan out of the plugin (design decision 7)

- [x] 2.1 Update the tests of the modified scenarios in `lead-decisions.test.ts`, `guard.test.ts`, `role-guard.test.ts`, `gates.test.ts`, `lifecycle-helpers.test.ts`, `lifecycle-role-recovery.test.ts` and `understanding.test.ts` (new test names as in the deltas). Write "the prompts know one kind of task and no Plan" in `prompts.test.ts` and update its modified prompt tests. See the new and changed ones fail.
- [x] 2.2 Delete `lifecycle-switch-task-kind.test.ts`, `lifecycle-task-kind.test.ts`, `lifecycle-plan-approval.test.ts` and the Plan tests in `gates.test.ts`, `guard.test.ts`, `role-guard.test.ts`, `lifecycle-amend.test.ts`, `state.test.ts` and `prompts.test.ts`. Remove `flag` and `plan` from the harness.
- [x] 2.3 Write "a saved Plan task loads as a normal task" in `plugins/lifecycle/test/state.test.ts` and see it fail. It writes the raw `state.json` with `kind: "plan"`, reads it with `readState`, and runs a lead thread on it through the harness.
- [x] 2.4 Remove from the plugin: `TASK_KIND_FLAG`, `TaskState.kind`, `kindLabel`, the kind in the lifecycle message and Task state, `planPath`, `planToBuild`, the plan approval card, the plan amendment path, `editAllowed`'s `kind`, `switch_task_kind`, the `task_kind` decision type, and `progress.ts`'s Plan test.
- [x] 2.5 Write "the lifecycle section binds only Lifecycle tasks" in `plugins/lifecycle/test/lifecycle-setup.test.ts` and see it fail. Change `LIFECYCLE_SECTION` in `src/setup.ts` to the text in design.md, "Decisions the user made during design".
- [x] 2.6 Remove every Plan line from the prompts named in design decision 7. Drop "In a Spec task" qualifiers. Remove both lines of the "judged by eye" rule and the side-remark parenthesis.

## 3. The app rule (design decision 3)

- [x] 3.1 Write "threads of a Freeform worktree, and of every worktree while the lifecycle is off, are normal threads" in `apps/desktop/tests/unit/freeform-threads.spec.ts` and see it fail.
- [x] 3.2 Add `freeform?: true` to `WorkspaceRecord`, the `lifecycleOn` argument and the `isFreeform` read to `buildWorkspaceRecords`, and `freeform !== true` to `isTaskWorkspace`. Switch `isTaskCheckout` in `main.ts` and `deriveTaskSummary` to `isTaskWorkspace`.
- [x] 3.3 Change `childThreadLinksOf`'s `roleOf` to take the child. Pass a `roleOf` that gives a role only in a task workspace, and recompute the links when the records are rebuilt.

## 4. New thread and start_thread (design decisions 4 and 5)

- [ ] 4.1 Write "the Lifecycle and Freeform choice needs a worktree, an OpenSpec project and the lifecycle" in `apps/desktop/tests/unit/process-choice.spec.ts`. Write the two scenarios of `apps/desktop/tests/core/new-thread-process.spec.ts`, and move "New thread starts on Spec again when the app returns to it after archiving a finished task" there as a Lifecycle test. Write "start_thread starts a Lifecycle thread by default and a Freeform thread when asked" in `start-thread-tool.spec.ts`. Change the app-owned flags unit test to `pi-gui-started-by`. See them fail.
- [ ] 4.2 Replace `TaskKind` and `showsTaskKindChoice` with `showsProcessChoice`, and `plan` with `freeform` in `newThreadStartInput` and `StartThreadInput`. Draw "Lifecycle" and "Freeform" in the New thread view.
- [ ] 4.3 Call `markFreeform` in `createThreadSession` for a Freeform Worktree start, before the session. Pass `freeform` through `startWorktreeThread` and the store's `startThread`.
- [ ] 4.4 Replace `kind` with `process` on `start_thread` (parameters, description, validation, bridge types, `startThreadToolResult`). Update "a thread that start_thread started keeps its app flags after a restart".
- [ ] 4.5 Delete `taskKindFlag`, `TASK_KIND_FLAG`, `task-kind-chip.spec.ts` and `task-kind-choice.spec.ts`.

## 5. Decisions and saved data (design decision 7)

- [ ] 5.1 Update "a thread follows the project default until the user pins a type" in `lead-decision-settings.spec.ts`, the two `lead-decisions.spec.ts` core tests, and write "a thread's saved Plan flag is dropped on read" in `persisted-data.spec.ts`. Change the thread flag in "app-owned flags saved in workspace defaults are dropped on read, but kept for a thread" to `pi-gui-parent-session`. See them fail.
- [ ] 5.2 Remove `task_kind` from `DECISION_TYPES`, its label, subtitle and default. Change the `design` and `amendment` subtitles. Drop `pi-gui-task-kind` from saved thread flags in `decodePersistedUiState`.

## 6. Phone (design decision 6)

- [ ] 6.1 Update `crates/pi-remote-protocol/tests/new_thread.rs` for both modified scenarios, and the `pi-remote-core` `new_thread` tests. See them fail.
- [ ] 6.2 Change `StartKind` and `Project` in `envelope.rs`. Regenerate the types with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Change `NewThreadProjectView` and `start_thread` in `pi-remote-core`.
- [ ] 6.3 Update the `phone-start.spec.ts`, `phone-projection.spec.ts` and `phone-decisions.spec.ts` tests and see them fail. Change `expectPhoneStartThread`, `handlePhoneStart` and `projectThreads`.
- [ ] 6.4 Replace the Kind picker in `apps/ios/Pi/Views/NewThreadSheet.swift` with a "Process" picker: "Lifecycle" and "Freeform".

## 7. Finish

- [ ] 7.1 Run every scenario command of this change, `pnpm --dir apps/desktop run typecheck`, `cargo test -p pi-remote-protocol -p pi-remote-core` and `pnpm check`.
- [ ] 7.2 Search the repository for `pi-gui-task-kind`, `switch_task_kind`, `task_kind`, `offers_task_kind`, `StartKind::Plan`, `Plan task` and `passive`. Leave only the intended hits: the protocol's `DecisionType::TaskKind`, the saved-flag drop, and the "no such row" checks.
