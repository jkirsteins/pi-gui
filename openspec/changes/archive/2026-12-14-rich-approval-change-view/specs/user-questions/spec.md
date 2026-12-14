## ADDED Requirements

### Requirement: An outline entry can carry a text change

The system SHALL pass to the question an optional `change` on an outline group, item or detail. A `change` holds the old text as `before`, the new text as `after`, and an optional `note`. `before` and `after` SHALL be texts, and `note`, when given, a non-empty text. The system SHALL drop a malformed `change` alone and keep its group, item or detail.

#### Scenario: A change reaches the question and a malformed one is dropped alone

- **WHEN** an extension asks to confirm with an outline whose group, item and detail each carry a `change`, the group's with an empty `before`, the item's with the note "Moved from ADDED to MODIFIED.", and then asks again with the detail's `before` set to the number 3 and the item's `note` set to an empty text
- **THEN** the first question's tabs equal the given tabs, every `change` included
- **AND** in the second question the group keeps its `change`, the item and the detail have no `change` key, and every other field of them is unchanged
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "a text change reaches the question and a malformed one is dropped alone"'`

### Requirement: A text change shows as rendered rows with marked words

In both spec layouts, the system SHALL show an entry with a `change` as its note and then rendered rows, one per line, in place of its `markdown`. Rows SHALL show no raw markdown markers and no diff prefix, and SHALL wrap inside the card. Removed words SHALL be struck through and added words underlined, both tinted. A wholly removed or added row SHALL be marked as a whole. A tab with a `change` SHALL have a toggle button "Source diff" that shows every entry's `markdown` instead.

#### Scenario: A changed step and an added step

- **WHEN** a confirmation is asked with a tab "Changes" and a tab "Proposal" without an outline, and the "Changes" outline has an item "Cases" and its detail "Edited", each with a `change` and with the matching `diff` block as its `markdown`
- **AND** the item's `change` has the note "Moved from ADDED to MODIFIED." and goes from "The system SHALL handle cases." to "The system SHALL handle all cases."
- **AND** the detail's `change` goes from the steps "- **WHEN** Ann opens the app", "- **THEN** it says hello", "- **AND** the log is empty", "- **Verified by:** \`node --test greeting\`" to the same steps with the THEN step "- **THEN** it says good morning" and the AND step "- **AND** the file \`apps/desktop/src/greeting.ts\` holds the text", and the user opens the detail in the folded layout
- **THEN** the item shows the note "Moved from ADDED to MODIFIED." and then one changed row, in which "all" is inside an `ins` element
- **AND** the detail shows five rows: the WHEN step unchanged, the THEN step changed, the old AND step removed, the new AND step added, and the Verified by step unchanged
- **AND** in the THEN row "hello" is inside a `del` element, "good morning" is inside an `ins` element, and "it says" is in neither
- **AND** the whole text of the removed row is inside a `del` element, the whole text of the added row is inside an `ins` element, and the unchanged rows hold no `del` or `ins` element
- **AND** every `del` element has the computed text decoration line-through and every `ins` element underline, and the computed background color of `del` and of `ins` is not transparent and differs between the two
- **AND** "WHEN", "THEN", "AND" and "Verified by:" are bold, "apps/desktop/src/greeting.ts" and "node --test greeting" are inline code, and the tab's text has no "**", no backtick and no line that starts with "+" or "-"
- **AND** the "Source diff" button has aria-pressed "false"; after a click it has aria-pressed "true", the item shows the line "+The system SHALL handle all cases.", the detail shows the line "+- **AND** the file \`apps/desktop/src/greeting.ts\` holds the text", and the tab shows no rows; after a second click the rows show again
- **AND** on the "Proposal" tab no "Source diff" button is shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-change-view.spec.ts -g "a changed step and an added step show as rendered rows with marked words"`

#### Scenario: Long identifiers wrap inside the card

- **WHEN** the window is 640 pixels wide and a confirmation is asked with a "Changes" tab whose changed detail adds the step "- **AND** the approval card lists \`apps/desktop/src/features/extensions/a-file-name-that-is-much-too-long-for-one-line-of-the-card.tsx\` for approval" and the step "- **AND** the key \`<key>\` is kept", where `<key>` is "LongIdentifier" written 16 times with nothing between, and the user opens the detail
- **THEN** the inline code of each of the two added rows covers more than one line
- **AND** neither of the two rows nor the tab panel is wider inside than it is outside, so nothing scrolls sideways
- **AND** each of the two words "approval" in the first added row lies on a single line
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-change-view.spec.ts -g "a long identifier in a changed row wraps inside the card"`

