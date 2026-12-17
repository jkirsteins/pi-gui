## Context

The iOS app draws the Rust core's view model. The desktop sidebar is the reference for the thread list (`apps/desktop/src/features/threads/sidebar.tsx`, `threadIndicator` in `apps/desktop/contracts/thread-groups.ts`). The desktop already sends the rows in sidebar order, and the core keeps that order.

This is a lean, work-in-progress contract: 4 scenarios, all simulator checks in the normal `ios.mjs test` run on its default simulator.

## Spikes

Run on a copy of `jk` at `2e1000e3` in `/tmp/spike-ios-360-31`, Xcode 27.0, iOS 26.3 simulator.

1. **Back bug cause (TASK-360.27).** On an iPhone 17 Pro the navigation bar was at y 62 to 116 and the Back button at x 16 to 60. The banner text "Demo" was at x 16, y 70 to 90, on top of Back. A tap on Back did not leave the thread screen. Cause: a real app bug. `RootView` put the banner in a `safeAreaInset` around the whole `NavigationStack`, and on iOS 26 the navigation bar ignores that inset and stays at the top. With the banner moved into each screen's own top inset, inside the stack, the banner sat at y 124 and a tap on `navigationBars.buttons["BackButton"]` returned to the list.
2. **Layout probe.** One `app.snapshot()`, leaf elements (static text, button, text field, image, activity indicator, switch, link) with a frame that meets the window, each marked as inside a scroll container or not. It gave no false alarms on pairing or the list. A system image `AdditionalDimmingOverlay` with an empty label had to be skipped, so elements with an empty label are skipped, except text fields.
3. **Touch size.** On the current app it found a 22-point-high pairing field and 39 to 42-point-high rows, so the check fails when a control is too small. A full-width row label with `minHeight: 44` and `contentShape` gave 44. A SwiftUI `TextField` keeps its natural height whatever frame it gets; a `UIViewRepresentable` around `UITextField` with `.frame(minHeight: 44)` gave 311 x 44, and typing into it worked.
4. **Row parts.** `.accessibilityElement(children: .contain)` on a row exposes its title, task, badge and mark as separate elements, and a tap on the row still opens the thread.

## Decisions

1. **Banner inside each screen.** The banner goes into `.safeAreaInset(edge: .top)` of `PairView`, `ThreadListView` (inside the stack) and `ThreadScreen` (inside the destination), not around the stack (spike 1).
2. **Core rows.** `ThreadRow` gets `indicator` (`None`, `Waiting`, `Running`, `Ready`, `Failed`; first match: needs you, running, stage ready, failed) and `stage: Option<StageBadgeView { label, tone }>` (label `PR` for `pr`, else a capital first letter; tone done, merged, closed or neutral).
3. **Rows.** A row is a button with `.accessibilityElement(children: .contain)` and identifier `thread-<id>`; its parts are `thread-<id>-mark` (label "Needs you", "Running", "Ready" or "Failed"; absent for none), `-title`, `-task` and `-stage`. Rows and the pairing field are at least 44 points high (spike 3). A theme file with a 44-point touch token holds the colours and sizes the views use; its values are not checked.
4. **Back in tests.** `Support.swift` has `tapBack()`, which taps `navigationBars.buttons["BackButton"]`. No test uses an edge swipe.
5. **Layout and touch tests.** `PiUITests/LayoutTests.swift` walks pairing, the thread list and the two demo threads, and runs `assertCleanLayout` (spike 2; chrome pairs, content pairs in one container, and chrome against content except content under the navigation bar and banner on a thread screen) and the 44-point check of the requirement. It runs in the normal `ios.mjs test` suite on its default simulator.

## Review bar

The checks prove: the core's mark and badge rules; the thread list's grouping, order, marks, tasks and badge labels in the demo, and that a tap opens a thread; Back returns to the list; on the default simulator, no overlap or clipping by the probe's rules and no control under 44 x 44 points on pairing, the list and the two thread screens.

They leave out (accepted risks): all colours, fonts, Dynamic Type and dark mode; other devices and text sizes; the scanner; the composer, transcript and card controls; text cut short with "..."; how things look. Screenshots in the pull request show the look.
