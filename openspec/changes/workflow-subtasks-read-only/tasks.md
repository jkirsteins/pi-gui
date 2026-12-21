## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. The shared rule (Decision 1)

- [x] 1.1 In `apps/desktop/tests/unit/thread-groups.spec.ts`, write "each kind of thread gets its read-only entry" from its scenario in `specs/epic-workflow/spec.md`. See it fail.
- [x] 1.2 In `apps/desktop/contracts/task-threads.ts`, add `topThreadOf`, `ReadOnlyEntry` and `readOnlyEntryOf` as in Decision 1, and make `taskLeadOf` use `topThreadOf`. Run the scenario's `Verified by` command and the whole `apps/desktop/tests/unit/thread-groups.spec.ts`.

## 2. The composer (Decision 2)

- [x] 2.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, write "a subtask lead and its worker are read-only, and chat with workflow returns" as in Decision 3. See it fail.
- [x] 2.2 In the same file, change "a lead thread shows no card and no waiting mark" as in Decision 3.
- [x] 2.3 Pass `readOnlyEntry` from `apps/desktop/src/app/use-task-threads.ts` and use it in `apps/desktop/src/features/conversation/composer-panel.tsx` as in Decision 2. Remove the old inline check.
- [x] 2.4 Run the `Verified by` command of each scenario in `specs/epic-workflow/spec.md`.
- [x] 2.5 Regression: run `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "a worker and a helper are read-only, and chat with lead returns|a plain thread and its child|a worker's question card is answerable from its pill"`. All must pass.

## 3. Close

- [x] 3.1 Review the diff for duplicate read-only logic: `composer-panel.tsx` must not inspect `taskThreads` roles or `workflows` for the read-only decision.
- [x] 3.2 Run `pnpm --filter @pi-gui/desktop run typecheck` and fix what it reports.

## Review fix round 1

All five tasks change only `apps/desktop/tests/core/epic-workflow.spec.ts`. No product code changes. For R1.1 to R1.3, the scenario "A subtask lead and its worker are read-only, and Chat with Workflow returns" in `specs/epic-workflow/spec.md` was reworded. Its name and its `Verified by` command stay the same. Commit that spec edit together with these fixes.

- [x] R1.1 (finding 1, rule 3: the check missed a changed notice) In the test "a subtask lead and its worker are read-only, and chat with workflow returns", inside `expectReadOnly`, replace the `await expect(readOnly).toContainText("Workflow subtasks are read-only. ...")` call with two lines: `await expect(readOnly.locator(".composer__read-only-notice")).toHaveCount(1);` and `await expect(readOnly.locator(".composer__read-only-notice")).toHaveText("Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.");`. With a string argument, `toHaveText` matches the element's whole text. So the reviewer's mutation, "You can send here." in front of the notice, now fails. To see it fail first, add that prefix to `WORKFLOW_READ_ONLY_NOTICE` in `composer-panel.tsx` in a scratch edit, build, run the test, then revert the edit.
- [x] R1.2 (finding 2, rule 3: the lead's button was never clicked) Same test. Change the first lead-row click from the selector `[data-session-id="<lead session id>"]` to `.session-row[data-session-id="<lead session id>"]` (built from `lead.sessionId`), because the lead's pill tab carries the same `data-session-id`. After the first `await expectReadOnly();` (lead selected), add these steps: click `readOnly.getByRole("button", { name: "Chat with Workflow" })`; poll `(await getDesktopState(window)).selectedSessionId` until it is `workflowRef.sessionId`; expect `readOnly` to have count 0; expect `window.getByTestId("composer")` to be visible and editable. Then click the same `.session-row` locator again, and poll `selectedSessionId` until it is `lead.sessionId`. The workflow stays expanded, because the sidebar's expanded set does not depend on the selection. Then go on with the existing click on the "Implementer" tab. To see it fail first, in a scratch edit of `composer-panel.tsx`, make the button's `onClick` do nothing when `taskThreads?.[0]?.sessionId === selectedSession.id`. Build, run the test, then revert the edit.
- [x] R1.3 (finding 3, rule 3: a `plaintext-only` text field went unnoticed) Same test, inside `expectReadOnly`: replace `window.locator('footer.composer [contenteditable="true"]')` with `window.locator('footer.composer [contenteditable]:not([contenteditable="false"])')`. This catches `"true"`, `""` and `"plaintext-only"`. To see it fail first, add `<div contentEditable="plaintext-only" />` inside the read-only box in a scratch edit of `composer-panel.tsx`. Build, run the test, then revert the edit.
- [x] R1.4 (finding 4, rule 5: `apps/desktop/tests/AGENTS.md` says never to raise a timeout to get green) Remove `, { timeout: 30_000 }` from the lead-start `leadOf` poll in both "a lead thread shows no card and no waiting mark" and "a subtask lead and its worker are read-only, and chat with workflow returns". Both then use the default timeout, as every other `leadOf` poll in the file does. The cause, as the designer measured: the lead does not start slowly. The designer ran a scratch copy of the spec file with both bumps removed, outside the worktree, against this branch's build. Both tests passed 6 of 6 times with `--repeat-each=3`, about 15s per run, so the lead appeared within the default 5s. The 5s failure that the implementer saw came from overlapping runs in this worktree: several Playwright runs and a `pnpm build` ran at the same time (the implementer's transcript shows 5 Playwright processes during that run). That load slows down `git worktree add` and the lead's runtime start. So run Electron tests one command at a time. Never start a second `playwright test` or `pnpm build` in this worktree while one is still running, and never run a test command in the background.
- [x] R1.5 Run this command, alone: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a subtask lead and its worker are read-only, and chat with workflow returns|a lead thread shows no card and no waiting mark"`. Both tests must pass. Commit the test file and `openspec/changes/workflow-subtasks-read-only/specs/epic-workflow/spec.md` together, then push.

Refuted findings: none.
