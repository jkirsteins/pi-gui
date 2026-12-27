## 1. Leads of every outcome are archived

- [x] 1.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, rename the test "finished leads are archived with their workers, closed ones are not" to "finished leads of any outcome are archived with their workers". Expect all three leads and both workers archived, all three lead worktree folders removed, the workflow thread still selected, a workflow thread transcript item that starts with "Subtask TASK-1.4 (" and contains "ended without a merge: its lead closed it.", and after the second tick the rows TASK-1.2 "Done", TASK-1.3 "Done", TASK-1.4 "Failed". Run it and see it fail.
- [x] 1.2 Change `archiveFinishedLeads` in `apps/desktop/electron/workflows/app-store-workflows.ts` as in design Decision 1, and its doc comment. Run 1.1 and `apps/desktop/tests/unit/workflow-archive.spec.ts`.
- [x] 1.3 Change the line in `plugins/lifecycle/prompts/workflow-lead.md` as in Decision 1. Run the grep check of the scenario "The workflow lead instructions say every ending archives".

## 2. The archive tool reaches the whole tree

- [x] 2.1 In `apps/desktop/tests/unit/archive-child-threads.spec.ts`: rename "a grandchild restored while the child opens keeps the child unarchived" to "a grandchild restored while the child opens is archived with the child" and expect writes grandchild then child; change the busy reason in "a workflow child with a busy thread in its tree is skipped whole"; add "a workflow thread archives a subtask lead and nothing outside its tree" as the scenario says. Extend the fixture so the workflow thread can be the caller and threads can have link children. Run them and see them fail.
- [x] 2.2 Add `archiveOrderUnder` to `apps/desktop/contracts/archive-family.ts`, delete `workflowArchiveOrderOf`, and rename the host member, as in Decision 2. Update `apps/desktop/tests/unit/archive-family.spec.ts` if it uses the old name.
- [x] 2.3 Add `ownTreeMember` and `archiveIdleTree`, delete `archiveIdleChild` and the "own unarchived child threads" check, and change the tool texts, as in Decision 3.
- [x] 2.4 In `apps/desktop/tests/core/thread-hierarchy-archive.spec.ts`, change the expected refusal to "Only threads under this thread can be archived.". Run it, the whole `archive-child-threads.spec.ts` and `archive-family.spec.ts`.

## 3. Helpers are archived when their report lands

- [x] 3.1 Write `apps/desktop/tests/unit/helper-auto-archive.spec.ts` with the test "a helper is archived once its report reaches its parent", over a fake host like the one in `archive-child-threads.spec.ts`. Feed `handleChildSessionEvent` with `transcriptItemAppended` events that carry `custom` items with `threadMessage {kind: "run-ended", senderWorkspaceId, senderSessionId, project, status}`. Wait for the archive calls to settle before each check. Run it and see it fail.
- [x] 3.2 Implement Decision 4 in `apps/desktop/electron/orchestration/app-store-orchestration.ts` and the new `create_child_thread` guideline in `apps/desktop/electron/orchestration/orchestration-runtime.ts`. Run 3.1.
- [x] 3.3 Run every core spec listed in design Decision 5, and every other core spec that calls `create_child_thread`. Where a test breaks because its child is now a helper that gets archived, add a role header to that child's prompt. Change no scenario text.

## 4. Close

