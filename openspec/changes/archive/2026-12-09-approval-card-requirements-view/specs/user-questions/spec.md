## ADDED Requirements

### Requirement: An extension can attach an outline to a tab

The system SHALL pass to the question the outline that an extension gives on a confirmation's tab, next to the tab's markdown. An outline names its details in singular and plural and holds groups; a group holds items; an item holds details. Each has a title and a text, and an item may have a badge. When a tab's outline is malformed, the system SHALL drop only that outline and keep the tab.

#### Scenario: Outlines reach the question, and a malformed one is dropped alone

- **WHEN** an extension asks to confirm something with two tabs, the first with a well-formed outline, and then asks again with the outline's group title empty, then with an item without details, then with an outline that is not an object
- **THEN** the first question's tabs equal the given tabs, outline included, and each later question still has both tabs with their labels and markdown, and neither tab has an outline
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "an outline on a tab reaches the question and a malformed outline is dropped alone"'`

### Requirement: An outlined tab folds its details by default

While the spec layout is "Folded scenarios", the system SHALL show an outlined tab's groups and items with their titles, badges and texts, and SHALL hide each item's details behind a button such as "3 scenarios" that shows and hides them in place. All details SHALL be hidden when the tab opens. One button SHALL show all details ("Expand all") or hide them all ("Collapse all"). Each fold button SHALL report its state to assistive technology and work with Enter and Space.

#### Scenario: Scenarios are folded and open in place

- **WHEN** a confirmation is asked with a Specs tab whose outline has two groups and three items, the first group with the text "Greets people." and the first item with two details, and the user opens the Specs tab
- **THEN** every group title, item title, badge and item text is shown, the text "Greets people." is shown after the first group's title and before its first item's title, and no detail text is shown, the first item's "2 scenarios" button has aria-expanded "false", clicking it shows both of its details and sets aria-expanded "true" while the other items' details stay hidden, pressing Enter on the focused button hides them again, and clicking "Expand all" shows every detail and the button then reads "Collapse all"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "an outlined tab folds its scenarios and opens them in place"`

### Requirement: An outlined tab can show two panes

While the spec layout is "Two panes", the system SHALL show an outlined tab as a list box "Requirements" of all items, grouped by group title with badges and detail counts, beside the selected item's group title and text, its title, badge, text and details. The first item SHALL be selected when the tab opens. A click, or the arrow keys, Home and End in the list, SHALL select an item. When the card body is narrower than 640 pixels, the system SHALL show the folded layout instead.

#### Scenario: The list selects the requirement shown beside it

- **WHEN** the spec layout is "Two panes", a confirmation is asked with a Specs tab whose outline has two groups and three items, and the user opens the Specs tab in a window 1480 pixels wide
- **THEN** the list box "Requirements" shows the three item titles with their detail counts under the two group titles, the first item is selected and its group title, text and detail titles and texts are shown beside the list, clicking the third item shows the third item's text instead of the first's, and pressing the up arrow key selects and focuses the second item and shows its text
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "two panes list the requirements and show the selected one beside the list"`

#### Scenario: A narrow card falls back to folded scenarios

- **WHEN** the spec layout is "Two panes", the window is 640 pixels wide, and the user opens an outlined Specs tab
- **THEN** no "Requirements" list box is shown, the fold buttons are shown, and no detail text is shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "a narrow card shows folded scenarios even with two panes chosen"`

### Requirement: The spec layout is an experimental setting

The system SHALL offer in Settings a group "Experimental" with a page "Experimental features". That page SHALL have a row "Spec layout in approval cards" with the choices "Folded scenarios" and "Two panes". "Folded scenarios" SHALL be chosen until the user picks another. The choice SHALL apply to every outlined tab shown after it is made, and SHALL be kept when the app restarts.

#### Scenario: The setting defaults to folded, switches to two panes and survives a restart

- **WHEN** the app starts with a new profile, the user opens Settings, then "Experimental features", picks "Two panes", goes back to the thread, and then the app restarts with the same profile
- **THEN** before the pick "Folded scenarios" is the pressed choice and an outlined Specs tab shows fold buttons and no "Requirements" list box, after the pick an outlined Specs tab shows the "Requirements" list box, and after the restart "Two panes" is still the pressed choice and an outlined Specs tab still shows the list box
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "the spec layout setting defaults to folded, switches to two panes and survives a restart"`
