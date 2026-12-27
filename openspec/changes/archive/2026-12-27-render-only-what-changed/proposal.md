## Why

People read threads on the phone while the model streams. Today the phone core asks for a redraw after almost every event, including network frames that change nothing on screen. Each redraw makes the phone decode the whole view model on the main thread. The view also carries every transcript entry twice: once as raw `entries`, which the phone does not draw, and once as `items`. This is the likely cause of jank while text streams. Backlog task TASK-473.10 (epic TASK-473) asks to measure it and remove the waste.

Epic TASK-473 gives the desktop and the phone the same fixes. The desktop streams the transcript through a different path: small patches with per-row tokens. Nobody has measured that path while a reply streams. The user decided to measure the desktop with the same 50-entry streaming workload. Its numbers decide whether the desktop needs its own fix.

## What Changes

- A phone benchmark streams 200 frames into a 50-entry thread, with an unchanged frame after each one. It measures the core's view build, the view's size, the Swift decode time, and how many redraws reach the shell.
- A desktop benchmark streams the same 50-entry thread through the desktop's transcript patch path and measures the patch build and apply time.
- `docs/streaming-cost.md` records the numbers before and after the change. A test checks the table.
- The FFI object compares each new encoded view with the last one it sent. It drops the render request when they are equal, and sends at most one render request per call. `view()` returns the bytes of the last view it sent.
- **BREAKING** (shell interface only): `ThreadView.entries` and the types `EntryView` and `EntryKindView` go away. `ThreadView.first_index` replaces the one place the phone read `entries`.
- The iOS shell decodes the view off the main thread after a socket, timer or storage answer. After the user's own event it still decodes on the main thread. A new `ViewPublisher` holds this routing, and a ticket keeps the order: an older view never replaces a newer one. The main thread only swaps in the new view. A source guard checks that `CoreShell` passes the right origin.
- The desktop is only measured. The spike shows its patch path costs about 0.03 ms per frame, so it gets no fix.

## Capabilities

### New Capabilities

- `streaming-cost`: the phone and desktop streaming benchmarks and the recorded numbers.

### Modified Capabilities

- `remote-client-core`: the FFI object requests no render when the view did not change; the thread view drops `entries` and gains `first_index`.
- `ios-app`: the shell decodes the view off the main thread and keeps the update order.

## Impact

- `crates/pi-remote-core/src/ffi.rs`, `app.rs`, `view.rs`, `mirror.rs`, and the core tests that read `thread.entries`.
- New test `crates/pi-remote-core/tests/view_cost.rs`.
- `apps/ios/Pi/Shell/CoreShell.swift`, new `apps/ios/Pi/Shell/ViewPublisher.swift`, `apps/ios/Pi/Views/ThreadScreen.swift`, `apps/ios/project.yml`, new `apps/ios/PiUITests/ViewPublisherTests.swift`, new `apps/ios/scripts/core-shell-publish.test.mjs` (added to `test:guards`).
- New `view-cost` command in `apps/ios/scripts/ios.mjs` and the Swift package `apps/ios/tools/view-cost`.
- New `apps/desktop/tests/unit/transcript-stream-cost.spec.ts`.
- New `docs/streaming-cost.md` and `scripts/streaming-cost.test.mjs`, added to `test:guards` in `package.json`.
- The user sees nothing different on either surface. The desktop's transcript patch protocol does not change.
