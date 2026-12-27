## 1. Shared core viewport

- [x] 1.1 Add `crates/pi-client-core/src/viewport.rs` exactly as design.md Decision 1 says, and `pub mod viewport;` in `lib.rs`. Write `crates/pi-client-core/tests/viewport.rs` first. It covers the scenario "A size change while the user scrolls never pins the view to the bottom": one test per change in that scenario, plus a test that `button` gives `Hidden` at 40 and `Latest` at 41 when not following. Run `cargo test -p pi-client-core --test viewport`.
- [x] 1.2 Extend the shared suite in `crates/pi-client-core/src/testing/suite.rs`. Add to `Surface`: `fn view_at(&mut self, remaining: f64, following: bool)` (the view now sits `remaining` from the bottom, following or not), `fn jump_button(&mut self) -> JumpButton` (the decision for the current rows), `fn follows(&self) -> bool`, and `fn to_bottom_requests(&self) -> u32`. Add the cases `jump_button_shows_away_from_the_bottom_and_says_when_new_content_arrived` and `own_send_brings_the_view_to_the_bottom_and_follows_again`, exactly as the two scenarios say, and their `#[test] fn suite_...` lines in `client_core_suite!`. Add both names to the required list in `scripts/check-client-core-suite.mjs`.

## 2. Window core

- [x] 2.1 In `crates/pi-client-wasm`: `DesktopEffect::JumpToLatest`, the `viewport` field, `send_begin` pushing `JumpToLatest` first, `card_answer_begin`, `viewport_button`, and the wasm exports `cardAnswerBegin` and `viewportButton` (design.md Decision 2).
- [x] 2.2 Implement the new `Surface` methods in `crates/pi-client-wasm/tests/client_core.rs`. The window adapter keeps `following` and `remaining` itself, as the hook does: `view_at` stores them; `jump_button` calls `viewport_button` with the shown thread key, the stored values and the marker `"{rows}:{last row}"`; a `JumpToLatest` effect in any result sets `following = true`, `remaining = 0` and counts one request.
- [x] 2.3 In `apps/desktop/contracts/client-core.ts`: the `jump-to-latest` effect kind, `JumpButton`, `cardAnswerBegin()` and `viewportButton(...)`.

## 3. Desktop views

- [x] 3.1 Write `apps/desktop/tests/core/timeline-jump.spec.ts` with the two tests named in the desktop scenarios. Use `seedTranscriptMessages`, `scrollTimelineAwayFromBottom`, `getTimelineScrollMetrics`, `streamAssistantDeltas` and `selectSession` from `tests/helpers/electron-app.ts`; the running snapshot setup of `tests/core/queued-messages.spec.ts`; `askWithRecord` and `answerCard` from `tests/helpers/question-cards.ts`; and the failed-transcript setup of "keeps the shell usable when only the selected transcript hydrate rejects" in `tests/core/hydrate-recovery.spec.ts`. The steer shortcut is Cmd+Enter (`desktopShortcut("Enter")` style, see `handleComposerKeyDown`).
- [x] 3.2 Change `use-timeline-viewport.ts`, `conversation-timeline.tsx`, `use-session-composer.tsx` and `App.tsx` as design.md Decision 3 says.
- [x] 3.3 In `apps/desktop/tests/core/timeline-pinning.spec.ts`, change the three `expect(window.getByTestId("timeline-jump")).toHaveCount(0)` that run while the view is more than 100 px from the bottom (in "restores a thread's saved off-bottom scroll position after switching sessions" and twice in "keeps the mid-thread viewport stable when the composer grows away from the bottom") to `toHaveText("Jump to latest")`. Leave the ones at the bottom as they are.
- [x] 3.4 Run `node scripts/check-client-core-owner.mjs`. Lower the entries of the touched files with `--write`. The diff of `scripts/client-core-ratchet.json` must hold only lower numbers.
- [x] 3.5 Run both desktop scenario checks, `timeline-pinning.spec.ts`, `timeline-viewport.spec.ts` and `streaming-publish.spec.ts` in the Core lane.

## 4. Phone

- [x] 4.1 Write `crates/pi-remote-core/tests/scroll.rs` for the scenario "The phone core jumps on its own sends only and renders scroll events only on change". Use the helpers in `crates/pi-remote-core/tests/common`.
- [x] 4.2 In `crates/pi-remote-core`: the `viewport` field, the events `TranscriptGeometry`, `TranscriptPhase`, `JumpToLatest`, `ScrollPhaseView`, the calls in `open_thread`, `act` and `answer`, the button refresh and the quiet rule in `update`, and `ThreadView.scroll` (design.md Decision 4). Regenerate the Swift types with `node apps/ios/scripts/ios.mjs generate`.
- [x] 4.3 Implement the new `Surface` methods in `crates/pi-remote-core/tests/client_core.rs`. After `open`, the adapter sends a first `TranscriptGeometry` at the bottom (`top 0, bottom 800, content 800`), because the core ignores a first sample. `view_at` with `following` sends a geometry whose content grew by `remaining` in idle phase; without `following` it sends `TranscriptPhase` interacting, a geometry whose top moved up so that it is `remaining` from the bottom, then `TranscriptPhase` idle. `jump_button`, `follows` and `to_bottom_requests` read the view and the model.
- [ ] 4.4 Change `apps/ios/Pi/Views/ThreadScreen.swift` as design.md Decision 4 says.
- [ ] 4.5 Add `DesktopE2ETests.testScrollAnchoring` in `apps/ios/PiUITests/DesktopE2ETests.swift` and the Playwright test "the simulator app jumps to the latest, keeps a drag during a stream and lands a send at the bottom" in `apps/desktop/tests/production/ios-app.spec.ts`, following "the simulator app pairs, follows a thread and reconnects". The scripted reply answers "fill" with the text "Line 1" to "Line 120", one per paragraph; "stream" with `{ stream: ["Streamed 1\n\n", ..., "Streamed 60\n\n"], intervalMs: 250 }`; anything else with "Scripted reply". Run it, `node apps/ios/scripts/ios.mjs build` and `pnpm check:ios`.

## 5. Close

- [ ] 5.1 Run every scenario's `Verified by` command, `pnpm check`, `pnpm check:rust` and `cargo test -p pi-remote-core`, and fix what fails.
