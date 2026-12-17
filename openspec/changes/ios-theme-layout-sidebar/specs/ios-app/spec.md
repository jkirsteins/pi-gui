## MODIFIED Requirements

### Requirement: The banner and the thread list draw the core's view

Every screen SHALL show the core's banner at its top, below its navigation bar, on a theme background. The thread list SHALL look like the desktop sidebar: a header per project with a folder icon, then the project's threads in the core's order. A row SHALL show the core's status mark, the title, the backlog task and the stage badge. Tapping a row SHALL open the thread.

#### Scenario: Try demo shows the thread list grouped by project

- **WHEN** the user taps "Try demo"
- **THEN** the banner reads "Demo" and lies below the navigation bar
- **AND** the project header "pi-gui" is followed by the row "Add an offline banner" with the mark "Running", the task "TASK-12" and the badge "Build", then the row "Approve the dark mode design" with the mark "Needs you", the task "TASK-15" and the badge "Design"
- **AND** the project header "website" is below both "pi-gui" rows and is followed by the row "Fix the contact form" with no mark and the badge "Review", then the row "Update dependencies" with the mark "Failed" and no badge
- **AND** in each row the mark is left of the title, and the badge is right of the title or below it
- **WHEN** the user taps the row "Fix the contact form"
- **THEN** the thread screen titled "Fix the contact form" shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadListMirrorsTheSidebar`

## ADDED Requirements

### Requirement: The app uses one theme taken from the desktop

The app SHALL have one SwiftUI theme with the colours of the desktop's Default theme for light and dark mode, the desktop's spacing and radius steps, a type scale that follows Dynamic Type, and named icons. The pairing screen, the scanner, the banner, the thread list and the thread screen SHALL take every colour, font and icon from it. They SHALL paint the desktop's background colours: the thread list the sidebar colour, the other screens the main colour.

#### Scenario: The theme's values are the desktop's and the screens use only the theme

- **WHEN** the theme test reads the app's theme file, the desktop's Default theme and `tokens.css`
- **THEN** every theme colour equals its desktop token (or the desktop's mix of two tokens) in light and in dark mode, and every spacing and radius step equals its CSS variable
- **AND** the pairing, scanner, banner, thread list, thread row and thread screen files use no system colour, font or icon name directly
- **Verified by:** `node --test apps/ios/scripts/theme.test.mjs`

#### Scenario: Every screen paints the desktop background in light and dark mode

- **WHEN** the layout matrix runs the app on the smallest and the largest iPhone, in light and in dark mode
- **THEN** a background pixel of the pairing screen, the scanner and the thread screen is the desktop's main colour (`#ffffff` light, `#1d1d1c` dark), and one of the thread list is the desktop's sidebar colour (`#f6f6f6` light, `#181817` dark)
- **Verified by:** `node apps/ios/scripts/ios.mjs layout --only PiUITests/LayoutTests/testScreensPaintTheTheme`

### Requirement: No screen overlaps or clips its elements

On the smallest supported iPhone (iPhone SE, 3rd generation) and the largest (iPhone 17 Pro Max), in light and dark mode, at the default and at the `accessibility-extra-large` text size, no screen SHALL show an element that leaves the window from left to right, a fixed element that leaves the window, or two elements that overlap. Transcript content MAY scroll under the navigation bar and the banner. It SHALL NOT lie under the card bar or the composer.

#### Scenario: The layout probe finds no overlap and no clipping on any screen

- **WHEN** the layout matrix runs on an iPhone SE in light at the default size, an iPhone SE in dark at `accessibility-extra-large`, an iPhone 17 Pro Max in light at `accessibility-extra-large`, and an iPhone 17 Pro Max in dark at the default size
- **AND** each run walks pairing, pairing with an error, the scanner, the thread list, "Approve the dark mode design" with its card bar, and the running thread "Add an offline banner"
- **THEN** on every screen every visible element lies inside the window from left to right, every element outside a scroll view lies fully inside the window, and no two elements overlap, by the probe's rules
- **Verified by:** `node apps/ios/scripts/ios.mjs layout --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip`

### Requirement: Back in a thread screen returns to the thread list

Tapping the navigation bar's Back button in a thread screen SHALL close the thread and show the thread list. Nothing SHALL cover the Back button. The UI tests SHALL leave a thread screen with the Back button and SHALL NOT use an edge swipe.

#### Scenario: Back returns to the list, twice

- **WHEN** the user starts the demo, opens "Approve the dark mode design" and taps Back
- **THEN** the composer is gone and the thread list shows the row "Approve the dark mode design"
- **WHEN** the user opens "Add an offline banner" and taps Back
- **THEN** the composer is gone and the thread list shows the row "Add an offline banner"
- **AND** no UI test file drags from the screen edge
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testBackReturnsToTheThreadList && ! grep -rn "thenDragTo" apps/ios/PiUITests`
