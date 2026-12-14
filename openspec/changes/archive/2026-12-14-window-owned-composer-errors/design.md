## Context

Written against `jk` at d2fc16eb. The specs state behaviour. Paths and names appear here and in `tasks.md`.

- The thread composer's banner (`composer-error-banner` in `composer-surface.tsx`) gets `snapshot.lastErrorShownInline ? undefined : snapshot.lastError` from `App.tsx`. `snapshot` is the window's copy of main's state.
- `use-session-composer.tsx` writes window errors into that copy with `setSnapshot`: `setComposerLimitError` (drop, paste, clipboard image errors) and the `/tree` parse error in `submitComposerDraft`. A state push from main replaces the copy, and main's `lastError` does not hold these messages.
- The New thread screen already keeps its errors in its own React state (`composerError` in `use-new-thread-controller.tsx`). Bug 1 does not affect it.
- `startThread` in `use-new-thread-controller.tsx` captures `surfaceGenerationRef.current` as `generation`. `resetSurface` raises it when New thread opens again. The success path returns when the generation changed. The failure path does not check it.
- A send's answer in `submitComposerDraft` puts text back only when `composerDraftRef.current === ""`. A send to an idle thread stops being pending once the thread shows running, so a second send can start while the first is unanswered.

## Decisions

### Window errors live in the window