### Requirement: A long text change shows only the rows near its changes

The system SHALL keep the unchanged rows that are at most three rows away from a changed, added or removed row. It SHALL fold every other run of unchanged rows into one row with the text "<n> unchanged lines", or "1 unchanged line", where n counts its source lines. A fenced code block and a table SHALL each be one row, and SHALL change only as a whole removed row and a whole added row.

#### Scenario: A long plan with a changed line, a changed code block and a changed table

- **WHEN** the rows are built from an old text of thirty lines "Run step <n> once." for n from 1 to 30, followed by a fenced `sh` code block with the line "pnpm test", followed by the table lines "| Step | Time |", "| --- | --- |" and "| build | 2 min |", and a new text where lines 15 and 23 end in "twice.", the code block's line is "pnpm test:unit" and the last table line is "| build | 3 min |"
- **THEN** the rows are, in order: a folded row "11 unchanged lines", three unchanged rows (steps 12 to 14), a changed row for step 15, three unchanged rows (steps 16 to 18), a folded row "1 unchanged line", three unchanged rows (steps 20 to 22), a changed row for step 23, three unchanged rows (steps 24 to 26), a folded row "1 unchanged line", three unchanged rows (steps 28 to 30), a removed row with the old code block, a removed row with the old table, an added row with the new code block, and an added row with the new table
- **AND** each table row's block is the table's three lines, unchanged
- **AND** the changed row's parts are "Run step 15" unchanged, "once." removed and "twice." added
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/text-change.spec.ts -g "a long text folds unchanged rows and changes a code block and a table as whole rows"`

## MODIFIED Requirements

### Requirement: An outlined tab can show two panes

While the spec layout is "Two panes", the system SHALL show an outlined tab as a list box "Requirements" of all items, grouped by group title with badges and detail counts, beside the selected item's group title and text, its title, badge, text and details. The list's first entry SHALL be selected when the tab opens, even a group without items. A click, or the arrow keys, Home and End, SHALL select an entry. A card body below 640 pixels SHALL show the folded layout.

#### Scenario: The list selects the requirement shown beside it

- **WHEN** the spec layout is "Two panes", a confirmation is asked with a Specs tab whose outline has two groups and three items, and the user opens the Specs tab in a window 1480 pixels wide
- **THEN** the list box "Requirements" shows the three item titles with their detail counts under the two group titles, the first item is selected and its group title, text and detail titles and texts are shown beside the list, clicking the third item shows the third item's text instead of the first's, and pressing the up arrow key selects and focuses the second item and shows its text
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "two panes list the requirements and show the selected one beside the list"`

#### Scenario: A narrow card falls back to folded scenarios

- **WHEN** the spec layout is "Two panes", the window is 640 pixels wide, and the user opens an outlined Specs tab
- **THEN** no "Requirements" list box is shown, the fold buttons are shown, and no detail text is shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "a narrow card shows folded scenarios even with two panes chosen"`

#### Scenario: A Changes tab opens on its reason and shows its rows

- **WHEN** the spec layout is "Two panes" and a confirmation is asked in a window 1480 pixels wide with one tab "Changes" whose outline's first group is "Why it changes" with the text "Review found a missing case" and no items, followed by a group "greeting" with one item "Hello" whose `change` goes from "It says hello." to "It says hi."
- **THEN** the first entry of the list, "Why it changes", is selected and the text "Review found a missing case" is shown beside the list without a click
- **AND** after a click on "Hello", the region beside the list shows one changed row, in which "hello." is inside a `del` element and "hi." inside an `ins` element
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "two panes open a Changes tab on its reason and show its rows"`
