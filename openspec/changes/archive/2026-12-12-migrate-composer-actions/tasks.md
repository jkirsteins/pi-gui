# Tasks

Read design.md first. It names every key, label, file and prop. Write each test before the code it proves, see it fail, then make it pass. Commit and push after each scenario passes. `App.tsx` must stay at or under 1440 lines (lint).

## 1. Early release in the action helper

- [x] 1.1 In `apps/desktop/tests/unit/action-tracker.spec.ts`, add the test `a released action frees its key and still reports a late failure`. Use `createActionTracker` with the file's `fakeTimers()` and `createStateActionRunner` with that tracker. Steps: start an action on key `composer-send:w:1` whose `run(release)` calls `release()` at once and returns a promise you resolve later; check the status is `idle`; advance the clock to 200 ms and check the indicator is still not shown; start the same key again with a `run` that resolves at once with `createEmptyDesktopAppState()` and check its work ran and its outcome is `succeeded`; then resolve the first promise with `{ ...createEmptyDesktopAppState(), actionError: "late failure" }` and check its outcome is `failed` and `tracker.status("composer-send:w:1")` is `{ phase: "failed", key: "composer-send:w:1", error: "late failure" }`. Then on key `composer-send:w:2`, release early and resolve with a plain state; check the status stays `idle`.
- [x] 1.2 In `apps/desktop/src/app/actions/action-tracker.ts`, add `release(ticket: ActionTicket): void` to `ActionTracker` and implement it as in design.md Decision 1: a `released = new Set<number>()`; `release` returns unless `tickets.get(ticket.key)?.id === ticket.id`, then clears the timer, deletes the ticket and the status, adds the id to `released`, and notifies; `settle` starts with `if (released.delete(ticket.id)) { if (!result.ok && !tickets.has(ticket.key)) { set the failed status as in the normal path; notify(); } return; }`.
- [x] 1.3 In `apps/desktop/src/app/actions/use-desktop-actions.ts`, change `StateActionRequest.run` to `(release: () => void) => Promise<DesktopAppState>` with a one-line doc comment ("Calling release ends the pending state now; the outcome still arrives when the promise settles."), and call `run(() => tracker.release(ticket))`.
- [x] 1.4 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts` (all tests in the file pass).

## 2. Action keys

- [x] 2.1 In `apps/desktop/src/app/actions/action-keys.ts`, add the keys from design.md Decision 4 with these exact names and string shapes: `composerSendKey(workspaceId, sessionId)` -> `composer-send:${workspaceId}:${sessionId}`, `composerStopKey` -> `composer-stop:...`, `composerPickAttachmentsKey` -> `composer-pick-attachments:...`, `composerAddAttachmentsKey` -> `composer-add-attachments:...`, `composerRemoveAttachmentKey(workspaceId, sessionId, attachmentId)` -> `composer-remove-attachment:${workspaceId}:${sessionId}:${attachmentId}`, `queuedMessageEditKey`, `queuedMessageDeleteKey`, `queuedMessageSteerKey` (each `(workspaceId, sessionId, messageId)`, prefixes `queued-edit:`, `queued-delete:`, `queued-steer:`), `queuedEditCancelKey(workspaceId, sessionId)` -> `queued-edit-cancel:...`, and `queuedMessageActionKeys(workspaceId, sessionId, messageId)` returning `[edit, delete, steer]`.

## 3. Static check that the composer uses the runner

- [x] 3.1 Create `apps/desktop/tests/unit/composer-action-calls.spec.ts` with the test `every composer call to main goes through the action runner`. Read `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`, parse it with `ts.createSourceFile(..., ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)` from `typescript`. Check the text has no `updateSnapshot`. Walk every `CallExpression` whose callee is a property access `api.<name>` with `<name>` among the nine methods named in the spec. For each, walk `parent` links up and require an ancestor `CallExpression` whose callee is the identifier `runStateAction`. Collect offenders as `name@line` and expect `[]`. Also expect each of the nine names to be found at least once. This test fails until section 4 is done.

## 4. Migrate the composer hook

All in `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx` unless named otherwise.

- [x] 4.1 Add params `runStateAction: RunStateAction` and `workspaceId: string | undefined`. In `apps/desktop/src/app/App.tsx`, pass `runStateAction,` and `workspaceId: selectedWorkspace?.id,` to `useSessionComposer` (2 lines). Remove the `updateSnapshot` import from the hook. Keep `setSnapshot`; it still sets `lastError` for renderer-side errors (tree command, attachment read limits).
- [x] 4.2 Add a small local helper `target()` that returns `{ workspaceId, sessionId: selectedSession.id }` or `undefined` when either is missing. Every handler returns early when `api` or `target()` is missing, as they return on a missing `api` today.
- [x] 4.3 Stop: `stopCurrentRun` keeps its `status !== "running"` guard and calls `void runStateAction({ key: composerStopKey(...), label: "Stopping...", run: () => api.cancelCurrentRun() }).catch(logUnexpectedActionError)`.
- [x] 4.4 Send: rewrite the end of `submitComposerDraft` (from `const previousDraft = composerDraft;`) as design.md Decisions 2 and 3 say. Keep every early return above it unchanged. Capture `previousDraft`, `isShellCommand`, `composerAttachments` and `const startedRunning = selectedSession.status === "running"` before the call. Declare `let sentAnnotations` and `let text` and `let submittedIds = EMPTY_ID_SET` outside, and assign them inside `run: (release) => { ... }`, which does, in this order: `sentAnnotations = ...annotations.take()...` (same rule as today), `text = ...` (same as today), `clearComposerDraftForSubmit()`, the `submittedIds` set and `setSubmittedAttachmentIds` (same as today), `if (!startedRunning) sendReleases.current.set(key, { workspaceId, sessionId, release })`, and `return api.submitComposer(text, startedRunning ? { deliverAs: options.deliverAs ?? "followUp" } : undefined)`. Use label "Sending...".
- [x] 4.5 Send outcome: `void runStateAction(...).then((outcome) => { ... }).catch(logUnexpectedActionError)`. In the `then`: if `sendReleases.current.get(key)?.release === releaseOfThisSend` delete the entry (keep the `release` you stored in a local inside `run` for this compare); `skipped` -> return; `failed` without `state` -> the old `.catch` body; otherwise use `outcome.state` exactly as the old success body used `nextState`.
- [x] 4.6 Add `const sendReleases = useRef(new Map<string, { workspaceId: string; sessionId: string; release: () => void }>())` and a `useEffect(() => { ... }, [snapshot])` that, for each entry whose session in `snapshot?.workspaces` (find by `workspaceId`, then `sessions` by `sessionId`) has `status === "running"`, deletes the entry and calls `release()`.
- [x] 4.7 Attachments: `handlePickAttachments` -> key `composerPickAttachmentsKey`, label "Adding attachments...". Both `api.addComposerAttachments(...)` sites (in `addAttachmentsToSessionComposer` and in `handlePastedClipboardImage`) -> key `composerAddAttachmentsKey`, label "Adding attachments...", `replacePending: true`. `handleRemoveAttachment` -> key `composerRemoveAttachmentKey(..., attachmentId)`, label "Removing attachment...". Each ends with `.catch(logUnexpectedActionError)`. Keep `setComposerLimitError` for the renderer-side read in `handleComposerPaste` and `handleComposerDrop`.
- [x] 4.8 Queue: `handleEditQueuedMessage` -> `queuedMessageEditKey`, "Editing...", keep `flushComposerDraft()` before it and focus the composer only when the outcome is `succeeded`. `handleCancelQueuedEdit` -> `queuedEditCancelKey`, "Cancelling edit...", same flush and focus rule. `handleRemoveQueuedMessage` -> `queuedMessageDeleteKey`, "Deleting...", keep the flush. `handleSteerQueuedMessage` -> `queuedMessageSteerKey`, "Steering...".
- [x] 4.9 Run the test from 3.1; it passes now. Run `pnpm typecheck` and `pnpm lint`.

## 5. Show the feedback

- [x] 5.1 `apps/desktop/src/features/conversation/composer-panel.tsx`: add prop `workspaceId: string`; in `App.tsx` pass `workspaceId={selectedWorkspace.id}` to `<ComposerPanel>` (1 line). Read statuses with `useActionStatuses` for the send, stop, pick and add keys and the remove key of every shown attachment. Then:
  - Send/Stop button: `aria-busy` = stop pending when `primaryActionIsStop`, else send pending. Add to `disabled`: `primaryActionIsStop ? stopPending : sendPending` (in addition to the existing rule for Send). Replace `onClick={onSubmit}` with a handler that returns when `primaryActionIsStop && event.detail > 1`, else calls `onSubmit()`. Put `<ActionPendingIndicator statuses={send and stop statuses} />` just before the button.
  - "Attach files" button: `aria-busy` when pick or add is pending, `disabled` when pick is pending, and `<ActionPendingIndicator statuses={pick and add statuses} />` just before it.
  - Directly after `<ComposerSurface ... />`: when any of the send, stop, pick, add or remove statuses failed, render `<div className="composer__action-errors" data-testid="composer-action-errors"><ActionErrorAlert statuses={...} /></div>`.
  - Pass `actionTarget={{ workspaceId, sessionId: selectedSession.id }}` to `ComposerSurface`.
- [x] 5.2 `apps/desktop/src/features/conversation/composer-surface.tsx`: add optional prop `actionTarget?: WorkspaceSessionTarget`. When set, read the remove statuses of the shown attachments with `useActionStatuses` (empty key list when not set). For an attachment whose remove key is pending, give its remove button `aria-busy="true"` and `disabled`, and render `<ActionPendingIndicator>` with that status inside the chip. Pass `actionTarget` on to `QueuedComposerMessages`.
- [x] 5.3 `apps/desktop/src/features/conversation/queued-composer-messages.tsx`: add optional prop `actionTarget?: WorkspaceSessionTarget`. Move one row into a component `QueuedMessageRow` that reads `useActionStatuses(actionTarget ? queuedMessageActionKeys(...) : [])`. The row element gets `aria-busy` when any is pending; the Edit, Delete and Steer buttons each get `disabled` while their own key is pending; `<ActionPendingIndicator>` goes at the start of `.queued-composer-message__actions`; `<ActionErrorAlert>` is rendered as the next sibling after the row element (wrap the row and the alert in a fragment). Do the same for the "Editing queued message" bar with `queuedEditCancelKey` (bar busy, Cancel disabled while pending, indicator in the bar, alert right after the bar).
- [x] 5.4 Add minimal CSS in the stylesheet that holds `.composer__error` for `.composer__action-errors` (same horizontal spacing as `.composer__error`) and for the indicator inside `.composer__actions`, `.composer-attachment` and `.queued-composer-message__actions` if it does not line up. Check it with a screenshot from the e2e run (`PI_APP_RESPONSIVE_PROOF_DIR` pattern from `responsive-actions.spec.ts` is fine).
- [x] 5.5 Check `wc -l apps/desktop/src/app/App.tsx` is at most 1440, then run `pnpm typecheck`, `pnpm lint` and `pnpm format:check`.

## 6. End-to-end tests

- [x] 6.1 Create `apps/desktop/tests/core/composer-responsive-actions.spec.ts`. Add a local helper `installControlledDriver(harness, window, mode: "hang" | "fail")` built like the `electronApp.evaluate` block in `apps/desktop/tests/core/stop-running-prompt.spec.ts`: patch `RuntimeClient.prototype.request` in main for `sendUserMessage` and `cancelCurrentRun`, and emit `sessionUpdated` events through `__PI_APP_TEST_HOOKS.emitSessionEvent`. In `hang` mode `sendUserMessage` emits `running` and waits until `cancelCurrentRun` emits `idle` and releases it. In `fail` mode it emits `running`, waits until the test calls a global `__failPendingTestSend()`, then emits `idle` and throws `new Error("forced late send failure")`. Do not replace the submit IPC handler; the tests use `slowMainIpc` / `releaseMainIpc` / `readMainIpcCalls` / `waitForMainIpcCalls` from `apps/desktop/tests/helpers/electron-app.ts`. To prove that no IPC call is on its way, wait for a `window.piApp.ping()` round trip before reading a call count (pattern in `composer-draft-sync.spec.ts`).
- [x] 6.2 Test `a held send shows progress and a second send runs nothing` (composer-send). Controlled driver in `hang` mode. Hold `desktopIpc.submitComposer`. Fill "first message", `dblclick` the `send` test id. Wait for 1 call. Fill "second message", press Enter in the composer. Ping, then expect 1 call. Expect the `send` button labelled "Send message" to be disabled with `aria-busy="true"` and to contain a status named `/^Sending/` (the indicator sits next to the button: look it up in `.composer__actions`). Expect the composer to have "second message". Release; expect the transcript to contain "first message", no status `/^Sending/`, and the composer still "second message".
- [x] 6.3 Test `a send stops being pending once the thread runs, and a double click does not stop it` (composer-send). Controlled driver in `hang` mode. Wrap `desktopIpc.cancelCurrentRun` with `slowMainIpc(harness, { channels: [desktopIpc.cancelCurrentRun] })` to count calls. Hold `desktopIpc.submitComposer`, fill a message, click `send` once, wait for the call, release it. Expect the `send` button to get the label "Stop run", without `aria-busy="true"`, and no status `/^Sending/`. Take the button's bounding box and do `mouse.move` to its centre, `mouse.down({ clickCount: 2 })`, `mouse.up({ clickCount: 2 })`. Ping; expect 0 cancel calls and the label still "Stop run". Click the button once; expect 1 cancel call and the label "Send message".
- [x] 6.4 Test `a held stop shows progress, runs once and reports a failure while a follow-up send is pending` (action-feedback). Controlled driver in `hang` mode. Send a first message and wait for "Stop run". Hold `desktopIpc.submitComposer`. Hold `desktopIpc.cancelCurrentRun` with `failWith: "forced stop failure"`. Fill "follow up", press Enter, wait for the submit call. Expect "Stop run"; click it; wait for 1 cancel call. Expect the button `aria-busy="true"` and a status `/^Stopping/` in `.composer__actions`. Press Enter in the empty composer; ping; expect still 1 cancel call. Release `cancelCurrentRun`; expect the label still "Stop run" and `composer-action-errors` with an alert containing "forced stop failure". Then call `slowMainIpc(harness, { channels: [desktopIpc.cancelCurrentRun], hold: true })` (no failure), click "Stop run", wait for 2 cancel calls, release; expect the label "Send message" and no status `/^Stopping/`. The held follow-up does not need to be released.
- [x] 6.5 Test `a rejected send keeps its text and shows the error under the composer` (composer-send). Hold `desktopIpc.submitComposer` with `failWith: "forced send failure"`. Fill "keep this draft", click `send`, wait for the call, release. Expect the composer to have "keep this draft"; expect `getByTestId("composer-action-errors").getByRole("alert")` to contain "forced send failure" and not "Error invoking remote method"; click its "Dismiss" button; expect the `composer-action-errors` test id to have count 0.
- [x] 6.6 Test `a send that fails after the thread showed running still shows its error` (composer-send). Controlled driver in `fail` mode. Fill "late failure text", click `send`. Expect "Stop run" and no status `/^Sending/`. Call `__failPendingTestSend()` in main. Expect the composer to have "late failure text" and `composer-action-errors` to have an alert containing "forced late send failure".
- [x] 6.7 Test `picking and removing attachments show progress and errors in the composer` (action-feedback). Write a tiny PNG with `writeTinyPng`. Hold `desktopIpc.pickComposerAttachments` with `failWith: "forced pick failure"`, `stubNextOpenDialog(harness, [pngPath])`, `dblclick` "Attach files", wait for 1 call. Expect "Attach files" disabled, `aria-busy="true"`, a status `/^Adding attachments/` in `.composer__actions`; ping; expect 1 call. Release; expect no `.composer-attachment` and `composer-action-errors` with an alert containing "forced pick failure". Then `slowMainIpc(harness, { channels: [desktopIpc.pickComposerAttachments] })` (runs normally), stub the dialog again, click "Attach files"; expect one `.composer-attachment`. Hold `desktopIpc.removeComposerAttachment` with `failWith: "forced remove failure"`, `dblclick` "Remove <name>", wait for the call; expect that button disabled with `aria-busy="true"`; ping; expect 1 call. Release; expect the chip still shown and an alert containing "forced remove failure" in `composer-action-errors`.
- [x] 6.7b Test `dropped attachments show progress, both drops run, and a failure shows under the composer` (action-feedback). Write two tiny PNGs (`a.png`, `b.png`). Hold `desktopIpc.addComposerAttachments` with `failWith: "forced add failure"`. Call `dropFilesOnComposer(window, [aPath], "composer-surface")`, wait for 1 call, then `dropFilesOnComposer(window, [bPath], "composer-surface")`, wait for 2 calls (the helper is used in `apps/desktop/tests/core/composer-drag-drop.spec.ts`). Expect "Attach files" with `aria-busy="true"` and a status `/^Adding attachments/` in `.composer__actions`. Release; expect 2 calls, no `.composer-attachment`, no status `/^Adding attachments/`, and an alert containing "forced add failure" in `composer-action-errors`.
- [x] 6.8 Test `failed queued actions show progress and the error on their row` (action-feedback). Emit a `sessionUpdated` event with `status: "running"` and three queued follow-ups (`mode: "followUp"`, plain text, no attachments) for the open thread (the `emitRunningSnapshot` pattern in `apps/desktop/tests/core/queued-messages.spec.ts`, with `emitTestSessionEvent`). For each of (Delete, row 1, `desktopIpc.removeQueuedComposerMessage`, "forced delete failure", `/^Deleting/`), (Steer, row 2, `desktopIpc.steerQueuedComposerMessage`, "forced steer failure", `/^Steering/`), (Edit, row 3, `desktopIpc.editQueuedComposerMessage`, "forced edit failure", `/^Editing/`): hold the channel with that `failWith`, `dblclick` the row's button (`getByRole("button", { name: "Steer", exact: true })`, `"Edit"`, or the `Delete queued message ...` label), wait for 1 call. Expect that `queued-composer-message` row to have `aria-busy="true"`, that button disabled and a status matching the label; expect the other two rows not to have `aria-busy="true"`. Ping; expect still 1 call. Release; expect three rows, no `queued-composer-editing`, and an alert containing the failure message as the next sibling of that row (`xpath=following-sibling::*[1][@role='alert']`).
- [x] 6.8b Test `a failed cancel of a queued edit shows progress and the error on the editing bar` (action-feedback). Emit a running snapshot with one queued follow-up. Click its Edit button; expect `queued-composer-editing` visible. Hold `desktopIpc.cancelQueuedComposerEdit` with `failWith: "forced cancel failure"`, `dblclick` the bar's Cancel button, wait for 1 call. Expect the bar `aria-busy="true"`, Cancel disabled and a status `/^Cancelling edit/` in the bar. Ping; expect still 1 call. Release; expect the bar still shown and an alert containing "forced cancel failure" as the next sibling of the bar.
- [x] 6.9 Run each test with its spec's "Verified by" command.

## 7. Existing composer specs

- [x] 7.1 In `apps/desktop/tests/core/composer-draft-sync.spec.ts`, change only the three `window.getByText("Add a thread title after /name.")` lookups (around lines 461, 527 and 536) to `expect(window.getByTestId("composer-error-banner")).toContainText("Add a thread title after /name.")`. Reason: design.md Decision 7.
- [x] 7.2 Run the "Verified by" command of "The existing composer specs still pass" and the `composer-send` scenarios already in `openspec/specs/composer-send/spec.md`. Also run `apps/desktop/tests/core/responsive-actions.spec.ts` and all of `apps/desktop/tests/unit/action-tracker.spec.ts`, since the helper changed.
- [x] 7.3 Run `pnpm check`.
- [x] 7.4 In the PR description, under known items, list the temporary duplicate error: a send failure that main reports shows both in the composer error banner (`lastError`) and in the new inline alert under the composer. Say that TASK-204.9 owns the decision about the banner, and that the three lookups in `composer-draft-sync.spec.ts` were changed to the banner's test id for this reason.

## Review fix round 1

Review of PR #100 at `bca1e9be`, `.pi/task/review-log.md` lines 7 to 11. All 5 BLOCKING findings are accepted. The NOTE on line 12 is not part of this round (the lead files it as a backlog task).

Contract change in this round (the lead records it with `amend_contract` after the fixes are pushed). Scenario names and "Verified by" commands do not change. Commit the spec edits under `openspec/changes/migrate-composer-actions/specs/` together with the first fix commit.

- `composer-send` "A held send shows progress and a second send runs nothing": the WHEN now holds main's draft-save handler and ends the first send's turn; a new THEN line requires "second message" to survive main's answer (R1.4).
- `composer-send` "A send stops being pending once the thread runs, and a double click does not stop it": the WHEN now sends a follow-up; new THEN lines require "Sending" to show while held and the follow-up to reach main before the first send is answered (R1.3).
- `composer-send` "A send that fails after the thread showed running still shows its error": the WHEN now holds main's send handler first; a new THEN line requires "Sending" to show while held (R1.3).
- `action-feedback` "Every composer call to main goes through the action runner": the call must be made directly in the body of the request's `run` function (R1.5).

Run every command named below and report exit codes. For each regression test, also run it once against the code before its fix (stash the fix, run, restore) and record that it fails.

- [x] R1.1 A pending send runs no local command (finding 1, `use-session-composer.tsx:185`).
  - Cause: `submitComposerDraft` checks for a pending send only inside `runStateAction`. The `/tree` path (`openTreeModal()`), the `/tree` error path (sets `lastError`), the MCP-blocked path (`showMcpCard()`) and the bare `!` path run before it, so a second Enter while a send is pending can still open the tree modal and empty the composer.
  - In `apps/desktop/src/app/actions/use-desktop-actions.ts` add, next to `dismissAction`:
    ```ts
    /** True while an action with this key is pending. */
    export function isActionPending(key: string): boolean {
      return desktopActionTracker.status(key).phase === "pending";
    }
    ```
  - In `submitComposerDraft` (`apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`), move `const key = composerSendKey(sessionTarget.workspaceId, sessionTarget.sessionId);` up to directly after the block `if (selectedSession.status === "running" && !hasComposerInput) { stopCurrentRun(); return; }`, and directly after it add:
    ```ts
    // A pending send blocks every other submit on this thread, local commands too. Stop has its own key.
    if (isActionPending(key)) return;
    ```
    Remove the old `const key = ...` line further down. The Stop branch stays above the guard, so Stop on an empty composer still works while a follow-up is pending.
  - Regression test in `apps/desktop/tests/core/composer-responsive-actions.spec.ts`: `a pending send does not run a local /tree command`. Steps: `launchThread`, `installControlledDriver`, `hold(harness, desktopIpc.submitComposer)`, fill "first message", click `send`, `waitForMainIpcCalls(..., 1)`, expect `actionStatus(window, /^Sending/)` visible. Fill the composer with `/tree ` (with the trailing space, so no slash menu takes Enter), press Enter, `ping(window)`. Expect `window.getByTestId("tree-modal")` to have count 0, the composer to have the value `/tree `, and `readMainIpcCalls(harness, desktopIpc.submitComposer)` to be 1. It fails before the fix because the tree modal opens.
  - Command: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a pending send does not run a local /tree command"`

