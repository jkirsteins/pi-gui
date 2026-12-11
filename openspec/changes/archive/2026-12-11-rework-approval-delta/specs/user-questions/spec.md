## ADDED Requirements

### Requirement: Outline badges can carry a tone

The system SHALL pass to the question an optional `badgeTone` on an outline item, and an optional `badge` and `badgeTone` on an outline detail. The tones are `added`, `removed` and `changed`. The system SHALL drop an unknown tone and keep its item or detail. A detail badge that is not a non-empty text SHALL make the outline malformed, like an item badge does today.

#### Scenario: A tone reaches the question and an unknown tone is dropped alone

- **WHEN** an extension asks to confirm with an outline whose item has the badge "Changed" and the tone "changed", and whose detail has the badge "Added" and the tone "added", and then asks again with the item's tone "purple"
- **THEN** the first question's tabs equal the given tabs, tones and detail badge included
- **AND** the second question's outline still has the item with its badge "Changed" and no `badgeTone` key, and its detail unchanged
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "a badge tone reaches the question and an unknown tone is dropped alone"'`

### Requirement: Toned badges have their own colors

In both spec layouts, the system SHALL show the badge of an outline detail next to the detail's title, and SHALL color a badge by its tone: green for `added`, red for `removed` and amber for `changed`. A badge without a tone SHALL keep the neutral look.

#### Scenario: Four badges, four colors, in both layouts

- **WHEN** a confirmation is asked with an outlined tab whose items have the badges "Added" (tone `added`), "Changed" (tone `changed`), "Removed" (tone `removed`) and "Modified" (no tone), where the "Changed" item has a detail with the badge "Removed" (tone `removed`), and the user opens the tab with the spec layout "Two panes" in a window 1480 pixels wide, then the window shrinks to 640 pixels so the folded layout shows
- **THEN** in each layout, the four item badges show their texts and have four different text colors
- **AND** in each layout, the detail badge "Removed" is shown next to its detail's title, and has the same text color as the item badge "Removed"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "toned badges get their own colors in both layouts"`
