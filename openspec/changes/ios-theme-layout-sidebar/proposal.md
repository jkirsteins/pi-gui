## Why

The iOS companion app works, but it looks like a walking skeleton. It uses system colours, its banner covers the navigation bar, and the thread list does not look like the desktop sidebar. The user wants the phone to feel like the same product as pi-gui on a small screen.

The Back button in a thread screen does not work (TASK-360.27). The cause is now known: the connection banner sits over the navigation bar and covers the Back button, so a tap hits the banner. The same bug makes the Back button and the banner text overlap.

This is TASK-360.31, the first of three parts of the polish pass in the iOS epic TASK-360. It gives the later parts one theme and a sound layout to build on. TASK-360.32 (composer and activity indicators) and TASK-360.33 (transcript and cards) reuse the theme.

## What Changes

- **Shared theme.** A SwiftUI theme holds the desktop's Default theme colours for light and dark, its spacing and radius steps, a type scale that follows Dynamic Type, and the icons the screens use. The pairing screen, the scanner, the banner, the thread list and the thread screen frame use it.
- **Banner below the navigation bar.** The banner moves inside each screen, under its navigation bar, with a theme background. This fixes Back and the overlap.
- **Clean layout.** No screen overlaps or clips its elements on the smallest and the largest iPhone, in light and dark mode, and at a large Dynamic Type size. A UI test measures this.
- **Thread list as the desktop sidebar.** Projects with a folder icon and their threads, in the desktop's order. Each row shows the desktop's one status mark (needs you, running spinner, ready, failed), the title, the backlog task and the stage badge with the desktop's label and colour.
- **Core rows.** The Rust core gives each thread row its status mark and its stage badge (label and tone), so the app draws them and holds no rule.
- **Back.** Tapping Back in a thread screen returns to the thread list. The UI tests tap Back. The edge-swipe helper goes away.

Not changing: the composer and activity indicators (TASK-360.32), and the transcript and cards (TASK-360.33). They keep their look and get only what the layout check needs. No wire protocol change and no desktop change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: a shared theme, a layout check on every screen, the thread list as the desktop sidebar, and a working Back button.
- `remote-client-core`: each thread row carries the sidebar's status mark and stage badge.

## Impact

- `crates/pi-remote-core`: `view.rs` (`ThreadRow`, new `ThreadIndicatorView`, `StageBadgeView`, `StageToneView`), `mirror.rs` (`projects_view`), `tests/mirror.rs`, and the row fields used in `tests/demo.rs` and `tests/cards.rs`.
- `apps/ios`: new `Pi/Theme/Theme.swift` and `Pi/Views/ThreadRowView.swift`; `RootView`, `ThreadListView`, `ThreadScreen`, `BannerBar`, `PairView`, `ScannerSheet`; new `PiUITests/LayoutTests.swift`, `PiUITests/LayoutProbe.swift` and `PiUITests/ScreenshotTests.swift`; `DemoTests.swift`, `Support.swift`; `scripts/ios.mjs` (new `layout` command), new `scripts/theme.test.mjs`; `README.md`.
- `package.json`: `test:guards` runs `apps/ios/scripts/theme.test.mjs`.
- `apps/ios/PiUITests/DesktopE2ETests.swift`: `testAnswersCards` finds the row "Alpha" by its joined button label and reads "Needs you" from it, and it calls `goBack()`. It changes to the row's parts and `tapBack()`. `apps/desktop/tests/production/ios-app.spec.ts` reads no row and does not change; it is only run again.
