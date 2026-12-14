## 0. Bring the branch up to date

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario.

## 1. Tests first (each fails before section 2)

- [x] 1.1 New file `apps/desktop/tests/core/composer-window-errors.spec.ts`. Import from `../helpers/electron-app`: `clickSession`, `createNamedThread`, `dropFilesOnComposer`, `emitTestSessionEvent`, `getDesktopState`, `launchDesktop`, `makeUserDataDir`, `makeWorkspace`, `releaseMainIpc`, `slowMainIpc`, `waitForMainIpcCalls`, `writeTinyPng`. Import `COMPOSER_IMAGE_MAX_BYTES` and `composerImageBytesLimitMessage` from `../../contracts/composer-attachments`, and `desktopIpc` from `../../contracts/ipc`.
  - Helper `dropHugeImage(window)`: copy the `window.evaluate` drop block of `composer-image-limits.spec.ts` (a `File` of `COMPOSER_IMAGE_MAX_BYTES + 1` bytes named `huge.png`, dispatched as a `drop` event on `[data-testid='composer-surface']`).
  - Import the `SessionDriverEvent` type from `@pi-gui/session-driver`.
  - Helper `launchTwoThreads(name)`: `makeWorkspace(name)`, `launchDesktop(await makeUserDataDir(), { initialWorkspaces: [workspacePath], testMode: "background" })`, `createNamedThread(window, "Other")`, read `getDesktopState` and keep `otherRef = { workspaceId: selectedWorkspaceId, sessionId: selectedSessionId }`, then `createNamedThread(window, "Main")`. Return `{ harness, window, workspacePath, otherRef }`. Close the harness in `finally` in each test.
  - Test "a window error stays through state pushes and typing until an attachment is accepted" (`test.setTimeout(120_000)`):
    - Read `getDesktopState` for the selected "Main" thread. `emitTestSessionEvent` with a `runFailed` event: `{ type: "runFailed", sessionRef: { workspaceId: selectedWorkspaceId, sessionId: selectedSessionId }, timestamp: <now>, error: { message: "Provider rejected the request" } }` (as in `composer-error-owner.spec.ts`). Expect `composer-error-banner` to have text "Provider rejected the request".
    - `dropHugeImage`; expect the banner to have text `composerImageBytesLimitMessage()`. Expect `(await getDesktopState(window)).lastError` to be "Provider rejected the request". Check only the banner, not the page: the run failure also shows in the transcript.
    - `emitTestSessionEvent` with a `sessionUpdated` event for `otherRef`: snapshot `{ ref: otherRef, workspace: { workspaceId: otherRef.workspaceId, path: workspacePath }, title: "Other renamed", status: "idle", updatedAt: <now> }`. Expect `window.locator(".sidebar").getByText("Other renamed")` to be visible, then expect the banner text again.
    - `getByTestId("composer").fill("still typing")`; `expect.poll(async () => (await getDesktopState(window)).composerDraft).toBe("still typing")`; expect the banner text again.
    - `writeTinyPng(join(workspacePath, "tiny.png"))`, `dropFilesOnComposer(window, [tinyPath])`; expect `.composer-attachment--image` to have count 1 and the banner to have count 0.
    - Fails today at the banner check after the rename: the banner shows "Provider rejected the request".
  - Test "sending or selecting another thread clears a window error, and it does not follow the user" (`test.setTimeout(120_000)`):
    - `dropHugeImage`; expect the banner text.
    - `slowMainIpc(harness, { channels: [desktopIpc.submitComposer], hold: true, failWith: "forced send failure" })`; fill the composer with "hello"; click `getByTestId("send")`; `waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1)`; expect the banner count 0.
    - `releaseMainIpc(harness, desktopIpc.submitComposer)`; expect `composer-action-errors` to contain "forced send failure"; expect the banner count 0.
    - `dropHugeImage`; expect the banner text. `clickSession(window, "Other")`; expect `.chat-header__title` to have text "Other"; expect the banner count 0.
    - `clickSession(window, "Main")`; expect `.chat-header__title` to have text "Main"; expect the banner count 0.
