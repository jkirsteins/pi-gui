## 1. Bring the branch up to date

- [x] 1.1 Merge `origin/jk` into this branch (no rebase). The branch is far behind and does not have `crates/pi-client-core` yet.

## 2. Reproduce the race in the core

- [x] 2.1 Create `crates/pi-client-core/tests/draft_submit.rs`. Start it with a `//!` doc line: the crate builds tests with `-D missing-docs`. Add the test `a_draft_save_from_before_a_send_does_not_bring_the_sent_text_back`. Set up a `DraftSync` for thread `ws:a` with `set_selected` and `select("", 1, None)`. Then `edit("sent text")` and `timer_fired()` to get the save id. Loop over the sources "persist", "state" and "command", and for each check both orders (two fresh `DraftSync` values), using that source in every `host_snapshot` call:
  - Order A: `save_done(id, Some("sent text"), Some("ws:a"))`, `clear_for_submit()`, `host_snapshot("sent text", 2, source)`.
  - Order B: `clear_for_submit()`, `host_snapshot("sent text", 2, source)`, `save_done(id, Some("sent text"), Some("ws:a"))`.
  - In both: the late snapshot's `show` is not `Some("sent text")`, `text()` is "", and after `host_snapshot("", 2, source)` `text()` is still "".
- [x] 2.2 Add `typing_after_a_send_lets_host_drafts_in_again` to the same file: send as above (order A), then `edit("next")`, `timer_fired()`, `save_done(id2, Some("next"), Some("ws:a"))`, then `host_snapshot("sent text", 3, Some("persist"))`. Assert `text()` is "sent text".
- [x] 2.3 Add `the_sent_text_is_still_taken_in_another_thread_and_from_other_sources`: (a) send as in order A, then `set_selected(ws:b)`, `select("", 2, None)`, `host_snapshot("sent text", 3, Some("persist"))`; assert `text()` is "sent text". (b) On a fresh sent `DraftSync` in `ws:a`, `host_snapshot("sent text", 2, Some("extension-editor-text"))`; assert `text()` is "sent text".
- [x] 2.4 Run `cargo test -p pi-client-core --test draft_submit` and confirm test 2.1 fails before the fix.

## 3. Fix in the core

- [x] 3.1 In `crates/pi-client-core/src/drafts.rs`, add to `DraftSync` the field `sent: Option<(String, String)>` (thread key, sent text) with a doc comment.
- [x] 3.2 In `clear_for_submit`, set `self.sent = Some((self.selected_key(), std::mem::take(&mut self.text)))` in place of `self.text.clear()`.
- [x] 3.3 In `edit` (after the text changed), set `self.sent = None`. Do not reset it in `select`: the guard checks the thread key.
- [x] 3.4 In `host_snapshot`, inside the `nonce != self.handled_nonce` branch, before the `awaiting` / adopt checks: when the source is "persist", "state" or "command", `sent` names the selected key, and `host_draft` equals the sent text, adopt nothing (keep the nonce recorded).
- [x] 3.5 Run every scenario's `Verified by` command in `specs/shared-client-core/spec.md`. Then run `pnpm check:rust`. Commit with this change folder and push. Open a draft pull request with `--base jk`.

## Review fix round 1

- [x] R1.1 (finding 1, accepted, rule 1: a failing test). An echo of the sent text must still settle a pending open of the sending thread.
  - Problem: in `DraftSync::host_snapshot` (`crates/pi-client-core/src/drafts.rs`), when `sent_before` is true the branch does nothing. It consumes the nonce but never takes `self.awaiting`. If the window reopened the sending thread with "pending-selection" and the host's answer is a new-nonce "state" snapshot holding the sent text, the open never settles. `awaits_host()` stays true, so composer actions have no target and later drafts are never saved.
  - Fix: do not skip the branch. Treat the echoed text as the empty draft the send left. Replace the `if sent_before { ... } else if let Some(awaiting) ...` chain with:
    ```rust
    // Text saved before the send counts as the empty draft the send left.
    let host_draft = if sent_before { "" } else { host_draft };
    if let Some(awaiting) = self.awaiting.take() {
        outcome.show = self.resolve(&awaiting, host_draft);
    } else if should_adopt_composer_snapshot(source, local_edit_pending) {
        self.acknowledged = self.edits;
        self.pending = None;
        host_draft.clone_into(&mut self.text);
        outcome.show = Some(host_draft.to_owned());
    }
    ```
    Keep the `sent_before` computation as it is (it still reads the real `host_draft`). Leave `self.persisted` as set above (the real host draft). Change nothing else.
  - Regression test: add `an_echo_of_the_sent_text_still_ends_an_open_of_the_sending_thread` to `crates/pi-client-core/tests/draft_submit.rs`. Steps: `sent()` (send "sent text" in `ws:a`); `set_selected(ws:b)`, `select("", 3, Some("selection"))`; `set_selected(ws:a)`, `select("", u64::from(u32::MAX), Some("pending-selection"))`; assert `awaits_host()`; `host_snapshot("sent text", 4, Some("state"))`; assert `text()` is "" and `!awaits_host()`; `host_snapshot("", 4, Some("state"))`; `edit("next")`; assert `timer_fired()` contains a `DraftEffect::Save`. It fails on 5ab2f4184 (the open never settles) and passes with the fix. The designer ran it in scratch: before FAILED, after passed. It runs in scenario 3's command; it is a regression test, not a new scenario.
- [x] R1.2 (finding 2, accepted, rule 3: the check missed a broadened guard that the review bar covers). Prove that the guard compares the text.
  - Rename the test `the_sent_text_is_still_taken_in_another_thread_and_from_other_sources` to `the_guard_takes_only_the_sent_text_of_the_sending_thread`. Keep its two cases (a) and (b). Add case (c): for each source in "persist", "state" and "command", on a fresh `sent()` `DraftSync`, `host_snapshot("different draft", 2, Some(source))`; assert the outcome's `show` is `Some("different draft")` and `text()` is "different draft".
  - Why it fails before the fix: it does not fail on the PR head (the PR compares the text). It fails on the reviewer's mutant that drops every non-empty draft of the sending thread; the designer ran that mutant with the R1.1 fix applied and case (c) failed.
  - Contract: the designer already reworded the scenario "The guard does not reach another thread, another source or another text" in `specs/shared-client-core/spec.md` and changed its Verified by command to the new test name. Commit that spec edit with this fix.
- [x] R1.3 Run every scenario's Verified by command in `specs/shared-client-core/spec.md`, then `pnpm check:rust`. Commit and push.
