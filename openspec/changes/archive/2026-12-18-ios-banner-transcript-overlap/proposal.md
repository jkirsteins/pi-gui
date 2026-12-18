## Why

On the iOS thread screen the connection banner (for example "Demo / No desktop is connected.") lies over the top of the transcript. The transcript's scroll view starts at the top of the window, under the status bar, the navigation bar and the banner. Content that scrolls up passes under the banner and is hidden there, and a touch on that strip hits the banner, not the transcript. UI tests need workarounds to avoid the strip. Backlog task: TASK-360.46 (epic TASK-360, iOS companion app).

## What Changes

- The thread screen places the banner above the transcript in a vertical stack, instead of as a top safe-area inset. The banner takes its own space. The transcript's scroll view starts at the banner's bottom edge.
- `BannerBar` gets the accessibility identifier `banner` on its container, so a UI test can read the banner's frame.
- New UI tests prove the first transcript item sits below the banner, can be tapped, and that a drag from the top of the transcript scrolls it, with the keyboard closed and open.
- The layout requirement no longer allows transcript content to scroll under the navigation bar and the banner.
- The thread list's "New thread" toolbar button gets `.minTouchTarget()`. It measured 30.7 x 36 points on base branch `jk`, so the existing check `LayoutTests/testControlsAreBigEnoughToTap` fails there. This change runs that check, so it fixes the button.

Not changing: the layout of the pairing screen and the thread list (they keep the safe-area inset), the banner's content, anything else on the thread screen, and the Rust core.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: adds the requirement that the banner takes its own space above the transcript, and drops the allowance for transcript content to scroll under the navigation bar and the banner.

## Impact

- `apps/ios/Pi/Views/RootView.swift`: the thread screen's navigation destination.
- `apps/ios/Pi/Views/BannerBar.swift`: one accessibility identifier.
- `apps/ios/Pi/Views/ThreadListView.swift`: `.minTouchTarget()` on the "New thread" toolbar button. No layout change.
- `apps/ios/PiUITests/BannerLayoutTests.swift`: new file.
- Open PR #195 (TASK-360.45) also edits `ThreadScreen.swift`. This change does not touch `ThreadScreen.swift`, so the two do not conflict in code.
