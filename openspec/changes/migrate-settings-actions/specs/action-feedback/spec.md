## ADDED Requirements

### Requirement: Settings screens call main only through the action helper

Every user action in `secondary-surfaces.tsx`, the MCP Sign in, Cancel sign-in, Sign out and "Check again" buttons, the Claude Code "Check again" button, and the "Detect models" button SHALL call main through the shared action lifecycle (`runStateAction` or `runAction`). Read-only loads, automatic refreshes and event subscriptions are not user actions.

#### Scenario: Settings screens call main only through the action helper

- **WHEN** the TypeScript sources of `secondary-surfaces.tsx`, `settings-mcp-section.tsx`, `settings-custom-endpoints-section.tsx`, `use-mcp-status.ts` and `use-claude-code-status.ts` are parsed
- **THEN** none of them calls `updateSnapshot`
- **AND** every call of a method whose name is a key of `desktopIpc`, except the read-only `getNotificationPermissionStatus`, `listMcpServers`, `listCustomProviders`, `getMcpStatus` and `getClaudeCodeStatus`, is inside the `run` function of an object literal passed directly to `runStateAction` or `runAction`
- **AND** the only exception is a `refreshMcpStatus` call in `use-mcp-status.ts` inside a function passed to `useEffect`, with a mode argument whose string literals are only `"unless-recent"` or `"folder-shown"`, or inside the initializer of `refreshAfterChange` (the automatic refreshes)
- **AND** after removing parentheses, `as`, `satisfies`, `!` and type assertions, every reference to such a method is the callee of one of the calls allowed above: no computed access like `api["setThemeMode"]`, no destructuring, no alias, no `.call` or `.bind`, no passing it as a value; a `!api.method` presence check is the only other use allowed
- **AND** in `settings-mcp-section.tsx`, `refreshAfterChange` appears only as the un-renamed binding from `useMcpStatus(...)`, as the callee of a call inside `apply`, and in `apply`'s dependency list; every call of `apply` or `run` there passes an arrow function whose body is one `actions.<name>(...)` call, except `run` passing its own `change` parameter to `apply`; in `use-mcp-status.ts` it appears only as its interface member, its declaration and the returned property; and no other file under `apps/desktop/src` mentions it
- **AND** the same test feeds the check each known bypass as inline source (a wrapped computed call, an aliased method, a destructured method, `.call`, a renamed or value-passed `refreshAfterChange`, `apply` called from a click) and expects an offender for each
- **AND** each method of the in-scope list in design.md is called inside such a `run` function at least once
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/settings-actions-use-helper.spec.ts -g "settings screens call main only through the action helper"`

### Requirement: Settings actions give feedback on their control

Each settings action SHALL mark its control or row busy at once (`aria-busy="true"`), show its pending indicator after 150 ms with a progress text in the form "Doing..." (for example "Saving model scope..."), and keep its control disabled while pending, so a second start sends no second request. Except for the UI preferences, a control SHALL keep showing main's value while its action is pending and after it fails.

#### Scenario: A model scope change shows progress, runs once and keeps the saved value on failure

- **WHEN** main's model-scope handler is held, the user clicks "Per repo" in the "Model settings scope" control of Settings > General, clicks it again, and the handler is released; then the handler is held and set to fail with "forced scope failure", the user clicks "App global", and the handler is released
- **THEN** while the first change is held, the "Model settings scope" row has `aria-busy="true"` and shows a status whose name starts with "Saving model scope", both buttons of the control are disabled, "App global" is still pressed, and main's model-scope handler has been called exactly once
- **AND** after that release "Per repo" is pressed
- **AND** while the failing change is held "Per repo" is still pressed
- **AND** after that release "Per repo" is still pressed and an alert containing "forced scope failure" and not containing "Error invoking remote method" is shown directly under the "Model settings scope" row
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "a model scope change shows progress, runs once and keeps the saved value on failure"`

### Requirement: Settings action errors show next to their control

A failed settings action SHALL show its error, without Electron's "Error invoking remote method" prefix and with a Dismiss button, directly under the settings row or control that started it. A per-item action (on a skill, an extension, an MCP server, a provider or a custom endpoint) SHALL show its feedback on that item's row, and the same action on another item SHALL still run. A form (provider API key, custom endpoint save, MCP add server) SHALL show its error where it shows it today.

#### Scenario: A skill switch shows progress on its own row and a failure shows under that row

- **GIVEN** a workspace with the skills `alpha-skill` and `beta-skill`, both on, and the Skills page open on that workspace
- **WHEN** main's set-skill-enabled handler is held, the user clicks the switch of "Alpha Skill" twice and the switch of "Beta Skill" once, and the handler is released; then the handler is held and set to fail with "forced skill failure", the user clicks the switch of "Alpha Skill", and the handler is released
- **THEN** while the first calls are held, the rows of "Alpha Skill" and "Beta Skill" each have `aria-busy="true"` and show a status whose name starts with "Turning skill off", both switches are still checked and disabled, and main's set-skill-enabled handler has been called exactly twice
- **AND** after that release both switches are unchecked
- **AND** after the failing release the switch of "Alpha Skill" is still unchecked, an alert containing "forced skill failure" and not containing "Error invoking remote method" is shown directly under the row of "Alpha Skill", and no alert is shown under the row of "Beta Skill"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "a skill switch shows progress on its own row and a failure shows under that row"`

#### Scenario: Detecting endpoint models shows progress, runs once and shows its error in the dialog

- **WHEN** in Settings > Providers the user opens "Add endpoint" and fills the Base URL with a valid http URL, main's probe handler is held and set to fail with "forced probe failure", the user clicks the dialog's detect-models button twice, and the handler is released
- **THEN** while held the detect-models button is disabled and has `aria-busy="true"`, the dialog shows a status whose name starts with "Detecting models", and main's probe handler has been called exactly once
- **AND** after release the dialog shows an alert containing "forced probe failure" and not containing "Error invoking remote method"
- **AND** clicking that alert's Dismiss button removes it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "detecting endpoint models shows progress, runs once and shows its error in the dialog"`