- [x] 1.2 In `apps/desktop/tests/core/new-thread-start.spec.ts`, add test "a start that fails after New thread was reopened shows no error on the new draft" (`test.setTimeout(120_000)`). Import `seedAgentDir` (already imported), `releaseMainIpc` and `waitForMainIpcCalls`.
  - `userDataDir = await makeUserDataDir()`, `agentDir = join(userDataDir, "agent")`, `await seedAgentDir(agentDir)`, `workspace = await makeWorkspace("new-thread-late-failure")`, `launchDesktop(userDataDir, { agentDir, initialWorkspaces: [workspace], testMode: "background" })`.
  - `openNewThread(window)`; click the button named "Local" (exact).
  - `slowMainIpc(harness, { channels: [desktopIpc.startThread], hold: true, failWith: "late start failure" })`.
  - Fill `getByLabel("New thread prompt")` with "old draft"; click "Start thread" (exact); `waitForMainIpcCalls(harness, desktopIpc.startThread, 1)`.
  - Click `window.locator(".sidebar").getByRole("button", { name: "New thread", exact: true })` directly (not `openNewThread`, which returns early when the screen is open). Expect the prompt to have value "".
  - Fill the prompt with "new draft"; `releaseMainIpc(harness, desktopIpc.startThread)`.
  - Let the answer land: `window.evaluate(() => globalThis.window.piApp?.ping())`, then `window.evaluate` that awaits two nested `requestAnimationFrame` calls (as in "a held send shows progress and a second send runs nothing").
  - Expect `composer-error-banner` to have count 0 and the prompt to have value "new draft".
  - Fails today: the banner shows "late start failure".
- [x] 1.3 In `apps/desktop/tests/core/composer-responsive-actions.spec.ts`, add test "an older failed send and a newer rejected send" (`test.setTimeout(90_000)`):
  - `launchThread("composer-rollback-race")`, `installControlledDriver(harness, window)`.
  - Fill the composer with "first attempt"; click `sendButton(window)`; expect it to have `aria-label` "Stop run".
  - `hold(harness, desktopIpc.submitComposer, "forced send failure")`; fill the composer with "second attempt"; press Enter; `waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1)`; expect the composer value "".
  - `harness.electronApp.evaluate(() => (globalThis as { __failPendingTestSend?: () => void }).__failPendingTestSend?.())`; expect the composer value "first attempt".
  - `releaseMainIpc(harness, desktopIpc.submitComposer)`; expect `actionErrors(window).getByRole("alert")` to contain "forced send failure".
  - Expect the composer value "second attempt"; `expect.poll(async () => (await getDesktopState(window)).composerDraft).toBe("second attempt")`.
  - Fails today: the composer keeps "first attempt".

## 2. Implementation

- [x] 2.1 `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`, window errors:
  - Add `const [windowError, setWindowError] = useState<{ readonly sessionKey: string; readonly message: string } | undefined>(undefined);`.
  - In the existing `useLayoutEffect` on `[workspaceId, selectedSessionId]`, also call `setWindowError(undefined)`.
  - Add `const targetKey = (target: WorkspaceSessionTarget) => \`${target.workspaceId}:${target.sessionId}\`;`, `showWindowError(target: WorkspaceSessionTarget | undefined, message: string)`(does nothing without a target; else`setWindowError({ sessionKey: targetKey(target), message })`), and `clearWindowError(target: WorkspaceSessionTarget)` (`setWindowError((current) => (current?.sessionKey === targetKey(target) ? undefined : current))`).
  - Derive `windowComposerError`: `windowError.message` when `workspaceId` and `selectedSessionId` are set and `windowError.sessionKey === \`${workspaceId}:${selectedSessionId}\``, else undefined. Return it from the hook.
  - `setComposerLimitError`: replace the `setSnapshot` call with `showWindowError(latestTargetRef.current, message)`.
  - `submitComposerDraft`: call `clearWindowError(sessionTarget)` right before `parseTreeComposerCommand`. Replace the `/tree` error's `setSnapshot` call with `showWindowError(sessionTarget, treeCommand.message)`.
  - `addComposerAttachmentsToSession`: add `.then((outcome) => { if (outcome.kind === "succeeded") clearWindowError(sessionTarget); })` before the existing `.catch`.
  - `handlePickAttachments`: before `runStateAction`, take `const before = new Set(snapshotAttachments.map((attachment) => attachment.id));`. Add `.then` that calls `clearWindowError(sessionTarget)` when `outcome.kind === "succeeded"` and `outcome.state.composerAttachments.some((attachment) => !before.has(attachment.id))`.
  - Change `const { snapshot, setSnapshot } = desktop;` to `const { snapshot } = desktop;`.
