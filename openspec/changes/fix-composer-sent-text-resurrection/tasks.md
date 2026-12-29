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