- [x] R1.2 A drop's feedback follows the thread that gets the files (finding 2, `use-session-composer.tsx:363`).
  - Cause: `addAttachmentsToSessionComposer` awaits the file read, then calls `addComposerAttachmentsToSession`, which takes the key from `target()` of the render in which the drop happened (thread A). Main adds the files to the thread selected when its handler runs (`windows.targetForSender`), which is thread B after a switch. Routing to B is older than this PR and stays as it is; the fix puts the busy mark and the error on the thread that gets the files.
  - In `use-session-composer.tsx`: import `useLayoutEffect` from `react` and the type `WorkspaceSessionTarget` from `../../../../contracts/desktop-state`. Next to `target`, add:
    ```ts
    // The thread shown now. An add that finishes reading files after a switch goes to the thread
    // main has selected then, so its feedback must go there too.
    const latestTargetRef = useRef<WorkspaceSessionTarget | undefined>(undefined);
    const selectedSessionId = selectedSession?.id;
    useLayoutEffect(() => {
      latestTargetRef.current =
        workspaceId && selectedSessionId
          ? { workspaceId, sessionId: selectedSessionId }
          : undefined;
    }, [workspaceId, selectedSessionId]);
    ```
    In `addComposerAttachmentsToSession`, replace `const sessionTarget = target();` with `const sessionTarget = latestTargetRef.current;`. Change nothing else.
  - Regression test in `composer-responsive-actions.spec.ts`: `a drop read across a thread switch shows its feedback on the thread that gets it`. Steps: `launchThread` (thread "Composer actions"), write a tiny PNG, `createNamedThread(window, "Other thread")`, `clickSession(window, "Composer actions")` (import `clickSession` from `../helpers/electron-app`). In the renderer, hold the file read:
    ```ts
    await window.evaluate(() => {
      const holder = globalThis as unknown as { __heldReads: number; __releaseReads: () => void };
      const original = FileReader.prototype.readAsDataURL;
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      holder.__heldReads = 0;
      holder.__releaseReads = release;
      FileReader.prototype.readAsDataURL = function (this: FileReader, blob: Blob) {
        holder.__heldReads += 1;
        void gate.then(() => original.call(this, blob));
      };
    });
    ```
    `hold(harness, desktopIpc.addComposerAttachments, "forced add failure")`. `dropFilesOnComposer(window, [pngPath], "composer-surface")`. Poll until `__heldReads` is 1. `clickSession(window, "Other thread")` and expect `.chat-header__title` to have the text "Other thread". Call `__releaseReads()` in the renderer. `waitForMainIpcCalls(harness, desktopIpc.addComposerAttachments, 1)`. Expect "Attach files" to have `aria-busy="true"` and `actionStatus(window, /^Adding attachments/)` to be visible. `releaseMainIpc`. Expect `actionErrors(window).getByRole("alert")` to contain "forced add failure". Then `clickSession(window, "Composer actions")` and expect `actionErrors(window)` to have count 0. It fails before the fix: "Other thread" shows no busy mark and no alert.
  - Command: same runner prefix as R1.1 with `-g "a drop read across a thread switch shows its feedback on the thread that gets it"`.

