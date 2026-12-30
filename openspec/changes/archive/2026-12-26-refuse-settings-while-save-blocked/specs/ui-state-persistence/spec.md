## ADDED Requirements

### Requirement: The settings save rejects while saving is blocked

A settings save, `flushNow({ uiStateOnly: true })`, SHALL reject with the error "Settings cannot change while saved settings cannot be written." and write nothing while the UI state owner is not ready. This SHALL be the only readiness check for setting changes. The full save `flushNow()` and `requestSave()` SHALL keep writing nothing and reporting no error while not ready.

#### Scenario: The settings save rejects while not ready and other saves stay silent

- **WHEN** a test makes a `UiStatePersistence` in an empty folder, with a snapshot whose `uiState` has theme mode "dark", and calls `flushNow({ uiStateOnly: true })` before `markReady()` or `block()`; then calls `block()` and calls `flushNow({ uiStateOnly: true })` and `flushNow()`; then makes a second owner on the same folder, calls `markReady()` and calls `flushNow({ uiStateOnly: true })`
- **THEN** both settings saves of the first owner reject with an error whose message is exactly "Settings cannot change while saved settings cannot be written."
- **AND** the full save of the blocked owner resolves
- **AND** the folder holds no `ui-state.json` before the second owner saves
- **AND** after the second owner's save, `ui-state.json` holds theme mode "dark"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ui-state-settings-save.spec.ts -g "the settings save rejects while not ready and other saves stay silent"`

### Requirement: Setting changes are refused while saving is blocked

Every setter of a setting in `ui-state.json` SHALL use the settings save and SHALL restore the old value when it rejects. A refused change SHALL show an error, and the old value SHALL stay in effect and on screen. This covers the bundled MCP and built-in extension switches, phone access, relay URL, turn slots, notifications, terminal shell, transparency, theme mode, theme preset and model settings scope. When saving is ready, a change SHALL be saved and survive a restart.

#### Scenario: A bundled MCP server switch is refused while saving is blocked and stays as it was after a restart

- **WHEN** the user data holds the invalid `ui-state.json` `{"version":19,"composerDraftsBySession":5}`, the app starts with a bundled server "switchable", the test adds a folder through `window.piApp.addWorkspacePath`, opens Settings > MCP servers and clicks "Enable switchable", which shows checked
- **THEN** the settings surface shows an element with role "alert" whose `.action-error__message` text is "Settings cannot change while saved settings cannot be written."
- **AND** "Enable switchable" stays checked
- **AND** after the app quits, `ui-state.json` has exactly the seeded bytes
- **AND** after a restart with the same user data, with the folder added again, "Enable switchable" is checked
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/settings-save-blocked.spec.ts -g "a bundled mcp server switch is refused while saving is blocked and stays as it was after a restart"`

#### Scenario: The other app-state settings are refused while saving is blocked

- **WHEN** the user data holds the invalid `ui-state.json` `{"version":19,"composerDraftsBySession":5}`, the app starts, the test adds a folder through `window.piApp.addWorkspacePath`, and then calls through `window.piApp`, one at a time: `setThemeMode("light")`, `setThemePresetId("nord")`, `setEnableTransparency(true)`, `setNotificationPreferences({ backgroundFailure: false })`, `setTurnSlotSettings({ cap: 3 })`, `setIntegratedTerminalShell("/bin/sh")`, `setModelSettingsScopeMode("per-repo")` and `setExtensionEnabled(<folder id>, "<inline:pi-gui-scheduled-tasks>", false)`
- **THEN** each of the first seven calls rejects with an error whose message contains "Settings cannot change while saved settings cannot be written."
- **AND** the `setExtensionEnabled` call resolves with `actionError` "Settings cannot change while saved settings cannot be written."
- **AND** `window.piApp.getState()` then shows theme mode "system", theme preset "default", transparency false, notification preference `backgroundFailure` true, turn slot `cap` 5, terminal shell "", model settings scope "app-global", and `runtimeByWorkspace[<folder id>].extensions` lists `<inline:pi-gui-scheduled-tasks>` with `enabled` true
- **AND** after the app quits, `ui-state.json` has exactly the seeded bytes
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/settings-save-blocked.spec.ts -g "the other app-state settings are refused while saving is blocked"`

#### Scenario: Phone access and the relay URL are refused through the shared check

- **WHEN** on macOS the user data holds a version 19 `ui-state.json` with phone access on and the relay URL "ws://127.0.0.1:9", and a corrupt `attachments/probe.json`; the app starts, the user clicks the phone access switch, and the test then calls `window.piApp.setRemoteRelayUrl("ws://127.0.0.1:10")`
- **THEN** the phone access row's alert shows "Settings cannot change while saved settings cannot be written.", the switch stays off and no bridge process runs
- **AND** the relay URL call resolves with `actionError` "Settings cannot change while saved settings cannot be written."
- **AND** after the app quits, `ui-state.json` still has phone access on and the relay URL "ws://127.0.0.1:9"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "phone access stays off while saved settings cannot be written"`

#### Scenario: With saving working, setting changes are saved and survive a restart

- **WHEN** the app starts with a fresh user data folder and one folder, and the test calls through `window.piApp`: `setThemeMode("light")`, `setThemePresetId("nord")`, `setEnableTransparency(true)`, `setNotificationPreferences({ backgroundFailure: false })`, `setTurnSlotSettings({ cap: 3 })`, `setIntegratedTerminalShell("/bin/sh")` and `setModelSettingsScopeMode("per-repo")`
- **THEN** each call resolves with no `actionError`
- **AND** right after the last call resolves, before any quit, `ui-state.json` holds theme mode "light", theme preset "nord", transparency true, `backgroundFailure` false, turn slot `cap` 3, terminal shell "/bin/sh" and model settings scope "per-repo"
- **AND** after a restart `window.piApp.getState()` shows the same seven values
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/settings-save-blocked.spec.ts -g "with saving working, setting changes are saved and survive a restart"`
