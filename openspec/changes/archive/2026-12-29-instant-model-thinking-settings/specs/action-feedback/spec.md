## ADDED Requirements

### Requirement: A model or thinking pick shows on its chip at once

A model change ("Changing model...") or thinking change ("Changing thinking level...") of the open thread SHALL be one action per thread from the footer picker, `/model`, `/thinking` and the palette. Its chip SHALL show the new value within 150 ms, marked busy while the change is pending. The chips, the slash options and the composer SHALL stay usable, and a newer pick SHALL replace a pending one. A failed change SHALL show the old value, with its error under the composer.

#### Scenario: A held model change shows at once and can be replaced, and a failed thinking change goes back

- **WHEN** main's set-model handler is held and the user picks GPT-4o in the footer model picker of a thread on "openai:gpt-5"
- **THEN** within 150 ms of the click the chip shows "openai:gpt-4o", it is enabled and has `aria-busy="true"`, and later the composer shows a status whose name starts with "Changing model"
- **AND** while it is held the user can type a message, and the Send button is enabled
- **WHEN** the user types "/model" and picks GPT-5 while the first change is held, and the handler is released
- **THEN** the chip shows "openai:gpt-5" from the second pick on, it never shows "openai:gpt-4o" again, main's set-model handler has been called exactly twice, and main's state has "gpt-5" for the thread
- **WHEN** main's thinking-level handler is held and set to fail with "forced thinking failure", the user types "/thinking" and picks another level, and the handler is released
- **THEN** within 150 ms of the pick the thinking chip shows the new level
- **AND** after release it shows the old level, and the alert area under the composer shows an alert containing "forced thinking failure"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "a held model change shows at once and can be replaced, and a failed thinking change goes back"`

### Requirement: Settings that reload threads show their new value at once

The controls for skills, extensions, skill commands, MCP servers, code mode, phone access, default model, default thinking level, enabled models and model scope SHALL show a new value within 150 ms and stay enabled while it is pending. A newer change SHALL replace a pending one. When the change fails, the control SHALL show main's value again together with the inline error.

#### Scenario: Every other setting shows its new value at once and goes back on failure

- **WHEN** for each of an extension switch, the skill commands switch, the code mode switch, an MCP server switch, the default model, the default thinking level, an enabled-model switch and, on macOS, the phone access switch, main's handler is held and set to fail with "forced setting failure", the user changes the control, and the handler is released
- **THEN** for each, the control shows the new value within 150 ms of the change and is enabled while the handler is held
- **AND** after release it shows the old value, and an alert containing "forced setting failure" is shown under its row
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "every other setting shows its new value at once and goes back on failure"`

#### Scenario: An MCP switch does not flip back before its list is read again

- **WHEN** the user turns an MCP server off while main's list-servers handler is held, and main has saved the change
- **THEN** the switch is off while the list is held and after it is released, and it is never shown on in between
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "an mcp switch does not flip back before its list is read again"`

#### Scenario: Two quick changes to the enabled models keep both

- **GIVEN** three models are enabled
- **WHEN** main's enabled-models handler is held, the user turns off the first model and then the second, and the handler is released
- **THEN** both switches are off while held and after release, and main's enabled patterns hold only the third model
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "two quick changes to the enabled models keep both"`

## MODIFIED Requirements

### Requirement: Settings actions give feedback on their control

Each settings action SHALL mark its control or row busy at once (`aria-busy="true"`) and show its pending indicator after 150 ms with a progress text in the form "Doing..." (for example "Saving model scope..."). Except for the UI preferences and the controls in "Settings that reload threads show their new value at once", a control SHALL be disabled while its action is pending, and SHALL keep showing main's value then and after a failure.

#### Scenario: A model scope change shows progress, runs once and keeps the saved value on failure