- [x] R1.3 The running-state send tests prove the early release (finding 3, `composer-responsive-actions.spec.ts:177`).
  - Cause: the Stop button's `aria-busy` reads the stop key, and "no Sending status" can be true before the 150 ms indicator delay. So both tests pass with `entry.release()` removed. The fix is in the tests only; the spec text for both scenarios is reworded as listed above.
  - In `installControlledDriver`, add `patches.replaceQueuedMessages = async () => undefined;` so a follow-up queued while the fake turn runs succeeds in main without a real streaming session.
  - Test `a send stops being pending once the thread runs, and a double click does not stop it`: after `waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1)` and before `releaseMainIpc`, add `await expect(actionStatus(window, /^Sending/)).toBeVisible();`. Keep the three checks after the release. Then, before the double click, add: fill "follow up while running", press Enter, `waitForMainIpcCalls(harness, desktopIpc.submitComposer, 2)`, expect the composer to have the value "" and the `send` button the label "Stop run". The first send is still unanswered here because the fake driver holds it until Stop. Without the release the follow-up is skipped and the wait for 2 calls times out.
  - Test `a send that fails after the thread showed running still shows its error`: before filling the composer, `hold(harness, desktopIpc.submitComposer)`. After the click, `waitForMainIpcCalls(..., 1)`, expect `actionStatus(window, /^Sending/)` visible, then `releaseMainIpc(harness, desktopIpc.submitComposer)`. Then keep the existing checks ("Stop run", Sending count 0) and the rest. Without the release the indicator, already shown, stays, and the count-0 check fails.
  - Proof: remove only the `entry.release();` line in the `useEffect` of `use-session-composer.tsx`, run both tests, and record that both fail; restore the line.
  - Commands: runner prefix with `-g "a send stops being pending once the thread runs, and a double click does not stop it"` and with `-g "a send that fails after the thread showed running still shows its error"`.

