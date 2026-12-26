## 1. Leads of every outcome are archived

- [x] 1.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, rename the test "finished leads are archived with their workers, closed ones are not" to "finished leads of any outcome are archived with their workers". Expect all three leads and both workers archived, all three lead worktree folders removed, the workflow thread still selected, a workflow thread transcript item that starts with "Subtask TASK-1.4 (" and contains "ended without a merge: its lead closed it.", and after the second tick the rows TASK-1.2 "Done", TASK-1.3 "Done", TASK-1.4 "Failed". Run it and see it fail.
- [x] 1.2 Change `archiveFinishedLeads` in `apps/desktop/electron/workflows/app-store-workflows.ts` as in design Decision 1, and its doc comment. Run 1.1 and `apps/desktop/tests/unit/workflow-archive.spec.ts`.
- [x] 1.3 Change the line in `plugins/lifecycle/prompts/workflow-lead.md` as in Decision 1. Run the grep check of the scenario "The workflow lead instructions say every ending archives".

## 2. The archive tool reaches the whole tree

- [ ] 2.1 In `apps/desktop/tests/unit/archive-child-threads.spec.ts`: rename "a grandchild restored while the child opens keeps the child unarchived" to "a grandchild restored while the child opens is archived with the child" and expect writes grandchild then child; change the busy reason in "a workflow child with a busy thread in its tree is skipped whole"; add "a workflow thread archives a subtask lead and nothing outside its tree" as the scenario says. Extend the fixture so the workflow thread can be the caller and threads can have link children. Run them and see them fail.
- [ ] 2.2 Add `archiveOrderUnder` to `apps/desktop/contracts/archive-family.ts`, delete `workflowArchiveOrderOf`, and rename the host member, as in Decision 2. Update `apps/desktop/tests/unit/archive-family.spec.ts` if it uses the old name.
- [ ] 2.3 Add `ownTreeMember` and `archiveIdleTree`, delete `archiveIdleChild` and the "own unarchived child threads" check, and change the tool texts, as in Decision 3.
- [ ] 2.4 In `apps/desktop/tests/core/thread-hierarchy-archive.spec.ts`, change the expected refusal to "Only threads under this thread can be archived.". Run it, the whole `archive-child-threads.spec.ts` and `archive-family.spec.ts`.

## 3. Helpers are archived when their report lands

- [ ] 3.1 Write `apps/desktop/tests/unit/helper-auto-archive.spec.ts` with the test "a helper is archived once its report reaches its parent", over a fake host like the one in `archive-child-threads.spec.ts`. Feed `handleChildSessionEvent` with `transcriptItemAppended` events that carry `custom` items with `threadMessage {kind: "run-ended", senderWorkspaceId, senderSessionId, project, status}`. Wait for the archive calls to settle before each check. Run it and see it fail.
- [ ] 3.2 Implement Decision 4 in `apps/desktop/electron/orchestration/app-store-orchestration.ts` and the new `create_child_thread` guideline in `apps/desktop/electron/orchestration/orchestration-runtime.ts`. Run 3.1.
- [ ] 3.3 Run every core spec listed in design Decision 5, and every other core spec that calls `create_child_thread`. Where a test breaks because its child is now a helper that gets archived, add a role header to that child's prompt. Change no scenario text.

## 4. Close

- [ ] 4.1 Run `pnpm --filter @pi-gui/desktop run typecheck` (or the repo's baseline typecheck from `docs/ci-baseline.md`) and the unit tests named in the scenarios.
