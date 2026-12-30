## ADDED Requirements

### Requirement: The banner takes its own space above the transcript

On a thread screen the connection banner SHALL sit between the navigation bar and the transcript and SHALL take its own layout space. The transcript's scroll view SHALL start at or below the banner's bottom edge, with the keyboard closed and with the keyboard open. When the transcript is scrolled to its top, its first item SHALL start at or below the banner's bottom edge and SHALL be hittable. A drag that starts at the top of the transcript SHALL scroll it.

#### Scenario: The first item sits below the banner with the keyboard closed

- **WHEN** the user taps "Try demo", opens "Approve the dark mode design" and scrolls the transcript to its top
- **THEN** the transcript's top edge and the top edge of the first item (`message-0`) are at or below the bottom edge of the banner (`banner`), within 0.5 points
- **AND** the first item is hittable
- **AND** after a drag that starts 2 percent down the transcript and moves 80 points up, the first item is gone or is more than 30 points higher than before
- **Verified by:** `pnpm check:ios && node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBanner`

#### Scenario: The first item sits below the banner with the keyboard open

- **WHEN** the user taps "Try demo", opens "Approve the dark mode design", scrolls the transcript to its top, and then taps the composer field so the keyboard opens
- **THEN** while the keyboard is open, the transcript's top edge and the top edge of the first item (`message-0`) are at or below the bottom edge of the banner (`banner`), within 0.5 points
- **AND** the first item is hittable
- **AND** the keyboard is still open when a drag starts 2 percent down the transcript and moves 80 points up, and after the drag the first item is gone or is more than 30 points higher than before
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBannerWithKeyboard`

## MODIFIED Requirements

### Requirement: Screens do not overlap, clip or have small controls

On pairing, the thread list and a thread screen, no element SHALL leave the window from left to right, no element outside a scroll view SHALL leave the window, and no two elements SHALL overlap. Thread list content MAY scroll under the navigation bar and the banner. Every hittable button, text field, link and switch on pairing, every thread row, and every button in a thread screen's navigation bar or composer box SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk pairing, the thread list, the thread "Approve the dark mode design" with its card row, and the running thread "Add an offline banner"
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high, including the chevron, the x, the card's options, the `+` button and the primary button
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`
