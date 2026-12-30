## Why

Backlog task TASK-473.9 (epic TASK-473, "pi-gui feels local"). It absorbs TASK-348 (a jump-to-latest button whenever the view is not at the bottom) and TASK-360.47 (the phone bottom pin can fight a starting drag).

Today, on the desktop, any small upward scroll switches the transcript to "reading". Only the "New activity below" button brings the view back to the bottom, and a send never does. So a send while slightly scrolled up puts your own message out of sight. A quiet thread scrolled up shows no way back down at all. The phone has no jump button. Its bottom pin cannot tell a drag start from an idle size change, so a stream update that lands as you start a drag can snap you back to the bottom.

## What Changes

- The shared Rust client core (`crates/pi-client-core`) gets a viewport module. It decides, once for both surfaces:
  - an own send (send, queue, steer, or a card answer sent from the composer) brings the view to the bottom and the view follows new output again;
  - whether the jump-to-latest button shows (more than 40 px or points from the bottom, and not following);
  - whether the button says there is new activity below;
  - on the phone, whether a size change pins the view to the bottom (never while the user scrolls or when the view moved up).
- The desktop window uses it through `crates/pi-client-wasm`. The timeline hook only measures and scrolls. A send's core result carries a new `jump-to-latest` effect.
- The phone uses it through `crates/pi-remote-core`. The SwiftUI transcript reports its geometry and scroll phase as core events and scrolls to the bottom when the core asks.
- Both surfaces show the button above the composer: "Jump to latest", or "New activity below" when content arrived below. On the desktop the jump is instant. On the phone the core asks for the scroll and SwiftUI performs it; the checks do not measure whether it animates.

Not changing: how the desktop timeline virtualizes and measures rows, and how thread positions are saved and restored. No keyboard shortcut. A message that arrives from another device or thread does not jump.

## Capabilities

### New Capabilities

- `scroll-anchoring`: where the transcript view goes on an own send, the jump-to-latest button and its new-activity label, and the bottom pin that never fights a user's scroll, on the desktop and the phone, decided in the shared client core.

### Modified Capabilities

None.

## Impact

- `crates/pi-client-core`: new `viewport` module, new suite cases in `testing/suite.rs`.
- `crates/pi-client-wasm`: `DesktopClient` holds a `Viewport`; new `JumpToLatest` effect; new exports `viewportButton` and `cardAnswerBegin`.
- `crates/pi-remote-core`: new events `TranscriptGeometry`, `TranscriptPhase`, `JumpToLatest`; `ThreadView` gains `scroll`.
- `apps/desktop`: `use-timeline-viewport.ts`, `conversation-timeline.tsx`, `use-session-composer.tsx`, `App.tsx`, `contracts/client-core.ts`. Their logic counts in `scripts/client-core-ratchet.json` go down or stay the same.
- `apps/ios/Pi/Views/ThreadScreen.swift`.
- Tests: new desktop e2e `apps/desktop/tests/core/timeline-jump.spec.ts`, a new phone e2e in `apps/desktop/tests/production/ios-app.spec.ts` with `DesktopE2ETests.testScrollAnchoring`, core tests. Three assertions in `apps/desktop/tests/core/timeline-pinning.spec.ts` that expect no button while scrolled up change to expect the button.
