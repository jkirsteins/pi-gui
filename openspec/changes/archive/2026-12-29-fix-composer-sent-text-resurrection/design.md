## Context

The draft logic for the desktop window moved into the shared client core (`crates/pi-client-core/src/drafts.rs`, `DraftSync`). The window calls it through `crates/pi-client-wasm` (`draft_clear_for_submit`, `draft_host_snapshot`). The TypeScript hook `use-composer-draft-sync.ts` only passes data through.

The race, on current `jk` (commit 5fd1216ad):

1. The user types. After 350 ms the core emits a save. Main stores the text, sets a new sync nonce with the source "persist", and queues a state push.
2. The user presses Enter before that push arrives. `DraftSync::clear_for_submit` empties the text and sets `acknowledged = edits`.
3. The push arrives. `DraftSync::host_snapshot` sees a new nonce and no pending edit, so `should_adopt_composer_snapshot` returns true and the old text is shown.
4. Main clears its draft with `composerDraftsBySession.delete` (`apps/desktop/electron/conversation/app-store-composer.ts:1105` and `:1912`) and sets no new nonce. The window never sees the empty draft. A second Enter sends the text again.

Phone: the phone core (`crates/pi-remote-core/src/app.rs`) keeps drafts in `pi_client_core::drafts::Drafts`. They change only on local typing (`Event::EditDraft`, app.rs:1628), a failed send putting text back (app.rs:914, :1515) and a send (app.rs:1444). The iOS shell sends `editDraft` on every change with no debounce (`apps/ios/Pi/Views/ComposerBar.swift:53`). No host draft update reaches the phone composer, so the race cannot happen there.

## Goals / Non-Goals

**Goals:**
- After a send, a late draft update from before the send never brings the sent text back on desktop.
- The fix lives in the core, so any surface that uses `DraftSync` gets it.

**Non-Goals:**
- No main process change. Main may keep clearing without a new nonce.
- No change to how drafts are saved while typing, restored on thread switch, or kept on a failed send.
- No phone change (not affected) and no other epic slice.

## Decisions

1. **Guard by the sent text, not by time or by the send reply.** `DraftSync` gets a field `sent: Option<(String, String)>` holding the thread key and the text the send took. `clear_for_submit` sets it. `host_snapshot` does not adopt the text when the source is "persist", "state" or "command", the thread is the one shown, and the host draft equals the sent text. It still records the nonce, so the update is handled once. See decision 4 for how it does not adopt it.
   - Why: a late update can carry only text that was typed before the send. Comparing text needs no timing assumption about pushes and IPC replies, and no new call from TypeScript.
   - Rejected: end the guard when the send reply arrives. That needs a new call from the shell and assumes the push always arrives before the reply.
   - Rejected: make main publish the cleared draft with a new nonce. That is a main change in TypeScript, and the core guard alone already fixes the bug.
2. **The guard ends when the text changes.** `edit` sets `sent` to None. After that the old adoption rules apply. A thread change does not need to end it: the guard checks the thread key, so it never affects another thread.
3. **Same sources as `should_adopt_composer_snapshot`:** "persist", "state" and "command". Other sources are not guarded. The bound test uses "extension-editor-text" as the example.
4. **An echo of the sent text counts as an empty draft, it is not skipped** (review round 1). The core still runs its normal flow with the host draft "" instead. So a pending open of the sending thread still settles, and its typed text is kept.

## Spikes

All spikes ran in a scratch checkout of `origin/jk` (5fd1216ad) outside the worktree.

- **Reproduction (fails before the fix).** A core test `crates/pi-client-core/tests/draft_submit.rs`. The test `a_draft_save_from_before_a_send_does_not_bring_the_sent_text_back` covers both orders (save reply before and after the late push) for each source "persist", "state" and "command". It failed on unmodified `jk` (`left: Some("sent text")`).
- **Prototype fix.** The `sent` guard above (about 15 lines in `drafts.rs`, no reset in `select`). Results of the three `draft_submit` tests:

  | Test | Before fix | After fix |
  |---|---|---|
  | `a_draft_save_from_before_a_send_does_not_bring_the_sent_text_back` | fails | passes |
  | `typing_after_a_send_lets_host_drafts_in_again` | passes | passes |
  | `the_guard_takes_only_the_sent_text_of_the_sending_thread` (renamed in review round 1) | passes | passes |

  The last two pass before the fix because today's code adopts everything. They guard the bounds of the fix. Mutation check: a fix without the thread key check, and a fix that guards every source, each make the bound test fail.
- **Full suites with the fix.** `cargo test -p pi-client-core -p pi-client-wasm -p pi-remote-core --all-features` passed in full.
- **Electron spec with the fix.** `apps/desktop/tests/core/composer-draft-sync.spec.ts`, after `pnpm build`: 10 passed, 2 failed. The 2 failures are "a slow send that fails keeps its text and its error" and "a failed send keeps its text when its earlier draft save is still on the way". Both time out waiting for the Send button to be enabled. They fail in the same way on unmodified `jk` (rebuilt and rerun), because these tests seed no model. This failure is outside this change and is tracked in TASK-473.33. The desktop scenario therefore leaves them out with `--grep-invert`. Failed-send behaviour stays covered at core level by `pi-client-wasm` `a_failed_send_is_kept_when_its_text_cannot_go_back` and the `client_core` suite.
- **An earlier spike on the old desktop code** (before the core existed) held the real state push in Electron and showed the same resurrection in the window. It confirms the race is real in the app, not only in the model.

## Risks / Trade-offs

- [Another window sets the draft to exactly the sent text before the user types again] -> that update is ignored. This is rare and harmless: the user just sent that text.
- [Main hands back a failed send's text with source "command"] -> the guard may ignore that push. The send reply still puts the text back through `send_settled` -> `restore` -> `edit`. The existing failed-send tests in scenario 3 (for example `a_failed_send_is_kept_when_its_text_cannot_go_back`) check that a failed send keeps its text.

## Review bar

The scenario checks prove the core rule: a late "persist", "state" or "command" update equal to the sent text is not adopted, the same text is still adopted in another thread and from another source, the guard ends on the next edit, and the existing core, wasm, phone core and Electron draft tests still pass.

They leave out these accepted risks:
- The real Electron timing of a held state push is not reproduced in a desktop test. The core test models it with explicit calls.
- The two failed-send Electron tests that already fail on `jk` are not run. Failed-send behaviour is checked at core level only.
- Rendering and focus of the composer are not checked.

## Open Questions

- None. The two failed-send Electron tests that are broken on `jk` are tracked in TASK-473.33.
