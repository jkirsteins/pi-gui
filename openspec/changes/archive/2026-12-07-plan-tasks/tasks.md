## 1. Kind in the task state

- [ ] 1.1 Add `kind?: "plan"` to `TaskState` in `plugins/lifecycle/src/state.ts`, read only `"plan"` as Plan, and add `planPath(root)` built on `taskDir(root)`. Test first in `plugins/lifecycle/test/state.test.ts`: "a task's kind is saved and read back, and anything but plan reads as Spec".

## 2. Plan gate

- [ ] 2.1 In `plugins/lifecycle/src/gates.ts` add `planToBuild(root)`: fails only when the plan file is missing or blank (design.md decision 6). Tests first in `plugins/lifecycle/test/gates.test.ts`: the two `gates.test.ts` scenarios in `specs/plan-gates/spec.md`.

## 3. The extension

- [ ] 3.1 In `plugins/lifecycle/extensions/lifecycle.ts`: register `pi-gui-task-kind`; write `kind: "plan"` when a lead creates the task state and the flag is `plan`; add the Kind and Plan file lines to Task state and `kind <Kind>` to the first lifecycle message. Tests first in a new `plugins/lifecycle/test/lifecycle-task-kind.test.ts` (fake `pi` like `lifecycle-approval.test.ts`): its three scenarios in `specs/task-kind/spec.md`.
- [ ] 3.2 Branch `scriptGate` and `set_stage` on the kind: Plan build = `planToBuild` then the "Execute this plan" card with the whole plan as message, no gate model; Plan pr = `pushedState` only, no scope check; refuse `change` in a Plan task. Tests first in a new `plugins/lifecycle/test/lifecycle-plan-approval.test.ts`: its two scenarios in `specs/plan-gates/spec.md`. For the pr test push to a local bare remote (`git init --bare`, `git push -u`) and put a fake `gh` first on `PATH` that prints an open draft pull request, as `lifecycle-merge-card.test.ts` does.
- [ ] 3.3 Register `switch_task_kind` (design.md decision 7), both directions, queued with `set_stage`. Tests first in a new `plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts`: its eight scenarios in `specs/task-kind/spec.md`. The Plan -> Spec reach-build test uses a fake `openspec` first on `PATH` that exits 0, as `lifecycle-approval.test.ts` does.
- [ ] 3.4 Pass the kind to `editAllowed` in `plugins/lifecycle/src/guard.ts` and let the designer edit `planPath(root)` in a Plan task; name the plan file in the designer's refusal reason. Tests: `guard.test.ts` "in a Plan task the designer may edit the plan file and nothing else in the task folder" and `role-guard.test.ts` "a designer thread in a Plan task may write the plan file and is refused elsewhere". The existing designer tests must still pass.
- [ ] 3.5 Say in the `set_stage` `change` parameter description that it is for Spec tasks.

## 4. Prompts

- [ ] 4.1 Update `plugins/lifecycle/prompts/{always,lead,designer,implementer,reviewer,babysitter,backlog}.md` for both kinds (design.md decision 8, including the five designer points). Write the seven new tests in `plugins/lifecycle/test/prompts.test.ts` first, named as in `specs/role-instructions/spec.md`. Every existing test in `prompts.test.ts` must still pass. No em dashes.

## 5. Desktop

- [ ] 5.1 In `apps/desktop/electron/workspace/extension-flags.ts` keep `pi-gui-*` names out of `chosen`. Test in `apps/desktop/tests/unit/extension-flags.spec.ts`: "app-owned flags reach pi but are never remembered as workspace defaults".
- [ ] 5.2 Add `usesOpenSpec` to `WorkspaceRecord` (`apps/desktop/contracts/desktop-state.ts`), set in `buildWorkspaceRecords` (`apps/desktop/electron/application/app-store-utils.ts`). Update fixtures or tests that build `WorkspaceRecord` literals.
- [ ] 5.3 New pure helper `apps/desktop/src/features/threads/task-kind-choice.ts` with the rule of design.md decision 4. Test in a new `apps/desktop/tests/unit/task-kind-choice.spec.ts`: "the Spec and Plan choice needs a worktree, an OpenSpec project and the lifecycle".
- [ ] 5.4 Add the Spec / Plan buttons to `NewThreadComposerFooter` in `apps/desktop/src/features/threads/new-thread-view.tsx`, with state in `use-new-thread-controller.tsx` that resets to Spec on a new surface, a project change and after a start, and that adds the flag only when shown and Plan is pressed. Hide `pi-gui-*` flags in `ExtensionFlagsSelector` and `ExtensionFlagsBadge`.
- [ ] 5.5 Write `apps/desktop/tests/core/task-kind-chip.spec.ts` with the three tests named in `specs/new-thread-task-kind/spec.md`. Commit a scripted provider in the project (`.pi/extensions/`, as `merge-card.spec.ts` does) so each new worktree has it, and commit `openspec/config.yaml` in the OpenSpec project. Assert the lifecycle message in the visible thread, not task files on disk.

## 6. Close out

- [ ] 6.1 Run every "Verified by" command of the change, `pnpm check`, and the plugin's full suite (`cd plugins/lifecycle && node --test "test/**/*.test.ts"`); all pass.