- `useSessionComposer` gets one React state: `windowError: { sessionKey: string; message: string } | undefined`. `sessionKey` is `${workspaceId}:${sessionId}` of the thread that was open when the error was set. The state is not part of `DesktopAppState`, so a push cannot touch it. This follows the renderer-owned UI state direction of TASK-204 and TASK-281.
- The hook returns `windowComposerError`: the message when `windowError.sessionKey` equals the open thread's key, otherwise undefined.
- `setComposerLimitError` and the `/tree` parse error set `windowError` and no longer call `setSnapshot`. The hook then has no use of `setSnapshot`.
- **Per thread.** The error is set for `latestTargetRef.current` (limit errors) or the send's target (`/tree`). The existing `useLayoutEffect` on `[workspaceId, selectedSessionId]` also clears `windowError`. So selecting another thread clears it, and coming back does not show it. The key check in `windowComposerError` stops it from showing under the next thread for the one render before that effect runs.
- **Clears** (the user's decision), each only when the stored key is the action's thread:
  - Send: in `submitComposerDraft`, after the guards that return early (pending send, no input, MCP card, model selection) and before the `/tree` parse. A `/tree` error then sets the new message.
  - Accepted attachment, drop or paste: `addComposerAttachmentsToSession` clears on a `succeeded` outcome. Main rejects a bad attachment with `actionError`, which makes the outcome `failed`.
  - Accepted attachment, picker: `handlePickAttachments` clears on a `succeeded` outcome whose state holds an attachment id that was not in the composer before the pick. A cancelled dialog also succeeds, so the id check is needed.
  - Thread switch: the layout effect above.
  - Typing and state pushes clear nothing. There is no close button.
- **Which error the banner shows.** `App.tsx` passes `windowComposerError ?? (snapshot.lastErrorShownInline ? undefined : snapshot.lastError)`. The window error wins because it comes from the user's last action in this window. Today the window error also replaces main's error, until the next push. Showing both would need a second banner. Nobody asked for that.
- **No promise that main's error comes back.** The contract does not say main's error shows again after the window error clears. Every clear action also clears main's error in main: an accepted attachment calls `clearConversationError`, a send starts a new request, and spike 8 shows that main drops a thread's run-failure error when the user returns to it. Changing that is out of scope (which errors main sets). If main still holds an error after a clear, the banner shows it, because the `??` falls through.

### Late failed New thread start

- In `startThread`, the `failed` branch keeps `dismissAction(key)` and then returns when `surfaceGenerationRef.current !== generation`, before `setComposerError`. The key is per generation, so dismissing it never touches the newer screen's status.

### Rollback race

- One counter `sendSeqRef` in `useSessionComposer`. Each `submitComposerDraft` that reaches `runStateAction` takes `++sendSeqRef.current` as its `sendSeq`. A single counter for all threads is enough, because the rule compares numbers only within one thread key.
- `rollbackRef: { sessionKey: string; seq: number; text: string } | undefined` remembers the last text a send's answer put into the composer.
- New helper `restoreSentText(sessionKey, seq, text)` replaces both `composerDraftRef.current === ""` checks:
  - `text === ""`: do nothing. This keeps the success path from wiping text that an older send's rollback put back. Today that path only ever wrote "" into an empty composer, so nothing else changes.
  - Restore when the composer is empty, or when it still holds an older send's rollback: `rollbackRef.current` has the same thread key, a smaller `seq`, the same text, and the same composer edit count. Then call `setComposerDraft(text)` and set `rollbackRef.current = { sessionKey, seq, text, editCount }`.
  - **Edit count, not text, decides who owns the composer** (review fix round 1). Equal text alone is not proof: a user who edits the restored text and types it back has the same string. `useComposerDraftSync` already counts every window change of the composer text in `localEditGenerationRef` (`setComposerDraft` and `clearComposerDraftForSubmit` raise it; typing, the slash and mention menus all go through `setComposerDraft`). It exposes the count as `readComposerEditCount()`. Any change after a rollback raises the count, so the rollback is no longer the owner. The text check stays, because a draft main pushes (extension editor text) changes the composer without raising the count.
  - Otherwise do nothing: the composer holds text the user typed, or a newer send's rollback.
- **Newer send wins.** The older text is replaced, not joined. A second send can only start once the first send's thread shows running, so pi has already taken the older message and shows it in the thread. The newer rejected text exists nowhere else. Text the user typed is never replaced. When the newer send fails first and the older one fails later, the older rollback keeps out too.
- Main is not changed. The spike showed that main stores the failed text as the saved draft without a draft sync, so the window's rollback is the only writer of the composer here. The draft autosave then saves the restored "second attempt" as main's draft.

## Spikes

All spikes ran in `/tmp/spike-281-17`, a `git archive` copy of d2fc16eb with its own `pnpm install` and build. The probe tests were throwaway files in that copy.

1. **Bug 3 on the current code.** Probe: the scenario's steps, using `installControlledDriver` from `composer-responsive-actions.spec.ts`. The composer ended with "first attempt", not "second attempt". After the first send failed, main's state had `composerDraft` "first attempt" and the same sync nonce as before, so main pushed no draft sync. The renderer rollback wrote the text.
2. **Bug 1 on the current code.** Probe: drop a too-large image on "Main", then rename "Other" with a `sessionUpdated` event. The banner was gone right after the sidebar showed the new name.
3. **Bug 2 on the current code.** Probe: hold `startThread` with `failWith: "late start failure"`, start, click New thread in the sidebar, type "new draft", release, then one ping and two animation frames. The banner showed "late start failure" on the new draft.
4. **Prototype of this design.** The decisions above, applied in the copy. `tsc --noEmit` for `apps/desktop` was clean. All four probes passed, also with `--repeat-each=3` and `--repeat-each=6`. The probe for scenario 1 also passed with an accepted drop instead of a pick.
5. **No regressions in the prototype.** 53 of 53 passed: `composer-image-limits`, `composer-error-owner`, `composer-responsive-actions`, `composer-draft-sync`, `new-thread-start`, `tree-command`, `composer-drag-drop`, `attach-image`, `clipboard-paste` and `transcript-annotations` under `tests/core`. "a failed send shows its error once, under the composer" still shows the `/tree extra` error in the banner.
6. **The image-limits workaround is not needed.** With `recordPushedRevision` and `waitForThreadViewedPush` removed, the first test of `composer-image-limits.spec.ts` passed 6 of 6 runs on the prototype. The backlog task records that it failed 7 of 20 runs before TASK-204.6 added the wait. Its `attachTinyAndClear` helper expects no banner after a pick, so it also checks the picker clear.
7. **Which checks fail on the current code.** The probes for scenarios 1 (at the push), 3 and 4 failed on d2fc16eb. The probe for scenario 2 also failed on d2fc16eb, but at its first step: the "thread viewed" push erased the first banner. Its clear steps would pass on the current code, because today a push clears everything. They guard the new code against an error that never clears or follows the user to another thread.
8. **Main's error under a window error.** Probe on the prototype: a `runFailed` event for "Main" shows "Provider rejected the request" in the banner. A too-large drop then shows the image error, and `getState().lastError` is still "Provider rejected the request". The rename push, typing and the accepted drop then behaved as in scenario 1, and the banner stayed gone for 1 s after the accepted drop. This passed 8 of 8 runs. On d2fc16eb the same probe failed at the push: the banner showed "Provider rejected the request". A second probe switched to "Other" and back to "Main". Main's `lastError` was undefined after the return in 8 of 8 runs, so main clears that error itself.
9. **Review fix round 1: retyped text.** Spike copy `/tmp/spike-281-17-r1` of the PR head cd1fe91b. The new test "a newer rejected send does not replace text the user retyped" failed on cd1fe91b (composer "second attempt", expected "first attempt"), as in the reviewer's log. With the edit count check it passed 4 of 4, and "an older failed send and a newer rejected send" passed 4 of 4. `tsc --noEmit` for `apps/desktop` was clean. 35 of 35 passed in `composer-responsive-actions`, `composer-draft-sync`, `composer-window-errors`, `composer-error-owner` and `transcript-annotations` under `tests/core`.

## Review bar

The checks prove, in the real Electron app:

- a window error shows in the banner instead of main's error while main still holds that error, and it survives an unrelated state push and typing (scenario 1);
- it clears on an accepted drop (scenario 1), on a send (scenario 2) and on a thread switch, and does not come back on return (scenario 2); the picker clear is checked by the existing `composer-image-limits.spec.ts` test;
- a late failed New thread start shows no error on a newer screen (scenario 3);
- the composer ends with the newer send's text in the older-fails-then-newer-rejected order, and main saves it as the draft (scenario 4);
- a newer rejected send does not replace text the user retyped to equal the older rollback text (scenario 5).

They leave out, as accepted risks:

- the paste and clipboard-image error paths and the `/tree` error path surviving a push; they use the same state and setter as the drop path;
- the reverse rollback order (newer send fails first);
- main's saved draft after a newer rejected send whose text was kept out because the user typed; main saves the rejected text as the draft, as before this change, and the window does not overwrite it;
- main's error showing again after a window error clears; main clears its own error on every clear action today (spike 8), so the contract does not promise it;
- a window error on a second window; the state is per window by construction;
- the banner's look and any animation.
