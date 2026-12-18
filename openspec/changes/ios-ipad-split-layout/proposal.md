## Why

On an iPad the iOS companion app shows a stretched phone layout: one full-width thread list that pushes one full-width thread screen. iPad users need the thread list and the open thread side by side, and the App Store release (TASK-360.14) should ship with iPad support. Backlog task: TASK-360.28.

## What Changes

- The app target declares iPhone and iPad (`TARGETED_DEVICE_FAMILY: "1,2"`) explicitly in `apps/ios/project.yml`. XcodeGen already defaults to `1,2`; the explicit line keeps it from depending on a tool default. All four orientations and the launch screen stay.
- A new pure type `RootLayout` picks the root layout: `split` on an iPad in regular width, `stack` everywhere else (iPhone in any size class, Slide Over, narrow Split View).
- `RootView` draws a `NavigationSplitView` for `split`: the thread list in the sidebar, the open thread in the detail column, and a placeholder when no thread is open. Tapping a row still sends the core's `openThread`, so the detail swaps and the list stays.
- `ThreadListView` sends `openThread` only when the tapped row is not the open thread. In the split the list stays visible, and a second `openThread` for the open thread makes the core drop its unsent attachments.
- `RootView` keeps today's `NavigationStack` for `stack`, unchanged, so iPhone navigation and Back (`closeThread`) stay as they are.
- The layout follows the size class, so it switches when an iPad window is resized in multitasking.
- A focused check script, `apps/ios/scripts/ipad-layout.test.mjs`, checks the project settings, the layout rule, the root view wiring and the row guard without a simulator.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: adds iPad support and the regular-width split layout.

## Impact

- `apps/ios/project.yml`, `apps/ios/Pi/Views/RootView.swift`, `apps/ios/Pi/Views/ThreadListView.swift`, new `apps/ios/Pi/Views/RootLayout.swift`, new `apps/ios/scripts/ipad-layout.test.mjs`.
- No change to the Rust core (`crates/pi-remote-core`), the protocol, pairing, `ThreadScreen`, `ComposerBar` or `CardBar`.
