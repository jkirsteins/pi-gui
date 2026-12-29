## ADDED Requirements

### Requirement: The composer keeps an emoji that arrives in two halves

After an edit, the thread composer of the window SHALL keep the text as it was typed, also when the text holds only the first half of an emoji. When the second half arrives, the composer SHALL show the whole emoji, and the next draft save SHALL hold the whole emoji.

#### Scenario: An emoji inserted as two halves stays whole

- **WHEN** the composer of an open thread holds "hi ", and the two UTF-16 halves of the emoji U+1F600 are inserted by two separate insert actions
- **THEN** the composer shows "hi " and the whole emoji
- **AND** the draft saved for the thread is "hi " and the whole emoji
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts --grep "an emoji inserted as two halves stays whole"`