### Requirement: UI preferences apply at once and go back on failure

Theme mode, color preset, window transparency and the in-app notification switches SHALL show the new value as soon as the user changes them. When main fails the change, the control SHALL show main's value again together with the inline error.

#### Scenario: A theme change shows at once and a failure restores the old theme

- **GIVEN** the theme mode is "System"
- **WHEN** main's theme-mode handler is held, the user picks "Dark" in the Theme choice of Settings > Appearance, and the handler is released; then the handler is held and set to fail with "forced theme failure", the user picks "Light", and the handler is released
- **THEN** while the first change is held, "Dark" is checked, the Theme radio group has `aria-busy="true"` and shows a status whose name starts with "Saving theme", and main's state still has the theme mode "system"
- **AND** after that release "Dark" is checked and main's state has the theme mode "dark"
- **AND** while the failing change is held "Light" is checked
- **AND** after that release "Dark" is checked again and an alert containing "forced theme failure" and not containing "Error invoking remote method" is shown directly under the Theme radio group
- **AND** clicking that alert's Dismiss button removes it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-settings-actions.spec.ts -g "a theme change shows at once and a failure restores the old theme"`

### Requirement: Existing settings flows keep working

Moving the settings actions to the shared lifecycle SHALL NOT change what they do once they succeed.

#### Scenario: The existing settings, skills, extensions and MCP specs still pass

- **WHEN** every existing core spec that opens the Settings, Skills or Extensions screens (through the Settings button, the settings shortcut, the Skills or Extensions palette helpers, or the surface test ids) runs in full, except that `multi-window.spec.ts`, `runtime-process.spec.ts`, `sidebar-hierarchy.spec.ts` and `turn-gate.spec.ts` run only their tests that open these screens, and `workbench-tabs.spec.ts` is left out because its only such test fails on the merge base 2f5136e1 before the screen opens
- **THEN** they all pass
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts apps/desktop/tests/core/base-sync-chip.spec.ts apps/desktop/tests/core/bundled-mcp-servers.spec.ts apps/desktop/tests/core/bundled-skills.spec.ts apps/desktop/tests/core/claude-code-check.spec.ts apps/desktop/tests/core/collapsed-folder-activity.spec.ts apps/desktop/tests/core/command-palette.spec.ts apps/desktop/tests/core/composer-controls.spec.ts apps/desktop/tests/core/custom-endpoints.spec.ts apps/desktop/tests/core/enabled-model-globs.spec.ts apps/desktop/tests/core/extension-command-compatibility.spec.ts apps/desktop/tests/core/extension-dock-reload.spec.ts apps/desktop/tests/core/extension-examples.spec.ts apps/desktop/tests/core/extension-provider-models.spec.ts apps/desktop/tests/core/extensions.spec.ts apps/desktop/tests/core/instant-view-switching.spec.ts apps/desktop/tests/core/integrated-terminal.spec.ts apps/desktop/tests/core/mcp-settings.spec.ts apps/desktop/tests/core/mcp-sign-in.spec.ts apps/desktop/tests/core/mermaid-diagrams.spec.ts apps/desktop/tests/core/model-scope-toggle.spec.ts apps/desktop/tests/core/new-thread-composer.spec.ts apps/desktop/tests/core/notification-onboarding.spec.ts apps/desktop/tests/core/notification-settings.spec.ts apps/desktop/tests/core/provider-settings.spec.ts apps/desktop/tests/core/quiet-notifications.spec.ts apps/desktop/tests/core/saved-data-validation.spec.ts apps/desktop/tests/core/secondary-surface-inset.spec.ts apps/desktop/tests/core/settings-appearance.spec.ts apps/desktop/tests/core/settings-general.spec.ts apps/desktop/tests/core/settings-language.spec.ts apps/desktop/tests/core/shared-mcp-servers.spec.ts apps/desktop/tests/core/side-panel-tab-shortcuts.spec.ts apps/desktop/tests/core/sidebar-nav.spec.ts apps/desktop/tests/core/sidebar-quick-answers.spec.ts apps/desktop/tests/core/sidebar-stage-badge.spec.ts apps/desktop/tests/core/sidebar-toggle.spec.ts apps/desktop/tests/core/skills-settings.spec.ts apps/desktop/tests/core/task-summary.spec.ts apps/desktop/tests/core/window-controls.spec.ts && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/multi-window.spec.ts apps/desktop/tests/core/runtime-process.spec.ts apps/desktop/tests/core/sidebar-hierarchy.spec.ts apps/desktop/tests/core/turn-gate.spec.ts -g "agent turns settings|failed turn action|settings update keeps|two refused settings|settings read models, MCP servers and skills|switching a built-in off in Settings|worker titles are fainter but legible|pi extensions load and run only outside the main process|a slash command sent while pi starts is kept until pi is ready|the window opens and quit works while pi has not started|a view switch in one window leaves the other window|a late shell answer does not replace a newer saved value"`