- [x] R1.4 The held-send test checks the draft after main answers (finding 4, `composer-responsive-actions.spec.ts:155`).
  - Cause: the fake driver never ends the first send, so main never answers it and the draft-adoption code (`composerDraftRef.current === ""`) never runs in the test.
  - In `installControlledDriver`:
    - Wrap main's submit handler before any `slowMainIpc` call on that channel, so the hold wrapper calls through it, and keep its last promise:
      ```ts
      const handlers = (
        ipcMain as typeof ipcMain & {
          readonly _invokeHandlers?: Map<string, (...args: unknown[]) => unknown>;
        }
      )._invokeHandlers;
      const submit = handlers?.get(input.submitChannel);
      if (!handlers || !submit) throw new Error("Missing submit handler");
      handlers.set(input.submitChannel, (...args: unknown[]) => {
        const answered = Promise.resolve(submit(...args));
        (globalThis as { __lastTestSubmission?: Promise<unknown> }).__lastTestSubmission = answered;
        return answered;
      });
      ```
      Take `ipcMain` from the evaluate's first argument (`async ({ ipcMain }, input) => ...`) and pass `submitChannel: desktopIpc.submitComposer` in `input`. This is the pattern of `stop-running-prompt.spec.ts`.
    - Add `(globalThis as { __completePendingTestSend?: () => void }).__completePendingTestSend = () => endSend?.();`.
  - Test `a held send shows progress and a second send runs nothing`: as the first step after `installControlledDriver`, `await hold(harness, desktopIpc.updateComposerDraft);` so main's saved draft stays empty and its answer carries an empty draft. Keep every existing step. After the existing final checks, add:
    ```ts
    await harness.electronApp.evaluate(async () => {
      const hooks = globalThis as {
        __completePendingTestSend?: () => void;
        __lastTestSubmission?: Promise<unknown>;
      };
      hooks.__completePendingTestSend?.();
      await hooks.__lastTestSubmission;
    });
    // Main's answer reaches the renderer before this ping's answer; two frames let React commit.
    await ping(window);
    await window.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(composer).toHaveValue("second message");
    ```
  - Proof: remove the `if (composerDraftRef.current === "")` guard around `setComposerDraft(returnedToComposer ? previousDraft : nextState.composerDraft)` (keep the call), run the test, record that it fails with an empty composer; restore the guard.
  - Command: runner prefix with `-g "a held send shows progress and a second send runs nothing"`.