- **WHEN** main's model-scope handler is held, the user clicks "Per repo" in the "Model settings scope" control of Settings > General, and the handler is released; then the handler is held and set to fail with "forced scope failure", the user clicks "App global", and the handler is released
- **THEN** within 150 ms of the first click "Per repo" is pressed, both buttons are enabled, and the row has `aria-busy="true"`, and later it shows a status whose name starts with "Saving model scope"
- **AND** after that release "Per repo" is still pressed, and main's model-scope handler has been called exactly once
- **AND** while the failing change is held "App global" is pressed
- **AND** after that release "Per repo" is pressed and an alert containing "forced scope failure" and not containing "Error invoking remote method" is shown directly under the "Model settings scope" row
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "a model scope change shows progress, runs once and keeps the saved value on failure"`

### Requirement: Settings action errors show next to their control

A failed settings action SHALL show its error, without Electron's "Error invoking remote method" prefix and with a Dismiss button, directly under the settings row or control that started it. A per-item action (on a skill, an extension, an MCP server, a provider or a custom endpoint) SHALL show its feedback on that item's row, and the same action on another item SHALL still run. A form (provider API key, custom endpoint save, MCP add server) SHALL show its error where it shows it today.

#### Scenario: A skill switch shows progress on its own row and a failure shows under that row

- **GIVEN** a workspace with the skills `alpha-skill` and `beta-skill`, both on, and the Skills page open on that workspace
- **WHEN** main's set-skill-enabled handler is held for 2 seconds, the user clicks the switch of "Alpha Skill" and then the switch of "Beta Skill", and the handler is released; then the handler is held and set to fail with "forced skill failure", the user clicks the switch of "Alpha Skill", and the handler is released
- **THEN** each switch is unchecked within 150 ms of its click and stays unchecked and enabled for the 2 seconds, and both rows have `aria-busy="true"` and show a status whose name starts with "Turning skill off"
- **AND** after that release both switches are still unchecked
- **AND** while the failing change is held the switch of "Alpha Skill" is checked
- **AND** after the failing release it is unchecked, an alert containing "forced skill failure" and not containing "Error invoking remote method" is shown directly under the row of "Alpha Skill", and no alert is shown under the row of "Beta Skill"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "a skill switch shows progress on its own row and a failure shows under that row"`

#### Scenario: Detecting endpoint models shows progress, runs once and shows its error in the dialog

- **WHEN** in Settings > Providers the user opens "Add endpoint" and fills the Base URL with a valid http URL, main's probe handler is held and set to fail with "forced probe failure", the user clicks the dialog's detect-models button twice, and the handler is released
- **THEN** while held the detect-models button is disabled and has `aria-busy="true"`, the dialog shows a status whose name starts with "Detecting models", and main's probe handler has been called exactly once
- **AND** after release the dialog shows an alert containing "forced probe failure" and not containing "Error invoking remote method"
- **AND** clicking that alert's Dismiss button removes it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "detecting endpoint models shows progress, runs once and shows its error in the dialog"`

### Requirement: A pending action runs only once

While an action is pending, starting it again SHALL run nothing: main SHALL receive no second request, whether from a double click, a menu, a row button or a keyboard shortcut. Its menu items and buttons SHALL be disabled. Model and thinking picks, and settings that show their new value at once, SHALL replace the pending change instead. Other actions, and the same action on another thread or project, SHALL still run. Once an action settles it SHALL be possible to start it again.

#### Scenario: A second start of a pending action runs nothing

- **WHEN** an action with a given identity is pending and the same action is started again, and an action with a different identity is started
- **THEN** the second start reports that it was skipped and its work function is not called
- **AND** the different action runs
- **AND** after the first action settles, the same action can be started and runs
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "a second start of a pending action runs nothing"`

#### Scenario: A pending project action is disabled in its menu

- **WHEN** main's detect-icon handler is held, the user chooses "Detect icon again" in a project's menu and opens that menu again
- **THEN** "Detect icon again" is disabled in the reopened menu
- **AND** after release main's detect-icon handler has been called exactly once and the item is enabled the next time the menu opens
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "a pending project action is disabled in its menu"`

## REMOVED Requirements

### Requirement: Model and thinking changes give feedback at the model picker

**Reason**: The chip no longer keeps the old value and is no longer locked while a change is pending.
**Migration**: See "A model or thinking pick shows on its chip at once".
