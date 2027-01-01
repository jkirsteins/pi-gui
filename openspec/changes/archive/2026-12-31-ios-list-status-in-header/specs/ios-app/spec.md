# ios-app Delta

## REMOVED Requirements

### Requirement: The thread list and the thread screen have modern headers

**Reason**: The thread list showed the same status in its subtitle and in its banner. The list has no banner any more.

**Migration**: The requirement "The thread list shows the status once" replaces the rules for the thread list. The rules for the thread screen move to it unchanged.

## ADDED Requirements

### Requirement: The thread list shows the status once

The thread list SHALL have a large title "Threads" and no banner. On iPhone, the header SHALL show the status under the title and its full detail under the status, and all three SHALL move together when the user pulls the list. The collapsed title SHALL show only the status. Only a warning or an error SHALL colour the status. In the iPad split, only the banner on the right SHALL show the status. The thread screen SHALL keep its banner and its status mark subtitle.

#### Scenario: The iPhone list shows the status and its detail once, and both move with the title

- **WHEN** the app starts on iPhone with `PI_TEST_SEAMS=1`, the test pairing of `sealed-notice.json` and two waiting messages of that pairing
- **THEN** within 20 seconds the navigation bar "Threads" holds `banner-title`, which starts with "Connecting" or "Reconnecting", and `banner-detail` reads "2 messages send when connected."
- **AND** no `banner` exists, and exactly one static text on the screen starts with "Connecting" or "Reconnecting"
- **AND** the status is below the title and the detail is below the status
- **WHEN** the user pulls the list down and holds it, so that the title is at least 60 points lower
- **THEN** the distance from the title to the status and the distance from the status to the detail are each the same as before the pull, within 2 points

#### Scenario: The small header shows only the status

- **WHEN** the app starts on iPhone, paired with the fake desktop, which sends the error line "Disk almost full: 8.0 GB free" with a detail that is longer than one line
- **THEN** the title "Threads" is large, the status "Disk almost full: 8.0 GB free" shows exactly once on the screen, and the whole detail shows exactly once, directly under the status and on more than one line
- **WHEN** the user scrolls the thread list down
- **THEN** the title "Threads" is small, and the navigation bar holds the status
- **AND** the status shows exactly once on the screen, and the detail does not show

#### Scenario: The iPad split shows the status once, in the banner on the right

- **WHEN** the app starts on an iPad simulator in landscape with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`
- **THEN** `banner` shows, and exactly one static text on the screen starts with "Connecting" or "Reconnecting"

#### Scenario: The status colours are readable in light and dark

- **WHEN** the check reads the colour of the status text for each of the four tones from the app's source, and their light and dark hex values from `Theme.swift`
- **THEN** the good and the neutral tone use the grey `mutedStrong`, the warning tone and the error tone each use their own colour, and these three colours differ
- **AND** the contrast of each against the list background is at least 4.5 in light and in dark
