## MODIFIED Requirements

### Requirement: An opened thread shows the live transcript

The thread screen SHALL draw the core's items in order: user messages as their plain text, assistant replies as their markdown blocks, and tool groups as compact rows. A reply SHALL never be wider than the screen: a long code line and a wide table scroll sideways. A tool group of more than one row SHALL be collapsed to its summary until the user taps it. When the top of the transcript shows and older entries exist, the app SHALL send `LoadOlder`.

#### Scenario: The running demo thread streams and loads older entries on scroll

- **WHEN** the user taps "Try demo" and opens "Add an offline banner"
- **THEN** the last assistant message `message-44` grows while the thread runs, and the composer shows Steer, Queue and Stop and no Send
- **AND** within 60 seconds the reply finishes and the composer shows Send
- **WHEN** the user scrolls to the top of the transcript, up to 20 times
- **THEN** the text "Question 0" shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testOpenThreadStreamsAndLoadsOlder`

#### Scenario: The streaming reply stays inside the window as it grows

- **WHEN** the user taps "Try demo" and opens "Add an offline banner"
- **THEN** the frame of `message-44`, read every half second while the composer shows Stop, lies inside the window's width every time
- **AND** after the reply finishes, its frame is taller than at the start, and the code line `expect(response.status).toBe(200);` shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testStreamingReplyStaysInsideTheWindow`

#### Scenario: A run of tool calls shows as one row that expands

- **WHEN** the user taps "Try demo" and opens "Fix the contact form"
- **THEN** a row "3 tool calls" shows, and the texts "Read src/form.ts", "Ran pnpm test" and "Edited src/form.ts" do not show
- **WHEN** the user taps "3 tool calls"
- **THEN** the three texts show
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testToolCallsFold`

## ADDED Requirements

### Requirement: Assistant replies draw as markdown

The app SHALL draw each block of a reply: headings, paragraphs, list items with their marker or a checkbox, quotes, code lines coloured by token class, tables, footnotes and rules. Swift SHALL build text from span text only (`AttributedString(span.text)`) and SHALL NOT parse markdown. Only a span with a link SHALL be a link, and a link SHALL open in the system browser.

#### Scenario: The demo reply draws its markdown blocks

- **WHEN** the user taps "Try demo" and opens "Fix the contact form"
- **THEN** the heading "Fixed the contact form", the task item "Update the endpoint" and the code line `return fetch("/api/contact", { method: "POST", body: form });` show
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMarkdownReplyDrawsBlocks`

#### Scenario: Only the safe link is a link, and it opens Safari

- **WHEN** the user taps "Try demo" and opens "Fix the contact form"
- **THEN** a link "form docs" exists, and no link "unsafe link" exists while a text containing "unsafe link" shows
- **WHEN** the user taps the link "form docs"
- **THEN** Safari (`com.apple.mobilesafari`) runs in the foreground within 15 seconds
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMarkdownLinksOpenOnlyWhenSafe`

#### Scenario: A wide table scrolls sideways

- **WHEN** the user taps "Try demo" and opens "Fix the contact form"
- **THEN** the table's last header "Notes" lies outside the window
- **WHEN** the user swipes left on the table, at most three times
- **THEN** "Notes" lies inside the window
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWideTableScrollsSideways`

### Requirement: The cost of markdown rendering is recorded

`apps/ios/README.md` SHALL have a section `## Markdown cost` with a table that records the stripped iOS release core size before and after this change, the size added, and the first-render time of a 480-line TypeScript code block in a release build, with the date and machine of the measurement.

#### Scenario: The README records the size and time numbers

- **WHEN** the check reads `apps/ios/README.md`
- **THEN** it finds the section `## Markdown cost` with the rows `Stripped iOS core before`, `Stripped iOS core after` and `Added`, each with a positive number in MB, where `Added` equals after minus before within 0.01 MB
- **AND** the row `First render, 480-line TypeScript block` with a positive number in ms
- **AND** a line starting `Measured on` that names a date in the form YYYY-MM-DD
- **AND** the check exits non-zero when the section, a row, a number or the date is missing
- **Verified by:** `node --test apps/ios/scripts/markdown-cost.test.mjs`
