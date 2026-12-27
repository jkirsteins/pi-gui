## Context

Backlog task TASK-473.9, under epic TASK-473 ("pi-gui feels local"). It absorbs TASK-348 and TASK-360.47. The user confirmed the understanding on a card before design. No subtask of the epic merges with only one surface done.

Today:

- Desktop: `apps/desktop/src/features/conversation/hooks/use-timeline-viewport.ts` is the only writer of the timeline scroll position. Its state is `following` or `reading` (with a row anchor), plus `restoring` on a thread switch. Any upward wheel delta, an upward key, or a press on the scrollbar edge switches to `reading` at once (`intent(true)`). Reaching the real bottom switches back to `following`. At the end of its main layout effect it builds a content marker from the last content row and sets `newActivity` when the marker changes while reading. `showJumpToLatest` is `newActivity`. Only the `timeline-jump` button in `conversation-timeline.tsx` calls `jumpToLatest`.
- Desktop sends: `submitComposerDraft` in `use-session-composer.tsx` calls `windowCore.sendBegin` for send, queue (`deliverAs: "followUp"`) and steer. A card answer from the composer calls `answerCard` and never calls the core.
- Phone: `apps/ios/Pi/Views/ThreadScreen.swift` pins to the bottom in `onScrollGeometryChange` when the content or container size changed and the old sample was at the bottom. It cannot see a drag. There is no jump button.
- Rule: `openspec/specs/shared-client-core/spec.md`, "New client features go into the core". `scripts/check-client-core-owner.mjs` fails `pnpm check` when the decision or React state count of any guarded TypeScript file differs from `scripts/client-core-ratchet.json`. The count is per file and exact: a lower count is written down with `--write`, a higher count is a failure.

## Goals / Non-Goals

**Goals:** the confirmed understanding, and the acceptance criteria of TASK-473.9: an own send brings the user's row into view on both surfaces; a jump-to-latest button whenever the view is not at the bottom; a size change at the start of a drag does not scroll to the bottom.

**Non-Goals:**

