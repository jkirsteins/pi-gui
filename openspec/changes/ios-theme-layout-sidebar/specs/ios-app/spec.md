## MODIFIED Requirements

### Requirement: The banner and the thread list draw the core's view

The thread list SHALL show a header per project, then the project's threads in the core's order. A row SHALL show the core's status mark, the title, the backlog task and the stage badge. Tapping a row SHALL open the thread.

#### Scenario: Try demo shows the thread list grouped by project

- **WHEN** the user taps "Try demo"
- **THEN** the banner reads "Demo"
- **AND** the project header "pi-gui" is followed by the row "Add an offline banner" with the mark "Running", the task "TASK-12" and the badge "Build", then the row "Approve the dark mode design" with the mark "Needs you", the task "TASK-15" and the badge "Design"
- **AND** the project header "website" is below both "pi-gui" rows and is followed by the row "Fix the contact form" with no mark and the badge "Review", then the row "Update dependencies" with the mark "Failed" and no badge
- **WHEN** the user taps the row "Fix the contact form"
- **THEN** the thread screen titled "Fix the contact form" shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test`

## ADDED Requirements

### Requirement: Back in a thread screen returns to the thread list

Tapping the navigation bar's Back button in a thread screen SHALL close the thread and show the thread list.

#### Scenario: Back returns to the list, twice

- **WHEN** the user starts the demo, opens "Approve the dark mode design" and taps Back
- **THEN** the composer is gone and the thread list shows the row "Approve the dark mode design"
- **WHEN** the user opens "Add an offline banner" and taps Back
- **THEN** the composer is gone and the thread list shows the row "Add an offline banner"
- **Verified by:** `node apps/ios/scripts/ios.mjs test`

### Requirement: Screens do not overlap, clip or have small controls

On the default test simulator, on pairing, the thread list and a thread screen, no element SHALL leave the window from left to right, no element outside a scroll view SHALL leave the window, and no two elements SHALL overlap. Transcript content MAY scroll under the navigation bar and the banner. Every hittable button, text field, link and switch on pairing, every thread row, and every button in a thread screen's navigation bar SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk pairing, the thread list, the thread "Approve the dark mode design" with its card bar, and the running thread "Add an offline banner"
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high
- **Verified by:** `node apps/ios/scripts/ios.mjs test`