- [x] 4.1 Run `pnpm --filter @pi-gui/desktop run typecheck` (or the repo's baseline typecheck from `docs/ci-baseline.md`) and the unit tests named in the scenarios.

## Review fix round 1

- [x] R1.1 (finding 1, accepted under rule 2: a busy parent can get an older report while the helper's newer report is still queued or still being delivered; the helper is then archived before its latest report reaches the parent, which breaks the requirement "A helper is archived once its report reaches its parent" and the confirmed rule "not before the report lands"). Archive a helper only on the landing of its newest notice.
  - In `apps/desktop/electron/orchestration/app-store-orchestration.ts`, add a module-level `const newestNoticeIds = new Map<string, string>();` next to `noticeDeliveries`, with the doc comment "The thread message id of the newest run-ended notice the app started to deliver, by child record id. In memory only."
  - In `deliverChildNotice`, create the thread message id once, `const threadMessageId = randomUUID();`, right after `setNoticeDue(store, child.id, undefined);` and before `await store.persistUiState();`, and call `newestNoticeIds.set(child.id, threadMessageId);` on the same line group, with no await in between. Pass `id: threadMessageId` in the `threadMessage` given to `deliverBackgroundInstruction` (instead of the inline `randomUUID()`).
  - Change the signature to `archiveHelper(store, helper, landedNoticeId: string)`. In `handleChildSessionEvent`, pass `sender.id` (the landed `threadMessage.id`).
  - In `archiveHelper`, after the `noticeDue` check and before the session checks, return without archiving when either holds:
    1. `newestNoticeIds.get(child.id)` is set and is not `landedNoticeId`;
    2. `store.getQueuedComposerMessages(parentSessionRef(child))` has a message whose `threadMessage?.kind === "run-ended"`, whose `threadMessage.senderWorkspaceId === child.childWorkspaceId`, whose `threadMessage.senderSessionId === child.childSessionId`, and whose `threadMessage.id !== landedNoticeId`. (This covers a newer notice queued before an app restart, when the map is empty.)
  - After a successful archive in `archiveHelper`, call `newestNoticeIds.delete(child.id)`.
  - When the newer notice lands later, its own event calls `archiveHelper` with its id, and the helper is archived then. No other retry is needed.
  - Test: in `apps/desktop/tests/unit/helper-auto-archive.spec.ts`, add the test "a helper whose newer report is still on its way is not archived by the older one". Use a new setup (or extend `setup()` with options) with:
    - helper `H6` under `P`, idle, with `noticeDue: { id: "n6", requestedAt: timestamp, runSeen: true }`, and a host whose `replaceOrchestrationChildren` stores the new list (so `setNoticeDue` works) and whose `deliverBackgroundInstruction(ref, text, options)` records `options.threadMessage.id` and returns a promise the test resolves later;
    - helper `H7` under `P`, idle, no `noticeDue`, and `getQueuedComposerMessages(ref)` returning, for `P` only, one message `{ id: "q7", threadMessage: { id: "tm-new-7", kind: "run-ended", senderWorkspaceId: "ws", senderSessionId: "H7", project: "project" } }`.
    - Steps: feed `owner.handleChildSessionEvent({ type: "sessionUpdated", sessionRef: ref("H6"), ... })` so the notice for `H6` starts and the fake delivery is held; wait until the delivery recorded an id. Feed a report event from `H6` with id `"tm-old-6"`, and a report event from `H7` with id `"tm-old-7"`; wait for settled promises. Expect no archive write for `H6` or `H7`. Then resolve the held delivery and feed a report event from `H6` with the recorded id; expect an archive write for `H6`.
    - Change `reportFrom` to take an optional id argument (default `tm-${sessionId}`), so the existing test is unchanged.
    - Why it fails before the fix: today `archiveHelper` checks only `noticeDue`, which `deliverChildNotice` clears before delivery, and ignores the parent's queue, so both older reports archive `H6` and `H7`.
  - Run the new test, the whole `helper-auto-archive.spec.ts`, `archive-child-threads.spec.ts` and `apps/desktop/tests/core/child-completion-notice.spec.ts`. No scenario text or `Verified by` command changes.

Refuted:

- Finding 2 (`archiveIdleTree`, a member started during another member's archive write): refuted. It meets no blocking rule. Closest is rule 2, but it is not a defect this pull request adds and its consequence is not material. The same sequence (preflight check, `beginArchiving` on the root only, one guarded write per member) is on `origin/jk` in `archiveIdleChild` (lines 884-898) for a workflow child and its leads, which own worktrees, so the race and the worktree case pre-exist. The sidebar's Archive (`archiveFinishedLead` / `archiveDescendants`) has no all-or-nothing guard either. The contract promises idleness per write ("Idleness holds at the moment of the archive write"), and the "skipped whole" scenarios are about a thread that is busy at the check, which the code does. What the race archives is an idle thread under a target the user asked to archive, and archived threads keep their history. True all-or-nothing needs a cross-session lock in the driver, which is out of this task's scope.