- [x] 2.2 Same file, rollback rule:
  - Add `const sendSeqRef = useRef(0);` and `const rollbackRef = useRef<{ sessionKey: string; seq: number; text: string } | undefined>(undefined);`.
  - Add `restoreSentText(sessionKey: string, seq: number, text: string)`: return when `text === ""`; let `current = composerDraftRef.current` and `last = rollbackRef.current`; `olderRollback = last !== undefined && last.sessionKey === sessionKey && last.seq < seq && current === last.text`; return when `current !== "" && !olderRollback`; else set `rollbackRef.current = { sessionKey, seq, text }` and call `setComposerDraft(text)`.
  - In `submitComposerDraft`, next to `const previousDraft = composerDraft;`, add `const sendSeq = ++sendSeqRef.current;` and `const sendSessionKey = targetKey(sessionTarget);`.
  - In the `!nextState` branch, replace the `composerDraftRef.current === ""` block with `restoreSentText(sendSessionKey, sendSeq, previousDraft);`.
  - In the state branch, replace the `composerDraftRef.current === ""` block with `restoreSentText(sendSessionKey, sendSeq, returnedToComposer ? previousDraft : nextState.composerDraft);`. Replace the comment above it with one line: `// Puts the text back unless the user typed meanwhile or a newer send's text is back.`
- [x] 2.3 `apps/desktop/src/app/App.tsx`: take `windowComposerError` from `useSessionComposer(...)`, and pass `lastError={windowComposerError ?? (snapshot.lastErrorShownInline ? undefined : snapshot.lastError)}` to the thread composer (today line ~1213).
- [x] 2.4 `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`, `startThread`: in the `failed` branch, after `dismissAction(key);`, add `if (surfaceGenerationRef.current !== generation) return;`.
- [x] 2.5 `apps/desktop/tests/core/composer-image-limits.spec.ts`: delete `recordPushedRevision`, `waitForThreadViewedPush`, their comment, and their two calls in the first test. The first test must still pass.

## 3. Checks

- [x] 3.1 Run each scenario's `Verified by` command. Run the four new tests with `--repeat-each=5` once; all must pass.
- [x] 3.2 Run `composer-image-limits.spec.ts`, `composer-error-owner.spec.ts`, `composer-responsive-actions.spec.ts`, `composer-draft-sync.spec.ts`, `new-thread-start.spec.ts`, `tree-command.spec.ts` and `composer-drag-drop.spec.ts` under `tests/core`; all must pass.
- [x] 3.3 Run `pnpm check` from the repository root; it must pass.

## Review fix round 1

- [x] R1.1 Accepted, rule 1 (demonstrated defect, data loss): the rollback rule treats a user edit as rollback-owned when the text matches. The reviewer's Electron run on unmodified product code ended with "second attempt" after the user edited and retyped "first attempt". Fix: a rollback owns the composer only while no window change of the composer text happened after it.
  - `apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts`: before the `return`, add `const readComposerEditCount = useCallback(() => localEditGenerationRef.current, []);` and return `readComposerEditCount` next to `setComposerDraft`.
  - `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`:
    - Add to `UseSessionComposerParams`, after `composerDraftRef`: `/** Rises on every change of the composer text made in the window, typing included. */` and `readonly readComposerEditCount: () => number;`. Destructure it after `composerDraftRef`.
    - Change the `rollbackRef` type to `{ sessionKey: string; seq: number; text: string; editCount: number } | undefined`.
    - In `restoreSentText`, add `last.editCount === readComposerEditCount() &&` to `olderRollback`, before `current === last.text`. Keep the text check.
    - Swap the last two lines so the count is read after the edit: `setComposerDraft(text);` then `rollbackRef.current = { sessionKey, seq, text, editCount: readComposerEditCount() };`. `setComposerDraft` raises the count when the text changes, so reading it first would make the next check fail.
  - `apps/desktop/src/app/App.tsx`: take `readComposerEditCount` from `useComposerDraftSync(...)` and pass it to `useSessionComposer({ ... })` after `composerDraftRef`.
  - Test, in `apps/desktop/tests/core/composer-responsive-actions.spec.ts` right after "an older failed send and a newer rejected send": "a newer rejected send does not replace text the user retyped". Copy that test with `launchThread("composer-rollback-retype")`. After `await expect(composer).toHaveValue("first attempt");` add `await composer.fill("editing first attempt");` and `await composer.fill("first attempt");`. Keep the release and the alert check. Replace the last two checks with: `await ping(window);`, the two-`requestAnimationFrame` `window.evaluate` wait from "a held send shows progress and a second send runs nothing" (with its comment), then `await expect(composer).toHaveValue("first attempt");`. Do not check main's saved draft: main saves the rejected text as the draft, as before this change (design.md, review bar). It fails before the fix: the composer shows "second attempt".
  - Commit the spec edits under `openspec/changes/window-owned-composer-errors/` (new scenario in `specs/composer-send/spec.md`, design.md, this section) with the fix.
  - Run both scenario commands of `composer-send` with `--repeat-each=4`, then `composer-responsive-actions.spec.ts` and `composer-draft-sync.spec.ts` in full.
