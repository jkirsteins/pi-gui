## 1. The record and the plugin's rule

- [x] 1.1 Update `plugins/lifecycle/test/lifecycle-lead-model.test.ts` first: the fake pi's event bus answers `pi-gui:decision-policy` with `picks` that a test can change between messages. Replace the picked flags with it, and check that the plugin registers neither flag. See the changed tests fail.
- [x] 1.2 Add `picks` to `DecisionPolicy` and `decisionPolicyOf`, and to `Policy` and `askPolicy` in `plugins/lifecycle/src/decisions.ts` (design decision 2).
- [x] 1.3 Use the picks in `applyLeadModel` and the `propose_epic_plan` branch. Remove the two flag registrations.
- [x] 1.4 Make `resolveExtensionFlags` always accept the two flags. Add `picksOf` and `withoutPicks`, and use `withoutPicks` at the three places that give flags to pi (design decision 1).

## 2. Picks and Default in a running thread

- [x] 2.1 Write the "each way to pick" test and the "thread from before this change" test in `apps/desktop/tests/unit/thread-picks.spec.ts`. The second one reads a fixed `ui-state.json` text, not one the new code wrote. Then add `recordPick` and `changeSessionThinking`, and record each pick after the driver accepts it (design decision 3).
- [x] 2.2 Write `apps/desktop/tests/unit/thread-default.spec.ts`. Then add `electron/orchestration/thread-default.ts` (design decision 4). The test also covers the fallback model and the refused default, with a fake driver, for task 2.3.
- [x] 2.3 Add the IPC call `setSessionDefault` in the contract, the preload, the registration and the conversation owner.

## 3. The pickers

- [ ] 3.1 Write `apps/desktop/tests/core/picker-default.spec.ts` and see it fail. The command palette pick starts from Default, so the test fails when the palette pick is not recorded.
- [ ] 3.2 Add the Default line and button text to `ModelSelector`, and wire them in the composer, the read-only box and New thread (design decision 5).
- [ ] 3.3 Carry "is Default" in the held values of `use-app-actions.ts`, `use-slash-menu.tsx` and `pending-values.ts`.
- [ ] 3.4 Write the restart test in `apps/desktop/tests/core/epic-workflow.spec.ts`. The scripted model needs `reasoning: true`, else pi turns each effort into `off`.

## 4. Existing tests that read a default value on a button

- [ ] 4.1 Change these tests in `apps/desktop/tests/core/` to expect `Default` before a pick, and run each file: `model-picker-billing`, `remaining-responsive-actions`, `sidebar-model-mark`, `model-change-keeps-draft`, `model-scope-toggle`, `workbench-tabs`. Where a test checks which default model is used, read it from the Default line of a running thread or from the app state, so the check is not lost.
- [ ] 4.2 Run these files, which use the picker but should not change: `new-thread-composer`, `new-thread-notice-slot`, `claude-bridge-models`, `enabled-model-globs`, `task-pills`, `new-thread-process`, and the unit tests `picker-flags` and `phone-start`.

## 5. Finish

- [ ] 5.1 Run `pnpm --dir apps/desktop run typecheck` and the check of every scenario in this change.
- [ ] 5.2 Take a screenshot of the open model list and the open effort list, on New thread and in a running thread, for the pull request.
