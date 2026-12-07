## 1. Kind in the task state

- [ ] 1.1 Add `kind?: "plan"` and `approvedPlan?: string` to `TaskState` in `plugins/lifecycle/src/state.ts`, read only `"plan"` as Plan, and add `planPath(root)` built on `taskDir(root)`. Test first in `plugins/lifecycle/test/state.test.ts`: "a task's kind is saved and read back, and anything but plan reads as Spec".

## 2. Plan file and plan gates

- [ ] 2.1 New `plugins/lifecycle/src/plan.ts`: parse the `## Checks` section of the plan file (checks with line numbers, non-check list items as failures, see design.md decision 6) and compute the whitespace-normalised fingerprint.
- [ ] 2.2 In `plugins/lifecycle/src/gates.ts` add `planToBuild(root, exec)` and `planBuildToPr(root, exec, approvedPlan?)` (design.md decision 7). Write the tests in `plugins/lifecycle/test/plan.test.ts` first, with the fake exec pattern of `gates.test.ts`: every `plan.test.ts` scenario in `specs/plan-gates/spec.md`.
- [ ] 2.3 In `plugins/lifecycle/src/gate-agent.ts` add the gate kinds `plan` and `plan-scope` with the checklists of decision 7. Test in `gate-agent.test.ts`: "the plan checklist asks for failing, unattended checks that cover the goal and never asks for a Spec".
- [ ] 2.4 In `plugins/lifecycle/src/ask.ts` add `planSummary` and `planTabs`. Test in `ask.test.ts`: "the plan approval shows the goal and every check, with the whole plan as its tab".

## 3. The extension

- [ ] 3.1 In `plugins/lifecycle/extensions/lifecycle.ts`: register `pi-gui-task-kind`; write `kind: "plan"` when a lead creates the task state and the flag is `plan`; add the Kind and Plan file lines to Task state and `kind <Kind>` to the first lifecycle message. Tests first in a new `plugins/lifecycle/test/lifecycle-task-kind.test.ts` (fake `pi` like `lifecycle-approval.test.ts`): the four `lifecycle-task-kind.test.ts` scenarios in `specs/task-kind/spec.md`.
- [ ] 3.2 Branch `scriptGate`, the build step (gate model, card, fingerprint) and the pr step (scope check) of `set_stage` on the kind; refuse `change` in a Plan task; drop `approvedPlan` when going back to discuss or design. Tests first in a new `plugins/lifecycle/test/lifecycle-plan-approval.test.ts`: its three scenarios in `specs/plan-gates/spec.md`. The pr test needs a pushed branch: push to a local bare remote (`git init --bare`, `git push -u`), and put a fake `gh` first on `PATH` that prints an open draft pull request, as `lifecycle-merge-card.test.ts` does for its fake `gh`.
- [ ] 3.3 Register `switch_task_kind` (design.md decision 5), both directions, queued with `set_stage`. Tests first in a new `plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts`: its ten scenarios in `specs/task-kind/spec.md`. The Plan -> Spec reach-build test uses a fake `openspec` first on `PATH` that exits 0, as `lifecycle-approval.test.ts` does.
- [ ] 3.4 Pass the kind to `editAllowed` in `plugins/lifecycle/src/guard.ts` and let the designer edit `planPath(root)` in a Plan task; update the designer refusal reason to name the plan file. Tests: `guard.test.ts` "in a Plan task the designer may edit the plan file and nothing else in the task folder" and `role-guard.test.ts` "a designer thread in a Plan task may write the plan file and is refused elsewhere". The two existing designer tests must still pass.
- [ ] 3.5 Update the `set_stage` `change` parameter description to say it is for Spec tasks.

## 4. Prompts

- [ ] 4.1 Update `plugins/lifecycle/prompts/{always,lead,designer,implementer,reviewer,babysitter,backlog}.md` for both kinds (design.md decision 8). Write the eight new tests in `plugins/lifecycle/test/prompts.test.ts` first, named as in `specs/role-instructions/spec.md`. Every existing test in `prompts.test.ts` must still pass. No em dashes.

## 5. Desktop

- [ ] 5.1 In `apps/desktop/electron/workspace/extension-flags.ts` keep `pi-gui-*` names out of `chosen`. Test in `apps/desktop/tests/unit/extension-flags.spec.ts`: "app-owned flags reach pi but are never remembered as workspace defaults".
- [ ] 5.2 Add `usesOpenSpec` to `WorkspaceRecord` (`apps/desktop/contracts/desktop-state.ts`), set in `buildWorkspaceRecords` (`apps/desktop/electron/application/app-store-utils.ts`). Update any fixtures or tests that build `WorkspaceRecord` literals.
- [ ] 5.3 New pure helper `apps/desktop/src/features/threads/task-kind-choice.ts` with the visibility rule of design.md decision 3. Test in a new `apps/desktop/tests/unit/task-kind-choice.spec.ts`: "the Spec and Plan choice needs a worktree, an OpenSpec project and the lifecycle".
- [ ] 5.4 Add the Spec / Plan buttons to `NewThreadComposerFooter` in `apps/desktop/src/features/threads/new-thread-view.tsx`, with state in `use-new-thread-controller.tsx` that resets to Spec on a new surface, a project change and after a start, and that adds the flag to `extensionFlags` only when shown and Plan is pressed. Hide `pi-gui-*` flags in `ExtensionFlagsSelector` and `ExtensionFlagsBadge`.
- [ ] 5.5 Write `apps/desktop/tests/core/task-kind-chip.spec.ts` with the three tests named in `specs/new-thread-task-kind/spec.md`. Use a scripted provider committed in the project (`.pi/extensions/`, as `merge-card.spec.ts` does) so it exists in each new worktree, and `openspec/config.yaml` committed in the OpenSpec project. Assert the lifecycle message text in the visible thread, not task files on disk.

## 6. Close out

- [ ] 6.1 Run every "Verified by" command of the change, `pnpm check`, and the plugin's full test suite (`cd plugins/lifecycle && node --test "test/**/*.test.ts"`); all pass.
