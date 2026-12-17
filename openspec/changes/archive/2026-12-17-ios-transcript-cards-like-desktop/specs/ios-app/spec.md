## ADDED Requirements

### Requirement: The transcript draws like the desktop, with images and diagrams

The transcript SHALL draw user messages as markdown bubbles with attachment thumbnails, replies as markdown, tool rows with glyph, label and meta text, and worked lines. An image SHALL show a placeholder while it loads, then the image. A failed image SHALL show its alt text and source; a failed diagram its source and error line. The demo SHALL show each of these, with one slow image.

#### Scenario: The demo thread draws its images, diagrams, tool rows and worked line

- **WHEN** the user taps "Try demo" and opens "Update dependencies"
- **THEN** the attachment thumbnail of the user message and the reply's local image show as loaded images
- **AND** the missing local image shows its alt text and its path, and the remote image shows its alt text and its URL
- **AND** the first diagram shows as a loaded image, and the broken diagram shows its source and a line that starts with "Diagram could not be rendered: "
- **AND** the worked line reads "Worked for 2m 5s", and the failed tool row's meta text ends with "failed"
- **WHEN** the user goes back and opens "Fix the contact form"
- **THEN** its chart image shows the loading placeholder
- **AND** within 20 seconds it shows as a loaded image
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTranscriptDrawsLikeTheDesktop`

### Requirement: The card's options tick like the desktop's checkbox rows

Each option of the card above the composer SHALL draw as the desktop's option row: a rounded mark box, filled with a check when ticked, and the option's label, the whole row one button at least 44 points high. A tap SHALL tick the option, and a tap on the ticked option SHALL untick it. The row SHALL report itself as selected while ticked. The card row's frame, heading, chevron and dismiss button are TASK-360.32.

#### Scenario: An option ticks and unticks

- **WHEN** the user opens the demo thread "Approve the dark mode design" and taps the option "Confirm"
- **THEN** the option's button is selected and its value is "checked"
- **WHEN** the user taps it again
- **THEN** it is not selected and its value is "unchecked"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testCardOptionsTickLikeCheckboxes`

### Requirement: Transcript controls are at least 44 points

Every hittable button in a thread's transcript SHALL be at least 44 x 44 points: tool group folds, question record toggles, section buttons and any other button there.

#### Scenario: Every transcript button is big enough to tap

- **WHEN** the UI test opens the demo threads "Approve the dark mode design", "Fix the contact form" and "Update dependencies", and in each scrolls the transcript from top to bottom
- **THEN** every hittable button inside the transcript is at least 44 points wide and 44 points high
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testTranscriptControlsAreBigEnoughToTap`