- [x] R1.5 The static check requires the IPC call in the body of `run` (finding 5, `composer-action-calls.spec.ts:51`).
  - In `apps/desktop/tests/unit/composer-action-calls.spec.ts`, replace the ancestor loop with a function:
    ```ts
    /** The call's nearest enclosing function is the `run` of an object passed first to runStateAction. */
    function isInRunBody(node: ts.Node): boolean {
      let fn: ts.Node | undefined = node.parent;
      while (fn && !ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) fn = fn.parent;
      if (!fn) return false;
      const property = fn.parent;
      if (!property || !ts.isPropertyAssignment(property) || property.initializer !== fn)
        return false;
      if (!ts.isIdentifier(property.name) || property.name.text !== "run") return false;
      const request = property.parent;
      if (!ts.isObjectLiteralExpression(request)) return false;
      const call = request.parent;
      return (
        isCallOf(call, "runStateAction") && (call as ts.CallExpression).arguments[0] === request
      );
    }
    ```
    and set `inRunner = isInRunBody(node)`. Keep the other checks as they are.
  - Proof: in `stopCurrentRun`, change `run: () => api.cancelCurrentRun()` to `run: (() => { const started = api.cancelCurrentRun(); return () => started; })()`, run the test, record that it fails with `cancelCurrentRun@<line>`; restore the line. Also confirm the unmodified hook passes.
  - Command: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-action-calls.spec.ts -g "every composer call to main goes through the action runner"`

- [x] R1.6 Run every scenario's "Verified by" command of this change (12), the two new regression tests, `pnpm check`, and `wc -l apps/desktop/src/app/App.tsx` (at most 1440). Update the PR description: add the two regression tests and the reworded scenarios. Tick `.pi/task/review-log.md` lines 7 to 11 with a "Fixed at <commit>" note each.

Refuted findings: none.

## Review fix round 2

Review of PR #100 at `cfcf82ce`. One finding stays open: the R1.1 finding on `use-session-composer.tsx:185`. It is ACCEPTED. `handleComposerKeyDown` calls `handleSlashKeyDown` before `submitComposerDraft`, so the R1.1 guard is never reached when the slash menu is open. With exact `/tree` the menu's Enter runs `applySlashCommandSelection(..., "enter")`, which empties the composer and opens the tree modal. For an "immediate" slash command the same Enter even calls `api.submitComposer` from `use-slash-menu.tsx`, outside the helper, so main gets a second send. Both break the existing requirement "A second Send or Enter on that thread SHALL then run nothing and SHALL leave the composer's text ... as they are".

No contract change: the requirement text already covers it, and no scenario text or "Verified by" command changes.

Which keys still work while a send is pending:

- Only a plain Enter (no Shift, not composing) with input in the composer is consumed. Cmd/Ctrl+Enter is a plain Enter here too; it would be a skipped send anyway.
- The mention menu goes first and keeps its Enter: it only inserts the picked mention into the text and sends nothing.
- Escape, the arrow keys and Tab still reach the slash menu (close, move, fill in the text). Shift+Enter still adds a new line.
- An empty composer is not guarded: on a running thread its Enter is Stop (own key, R1.1 rule), and on an idle thread it does nothing. The slash menu cannot be open with an empty composer.
- Not covered and not in the contract: a mouse click on a slash menu item while a send is pending. The requirement is about Send and Enter.

- [x] R2.1 Guard Enter before the slash menu.
  - In `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`, in `handleComposerKeyDown`, between the `handleMentionKeyDown` block and the `handleSlashKeyDown` block, add:
    ```ts
    // A pending send makes Enter do nothing, also in the slash menu, so the text stays and no
    // command runs. The mention menu above only edits the text; an empty composer's Enter is Stop.
    const sessionTarget = target();
    if (
      sessionTarget &&
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      (composerDraft.trim().length > 0 ||
        composerAttachments.length > 0 ||
        annotations.list.length > 0) &&
      isActionPending(composerSendKey(sessionTarget.workspaceId, sessionTarget.sessionId))
    ) {
      event.preventDefault();
      return;
    }
    ```
    Keep the R1.1 guard in `submitComposerDraft`; the Send button still goes through it. Change nothing in `use-slash-menu.tsx` or `use-mention-menu.tsx`.
  - Regression test in `apps/desktop/tests/core/composer-responsive-actions.spec.ts`, next to the R1.1 test: `a pending send does not run a command from the slash menu`. Steps: `launchThread`, `installControlledDriver`, `hold(harness, desktopIpc.submitComposer)`, fill "first message", click `send`, `waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1)`, expect `actionStatus(window, /^Sending/)` visible. Fill the composer with exactly `/tree` and expect `window.getByTestId("slash-menu")` to contain "Tree". Press Enter in the composer, then `ping(window)`. Expect `window.getByTestId("tree-modal")` to have count 0, the composer to have the value `/tree`, and `readMainIpcCalls(harness, desktopIpc.submitComposer)` to be 1. Then press Escape in the composer and expect `window.getByTestId("slash-menu")` to have count 0 (the menu still takes Escape while the send is pending), and the composer still to have the value `/tree`.
  - Proof: check out `cfcf82ce`'s `use-session-composer.tsx` (`git stash` the fix, or `git show cfcf82ce:apps/desktop/src/features/conversation/hooks/use-session-composer.tsx` into place), run the new test, and record that it fails because the tree modal count is 1 (or the composer is empty). Restore the fix and record that it passes.
  - Command: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a pending send does not run"` (runs the R1.1 and R2.1 regression tests).

- [x] R2.2 Run the whole `apps/desktop/tests/core/composer-responsive-actions.spec.ts` (covers the held-stop scenario, where Enter in the empty composer must still not call Stop twice), `apps/desktop/tests/core/tree-command.spec.ts` and `apps/desktop/tests/core/slash-command-attachments.spec.ts` with the same runner prefix, the "Verified by" command of "The existing composer specs still pass", the unit command of "Every composer call to main goes through the action runner", and `pnpm check`. Update the PR description with the new regression test, and tick the open finding in `.pi/task/review-log.md` with a "Fixed at <commit>" note.