- A keyboard shortcut for the button (TASK-348 #4 asked for one; the user dropped it).
- Jumping on a message from another device or thread.
- Changes to how the desktop timeline virtualizes and measures rows, and how thread positions are saved and restored.
- "Scrolling during the jump stops it" (TASK-348 #6). The desktop jump is instant, so there is no jump in progress to stop. The phone calls `scrollTo(edge:)` with no animation added; a phone jump that animates is an accepted risk (Review bar).
- A down-arrow icon or a badge count. The button is text.

## Decisions

### 1. One viewport module in the shared core

New file `crates/pi-client-core/src/viewport.rs`, exported as `pub mod viewport;` from `lib.rs`. It has no dependencies.

```rust
/// More than this far from the bottom (px on the desktop, points on the phone), the button shows.
pub const BUTTON_TOLERANCE: f64 = 40.0;
/// At most this far from the bottom, the view is at the bottom.
pub const AT_BOTTOM: f64 = 1.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum JumpButton { #[default] Hidden, Latest, NewActivity }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScrollPhase { Idle, Tracking, Interacting, Decelerating, Animating }

/// One sample of the phone's scroll view, in points.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Geometry { pub top: f64, pub bottom: f64, pub content: f64 }

pub struct Viewport {
    thread: Option<String>,   // the thread shown
    content: Option<String>,  // the marker of the last content row seen
    new_activity: bool,
    following: bool,          // used by the phone; starts true
    user_scrolling: bool,     // used by the phone
    last: Option<Geometry>,   // used by the phone
    to_bottom: u32,           // rises on each request to go to the bottom
    button: JumpButton,       // the last decision
}

impl Viewport {
    pub fn new() -> Self;                       // following = true, everything else empty
    /// Another thread is shown: forget its marker, its new activity and its geometry; follow.
    pub fn show(&mut self, thread: &str);       // no-op when `thread` is the thread shown
    /// Decides the button. `following` is the surface's follow state, `remaining` the distance to the bottom,
    /// `content` the marker of the last content row. Calls `show(thread)` first.
    pub fn button(&mut self, thread: &str, following: bool, remaining: f64, content: &str) -> JumpButton;
    /// An own send or a button tap: follow, clear new activity, hide the button, raise `to_bottom`.
    pub fn follow(&mut self);
    /// Phone: the scroll phase changed.
    pub fn phase(&mut self, phase: ScrollPhase);
    /// Phone: a geometry sample. True (and `to_bottom` raised) when the view must go to the bottom now.
    pub fn geometry(&mut self, sample: Geometry) -> bool;
    pub fn following(&self) -> bool;
    pub fn to_bottom(&self) -> u32;
    pub fn last_button(&self) -> JumpButton;
    pub fn last_geometry(&self) -> Option<Geometry>;
}
```

Rules, exactly:

- `button`: after `show(thread)`; if `following`, `new_activity = false`; else if `self.content` is `Some` and differs from `content`, `new_activity = true`. Then `self.content = Some(content)`. The result is `Hidden` when `following` or `remaining <= BUTTON_TOLERANCE`; else `NewActivity` when `new_activity`; else `Latest`. Store it in `self.button`.
- An empty or too-short transcript has `remaining` 0, so it is `Hidden` with no extra rule.
- `phase`: `user_scrolling = matches!(phase, Tracking | Interacting | Decelerating)`. `Animating` is a scroll the app made.
- `geometry(new)`: `old = self.last.replace(new)`. With no `old`, return false. `resized = old.content != new.content || (old.bottom - old.top) != (new.bottom - new.top)`. `moved_up = new.top < old.top - 0.5`. `remaining = (new.content - new.bottom).max(0.0)`.
  - If `resized && self.following && !self.user_scrolling && !moved_up`: when `remaining > AT_BOTTOM`, raise `to_bottom` and return true; else return false. `following` stays true.
  - Otherwise: `following = remaining <= AT_BOTTOM`, return false.

Why the top-edge check: TASK-360.47 says a stream update can land in the same geometry change as the first move of a drag, before the phase change reaches the view. A growing transcript keeps the top edge where it is; a drag toward older rows moves it up. So the core refuses to pin when either the phase or the top edge shows the user. A shrinking container (the keyboard) keeps the top edge too, so it still pins, as today.

Why `following` lives in the core only for the phone: the desktop hook already owns `following`/`reading`, with row anchors that are part of the virtualized timeline, which this change must not touch. Its input handlers leave `following` synchronously on the first upward wheel, key or scrollbar press, before any later size change is applied, so the desktop never pins during a drag. The existing test "small upward wheel input escapes bottom while typing and streaming overlap" proves this. The desktop passes its `following` into `button`.

### 2. The window (`crates/pi-client-wasm`, `contracts/client-core.ts`)

- `DesktopEffect` gets `JumpToLatest`, serialized `{ "kind": "jump-to-latest" }`.
- `DesktopClient` gets a field `viewport: Viewport`.
- `DesktopClient::send_begin` calls `self.viewport.follow()` and pushes `DesktopEffect::JumpToLatest` as the first effect. This covers send, queue and steer, because all three call `sendBegin`.
- New `DesktopClient::card_answer_begin(&mut self) -> Out`: calls `self.viewport.follow()` and returns `Out { show: None, effects: vec![JumpToLatest] }`.
- New `DesktopClient::viewport_button(&mut self, thread: &str, following: bool, remaining: f64, content: &str) -> JumpButton`.
- wasm exports on `ClientCore`: `cardAnswerBegin(): string` (JSON `Out`) and `viewportButton(thread, following, remaining, content): string`, which returns `"hidden"`, `"latest"` or `"new-activity"`.
- `contracts/client-core.ts`: add `{ readonly kind: "jump-to-latest" }` to `DesktopEffect`; add `export type JumpButton = "hidden" | "latest" | "new-activity"`; add `WindowCore.cardAnswerBegin(): CoreResult` and `WindowCore.viewportButton(thread: string, following: boolean, remaining: number, content: string): JumpButton`. Both are one-line calls with no decision.

### 3. The desktop views

`use-timeline-viewport.ts`:

- Remove `activityMarker` and `newActivity` from the model, and their resets on a thread switch.
- Replace `const [showJumpToLatest, setShowJumpToLatest] = useState(false)` with `const [jumpButton, setJumpButton] = useState<JumpButton>("hidden")`.
- At the end of the main layout effect, keep building `marker` as today. Replace the two `newActivity` lines and `setShowJumpToLatest(...)` with:
  `setJumpButton(windowCore.viewportButton(current.key, destination(current.state).kind === "following", pane.scrollHeight - pane.scrollTop - pane.clientHeight, marker));`
- Return `jumpButton` instead of `showJumpToLatest`.
- The scroll handler already calls `schedule()`, which renders again and runs this effect, so every user scroll gets a new decision. A restored off-bottom thread gets one on its first settled render.

`conversation-timeline.tsx`: the button renders when `!transcriptFailed && viewport.jumpButton !== "hidden"`. Its text comes from a module constant `const JUMP_LABELS = { latest: "Jump to latest", "new-activity": "New activity below" } as const;` indexed by `viewport.jumpButton`. Keep `className="timeline-jump"`, `data-testid="timeline-jump"`, `onClick={viewport.jumpToLatest}` and its sticky place in the pane. The text is its accessible name.

`use-session-composer.tsx`:

- New param `onJumpToLatest: () => void` in `UseSessionComposerParams`. `App.tsx` passes `viewport.jumpToLatest` (the viewport is created before `useSessionComposer`).
- Replace the `if`/`else if` chain inside `runSendEffects` with a handler table, so the file loses decisions:
  `const sendEffects: Partial<Record<DesktopEffect["kind"], () => void>> = { "undo-annotations": () => sentAnnotations?.undo(), "hide-attachments": renderAgain, "show-attachments": renderAgain, "jump-to-latest": onJumpToLatest };` and `for (const effect of result.effects) sendEffects[effect.kind]?.();`.
- In the card answer branch, right before `answerCard(...)`, add `for (const effect of windowCore.cardAnswerBegin().effects) answerEffects[effect.kind]?.();`, where `answerEffects` is a const next to `sendEffects` holding only `{ "jump-to-latest": onJumpToLatest }`. The table above removes three decisions and this loop adds one, so the file's count goes down by two.

Every touched TypeScript file must end with a count equal to or lower than its ratchet entry. Lower entries are written with `node scripts/check-client-core-owner.mjs --write`, and the diff of `scripts/client-core-ratchet.json` must show only lower numbers.

### 4. The phone (`crates/pi-remote-core`, `ThreadScreen.swift`)

Core:

- `Model` gets `viewport: Viewport`.
- New events in `effects.rs`: `TranscriptGeometry { top: u32, bottom: u32, content: u32 }` (whole points), `TranscriptPhase { phase: ScrollPhaseView }`, `JumpToLatest`. `ScrollPhaseView` is a new `#[repr(C)]` Facet enum with the five phases, mapped 1:1 to `ScrollPhase`.
- `open_thread` calls `self.viewport.show(&thread)`.
- `act` calls `self.viewport.follow()` after its checks pass and before it dispatches (so a blank or refused send does not jump). `answer` calls it after its checks pass, before `send_command`. `finish_queued_edit` does not.
- `JumpToLatest` calls `self.viewport.follow()`.
- `TranscriptGeometry` calls `self.viewport.geometry(...)`; `TranscriptPhase` calls `self.viewport.phase(...)`.
- After every event, `update` refreshes the button: `model.viewport.button(open, model.viewport.following(), remaining, &marker)`, where `remaining` comes from `last_geometry()` (0 when none) and `marker` is `"{index}:{text_len}:{streaming}"` of the last mirror entry ("" when none). With no open thread it does nothing.
- Quiet rule: `TranscriptGeometry`, `TranscriptPhase` are quiet unless `to_bottom` or the button differs from before the event. Every other event renders as today.
- `ThreadView` gets `scroll: TranscriptScrollView { button: JumpButtonView, to_bottom: u32 }`. `JumpButtonView` is `Hidden`, `Latest`, `NewActivity`.

Swift (`ThreadScreen.swift`) only measures and applies:

- `onScrollGeometryChange` maps to `TranscriptGeometry` with `UInt32(clamping: Int(value.rounded()))` of `visibleRect.minY`, `visibleRect.maxY` and `contentSize.height`, and sends it. The old pin logic in the action goes away.
- `onScrollPhaseChange { _, new in core.send(.transcriptPhase(phase: ...)) }` maps the five SwiftUI phases 1:1.
- `.onChange(of: thread.scroll.toBottom) { position.scrollTo(edge: .bottom) }`, with no animation.
- `.overlay(alignment: .bottom)` on the `ScrollView` holds the button when `thread.scroll.button != .hidden`: text "Jump to latest" or "New activity below", `accessibilityIdentifier("jump-to-latest")`, `.minTouchTarget()`, action `core.send(.jumpToLatest)`. The overlay sits on the scroll view, so the pills, queue and composer below it stay clear.

### 5. Reduced motion

The desktop jump is instant: it writes `scrollTop` directly and its CSS has no smooth scroll. A scenario checks this. The phone calls `scrollTo(edge:)` outside `withAnimation`, so no animation is added; no check measures this. Reduced motion needs no extra rule.

## Spikes

Run on this machine on 2026-12-27.

- `xcrun --sdk iphonesimulator swiftc -typecheck -target arm64-apple-ios18.0-simulator` on a file using `onScrollPhaseChange` with the cases `.idle, .tracking, .interacting, .decelerating, .animating`, `ScrollPosition(edge: .bottom)` and `scrollTo(edge: .bottom)`: these type-check for the app's deployment target, iOS 18.0. (The only error came from a deliberately wrong line.)
- `node scripts/check-client-core-suite.mjs`: "The suite of 7 tests passes on pi-remote-core and pi-client-wasm." The suite lane works, so new suite cases run on both surfaces.
- `scripts/check-client-core-owner.mjs` (read): the ratchet compares each file's count for equality, and counts `if`, `case`, `?:`, loops, `catch`, `&&`, `||`, `??` and the `&&=`-style operators. `?.` and `!==` do not count. This is why Decision 3 uses handler tables.
- The phone UI lane: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app pairs, follows a thread and reconnects"`. The first run in this worktree timed out at 15 minutes, because the first iOS build of the worktree ran inside the test's time. After `node apps/ios/scripts/ios.mjs build` (30 s when warm), the same command passed in 4.5 minutes. So the new phone test works here once the worktree has built iOS once.
- The desktop Core lane: `... timeline-viewport.spec.ts -g "small upward wheel input escapes bottom while typing and streaming overlap"` passed in 12 s. It is the desktop half of the drag scenario.
- `cargo test -p pi-client-core --test viewport` fails today with "no test target named viewport", so the check cannot pass before the test file exists.
- `Geometry` uses whole points as `u32` because no Swift-facing type of the phone core uses a signed or float field today; `UInt32(clamping:)` turns a rubber-band negative offset into 0.

## Risks / Trade-offs

- [Phone render cost] Geometry events fire on every scroll frame. -> They are quiet unless the decision changes, and a pin is asked only when the view is not already at the bottom.
- [Phone pin round trip] The pin now goes Swift -> core -> view -> `onChange`, so it lands one view update later than today. -> The phone already renders each stream update through the core; one more update is the same path.
- [Desktop `following` stays in the hook] Two places hold a follow state: the hook (desktop) and the core (phone). -> The rules that decide the button, the new-activity label and own sends are one copy in the core. The desktop drag rule is its existing intent handling, proven by an existing test.
- [Existing tests] Three assertions in `apps/desktop/tests/core/timeline-pinning.spec.ts` expect no `timeline-jump` while the view is more than 100 px from the bottom (after a restore, and in "keeps the mid-thread viewport stable when the composer grows away from the bottom"). This change makes the button show there, as the user asked. They change to expect the button with the text "Jump to latest".

## Review bar

The checks prove:

- The core's decisions: the button's show, hide and label rules with the 40 tolerance, new activity, thread switches, own sends on both surfaces through the same suite, and the phone pin rule for every phase and the top-edge case.
- Desktop, on the real Electron surface: the button's text and place inside the pane, hide near the bottom, new activity while streaming without moving the reader, the instant jump, a restored off-bottom thread, the short, empty and failed transcripts, and that send, queue, steer and a typed card answer bring the view to the bottom while a message from elsewhere does not.
- Phone, on the simulator with a real desktop: the button shows and hides, its labels, the tap, a send landing at the bottom, and repeated drags during a stream not snapping back.
- The window's TypeScript gains no logic (the ratchet).

The checks leave out (accepted risk):

- The exact frame order of SwiftUI's phase and geometry callbacks during a real finger drag. The simulator swipe and the core's top-edge rule cover it, but a real device is not tested.
- The look of the button: its styling, its exact position over the composer area, and dark mode.
- Reduced motion as a system setting.
- Whether the phone jump animates. The phone checks only that the target line is hittable after the jump.
- The phone with a failed transcript (the phone has no such state).
