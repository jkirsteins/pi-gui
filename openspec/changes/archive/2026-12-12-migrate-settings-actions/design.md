# Design

## Context

- Backlog task TASK-204.7 (subtask of epic TASK-281) moves the settings screens to the shared action helper built by TASK-204.2. The helper's contract is `openspec/specs/action-feedback/spec.md`. The test hook is `openspec/specs/slow-main-test-hook/spec.md`.
- Helper code: `apps/desktop/src/app/actions/use-desktop-actions.ts` (`RunStateAction` with optional `optimistic` patch, `runAction`, `useActionStatuses`, `usePendingKeys`, `dismissAction`), `action-feedback.tsx` (`ActionPendingIndicator`, `ActionErrorAlert`, `isActionBusy`) and `action-keys.ts`. `runStateAction` never rejects. It answers `skipped`, `succeeded` or `failed`, and it fails on a rejected request or on the answer's per-request `actionError`, never on `lastError`.
- The settings save of agent turns (`TURN_SLOT_SETTINGS_KEY`, `settings-turns-section.tsx`) is already migrated and stays as it is.
- The decided scope (answers from the epic workflow thread, which count as the user's answers): every user action in `secondary-surfaces.tsx`, plus MCP Sign in, Cancel sign-in and Sign out in `settings-mcp-section.tsx`, plus the custom endpoint "Detect models" button, plus the click paths of the MCP "Check again" button (`use-mcp-status.ts`) and the Claude Code "Check again" button (`use-claude-code-status.ts`). Read-only loads and automatic refreshes stay out.
- The goal that these screens leave no direct user-action calls to main for TASK-204.9 came from the epic workflow agent, not from the user directly. The user sees it here for approval.
- Decisions made by the lead for the user to approve: which settings are optimistic, where errors show, per-item keys, how forms show errors, and the "Doing..." label pattern. They are written below.

## Spikes

All spikes ran on 2026-12-11 against this worktree's sources.

1. **Static check with the TypeScript AST.** A throwaway script (`/tmp/spike-204-7/check.cjs`, TypeScript from the primary checkout because the worktree has no `node_modules` yet) parsed the three in-scope files. It took the method names from the keys of `desktopIpc` in `apps/desktop/contracts/ipc.ts` (167 keys), skipped `getNotificationPermissionStatus`, `listMcpServers` and `listCustomProviders`, and flagged every other call of such a method that is not inside a function assigned to a property named `run`. Result: it flagged 20 `updateSnapshot` calls and 35 main calls (all of them in scope, for example `setDefaultModel` at `secondary-surfaces.tsx:137`, `signInMcpServer` at `settings-mcp-section.tsx:165`, `probeCustomProviderModels` at `settings-custom-endpoints-section.tsx:220`). It accepted `setTurnSlotSettings` at `secondary-surfaces.tsx:351`, the one call that already uses the helper. Subscriptions (`onWindowFocused`, `onNotificationPermissionStatusChanged`) are not `desktopIpc` keys, so they are never flagged. So the check fails today and passes only after the migration. `apps/desktop/tests/unit/renderer-copy.spec.ts` already imports `typescript` the same way.
2. **The test hook can hold and fail every channel the new tests use.** The hook wraps any channel registered with `ipcMain.handle` (`wrapMainIpcChannels` in `apps/desktop/tests/helpers/electron-app.ts`). `pi-gui:set-theme-mode`, `pi-gui:set-model-settings-scope-mode`, `pi-gui:set-skill-enabled` and `pi-gui:probe-custom-provider-models` are all registered with `ipcMain.handle` in `apps/desktop/electron/ipc/register-desktop-ipc.ts` (lines 358, 568, 709 and 694). A held call has not run main's handler yet, and a failing call never runs it, so main's state keeps the old value while held and after a forced failure.
3. **Defaults of a fresh test app.** `createEmptyDesktopAppState` in `apps/desktop/contracts/desktop-state.ts` sets `themeMode: "system"` and `modelSettingsScopeMode: "app-global"`. The tests can start from these values.
4. **How each control renders.** All controls are controlled by the snapshot or the runtime:
   - Theme mode: three radio inputs in a `role="radiogroup"` named "Theme" (`settings-appearance-section.tsx`), `checked={themeMode === option.mode}`. Not inside a `SettingsRow`.
   - Color preset and transparency: `SettingsSelect` and `SettingsSwitch` inside `SettingsRow`s, from `themePresetId` and `enableTransparency`.
   - Model scope: `SettingsSegmented` (buttons with `aria-pressed`) in the "Model settings scope" `SettingsRow` (`settings-general-section.tsx`). Labels "App global" and "Per repo".
   - Skill commands switch, default model and reasoning selects, model switches: from `runtime.settings` and `runtime.models`.
   - Terminal shell: a text input with a local draft, committed on blur or Enter.
   - Notification switches: from `notificationPreferences`. The permission buttons use one local `notificationPermissionPending` flag today.
   - Skills and extensions: `ResourceList` rows (`.resource-row`, switch labelled `Enable <title>`) and the `ResourceDetail` page (switch labelled "Enabled").
   - Providers: `ProviderRow` buttons; the API key dialog and the custom endpoint dialog keep their own `pending` and `error` state today.
   - MCP: one shared `pending` flag disables every row and the add form; every failure goes to one `problems` list at the top of the section.
5. **What applies at once without main.** `App.tsx` applies the color preset (`applyTheme`) and the `enable-transparency` class from the snapshot, so an optimistic patch changes the window at once. Light or dark follows main's `onThemeChanged` event, so an optimistic theme mode changes the radio at once and the window colours when main applies it.
6. **Skills in the core fixture.** `skills-settings.spec.ts` creates `.agents/skills/demo-skill/SKILL.md` in the workspace and the Skills page lists it as "Demo Skill" with a switch. Workspace skills are switchable; the bundled pi-gui skills are not. Main's `setSkillEnabled` keeps a switched-off skill in the list with `enabled: false`. So a per-item test can use two workspace skills.
7. **MCP sign-in in a core test.** `mcp-sign-in.spec.ts` needs an OAuth MCP server (`startOAuthMcpServer`), a stub browser and an `mcp.json` before a "Sign in" button appears. Main's `signIn` answers at once with the status; the login itself reports through `onMcpStatusChanged`. A skill switch proves the same per-item behaviour with far less setup, so the new spec uses skills. The MCP buttons are covered by the static check and by the existing `mcp-sign-in`, `bundled-mcp-servers`, `mcp-settings` and `shared-mcp-servers` specs.
8. **Button names must not change.** Existing specs find buttons by exact name ("Ask macOS", "Open System Settings", the detect button named by `ui.detecting` while it runs). TASK-204.2 renders `ActionPendingIndicator` as a sibling of the button (`sidebar.tsx`, the "Open folder" button), never inside it. This change does the same, so no button's accessible name changes.
9. **Progress labels and the copy check.** `renderer-copy.spec.ts` checks JSX text and JSX attributes of `features/settings` and `secondary-surfaces.tsx`. It does not check object properties such as `label:` passed to the helper. TASK-204.2 uses plain English labels. This change does the same.
10. **The two "Check again" hooks.** `useMcpStatus` (`use-mcp-status.ts`) calls `refreshMcpStatus` in three places: on window focus (`"unless-recent"`) and on mount (`"unless-recent"` or `"folder-shown"`), both inside its `useEffect`, and in `checkAgain` (`"check-again"`). `settings-mcp-section.tsx` calls that `checkAgain` both from its "Check again" button and after every server change (`apply`). The sidebar uses `useMcpStatus` only for `status`. Main's `refresh` (`electron/mcp/mcp-status-owner.ts:138`) says a `check-again` read "never takes the answer of a read that started before it". So a re-check after a server change must never be skipped as a duplicate of a pending click, or it would miss the change. `useClaudeCodeStatus` (`use-claude-code-status.ts`) reads with `getClaudeCodeStatus` on mount and follows `onClaudeCodeStatusChanged`. It calls `checkClaudeCode` only from `checkAgain`, which only the Providers page's button uses. The sidebar uses it only for `status`. So it has no automatic check to keep. A second run of the spike (`/tmp/spike-204-7/check2.cjs`, 2026-12-12) added both hooks, the read-only `getMcpStatus` and `getClaudeCodeStatus`, and the automatic-refresh allowance of Decision 9. It accepted `refreshMcpStatus` at `use-mcp-status.ts:40` (focus) and `:49` (mount) and flagged the click paths `refreshMcpStatus` at `use-mcp-status.ts:60` and `checkClaudeCode` at `use-claude-code-status.ts:26`.

## Goals / Non-Goals

**Goals:**

- Every in-scope action is busy at once, shows its indicator after 150 ms, runs once while pending, and shows its error next to its own control.
- Pure UI preferences apply at once and roll back on failure.
- The five in-scope files have no direct user-action calls to main left.

**Non-Goals:**

- Read-only loads, automatic MCP refreshes, the sidebar, the thread MCP card, the extension view panel, the `lastError` banner, translated labels (see the proposal).
- Any change to the helper, main, preload or contracts.

## Decisions

### 1. Which helper each action uses

- Calls that answer with `DesktopAppState` use `runStateAction` (the prop `SecondarySurfaces` already has).
- Calls that answer with something else use `runAction`: `requestNotificationPermission`, `openSystemNotificationSettings`, `openSkillInFinder`, `openExtensionInFinder`, `signInMcpServer`, `cancelMcpSignIn`, `signOutMcpServer`, `probeCustomProviderModels`, `refreshMcpStatus` (button only), `checkClaudeCode`.
- Each call is written as `runStateAction({ key, label, run: () => api.method(...) })` or `runAction({ key, label, run: ... })`, with the object literal passed directly. The static check (Decision 9) relies on this shape. No wrapper function around `runStateAction` or `runAction`.
- The calls stay in the five in-scope files. The MCP sign-in calls use `window.piApp` inside `run` in `settings-mcp-section.tsx`; the probe stays in the dialog in `settings-custom-endpoints-section.tsx`. No new action file.
- `SecondarySurfaces` no longer needs `setSnapshot`. Remove the prop and stop passing it in `App.tsx`. Remove the `updateSnapshot` import.

### 2. Optimistic actions

Only pure UI preferences are optimistic, with these patches:

| Action                          | Patch                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| `setThemeMode(mode)`            | `(state) => ({ ...state, themeMode: mode })`                                                     |
| `setThemePresetId(id)`          | `(state) => ({ ...state, themePresetId: id })`                                                   |
| `setEnableTransparency(on)`     | `(state) => ({ ...state, enableTransparency: on })`                                              |
| `setNotificationPreferences(p)` | `(state) => ({ ...state, notificationPreferences: { ...state.notificationPreferences, ...p } })` |

The helper drops the patch on success or failure, so a failure shows main's value again. Every other action is not optimistic: its control keeps main's value while pending and after a failure.

### 3. Keys and labels

New keys go in their own block at the end of `apps/desktop/src/app/actions/action-keys.ts`, under a comment line `// Settings, Skills and Extensions`, to keep merges with TASK-204.5 and TASK-204.6 simple. `ws` is the workspace id the action is sent with.

| Action                                                           | Key                                                                                                          | Label                                                 |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `setThemeMode`                                                   | `SETTINGS_THEME_MODE_KEY = "settings-theme-mode"`                                                            | `Saving theme...`                                     |
| `setThemePresetId`                                               | `SETTINGS_THEME_PRESET_KEY = "settings-theme-preset"`                                                        | `Saving color preset...`                              |
| `setEnableTransparency`                                          | `SETTINGS_TRANSPARENCY_KEY = "settings-transparency"`                                                        | `Saving transparency...`                              |
| `setNotificationPreferences`                                     | `notificationPreferenceKey(field)` -> `settings-notification-preference:${field}`                            | `Saving notification setting...`                      |
| `requestNotificationPermission`                                  | `NOTIFICATION_PERMISSION_REQUEST_KEY = "notification-permission-request"`                                    | `Asking macOS...`                                     |
| `openSystemNotificationSettings`                                 | `NOTIFICATION_SETTINGS_OPEN_KEY = "notification-settings-open"`                                              | `Opening System Settings...`                          |
| `setModelSettingsScopeMode`                                      | `SETTINGS_MODEL_SCOPE_KEY = "settings-model-scope"`                                                          | `Saving model scope...`                               |
| `setIntegratedTerminalShell`                                     | `SETTINGS_TERMINAL_SHELL_KEY = "settings-terminal-shell"`                                                    | `Saving shell...`                                     |
| `setEnableSkillCommands`                                         | `settingsSkillCommandsKey(ws)` -> `settings-skill-commands:${ws}`                                            | `Saving skill commands...`                            |
| `setDefaultModel`                                                | `settingsDefaultModelKey(ws)` -> `settings-default-model:${ws}`                                              | `Saving default model...`                             |
| `setDefaultThinkingLevel`                                        | `settingsThinkingLevelKey(ws)` -> `settings-thinking-level:${ws}`                                            | `Saving reasoning level...`                           |
| `setScopedModelPatterns`                                         | `settingsModelPatternsKey(ws)` -> `settings-model-patterns:${ws}`                                            | `Saving enabled models...`                            |
| `loginProvider`, `logoutProvider` (provider row)                 | `providerAuthKey(providerId)` -> `provider-auth:${providerId}`                                               | `Signing in...`, `Signing out...`                     |
| `setProviderApiKey`, `logoutProvider` (API key dialog)           | `providerApiKeyKey(providerId)` -> `provider-api-key:${providerId}`                                          | `Saving API key...`, `Removing API key...`            |
| `setCustomProvider`                                              | `CUSTOM_PROVIDER_SAVE_KEY = "custom-provider-save"`                                                          | `Saving endpoint...`                                  |
| `deleteCustomProvider`                                           | `customProviderDeleteKey(providerId)` -> `custom-provider-delete:${providerId}`                              | `Removing endpoint...`                                |
| `probeCustomProviderModels`                                      | `CUSTOM_PROVIDER_PROBE_KEY = "custom-provider-probe"`                                                        | `Detecting models...`                                 |
| `addMcpServer`                                                   | `mcpAddServerKey(ws)` -> `mcp-add-server:${ws}`                                                              | `Adding server...`                                    |
| `removeMcpServer`                                                | `mcpRemoveServerKey(ws, name)` -> `mcp-remove-server:${ws}:${name}`                                          | `Removing server...`                                  |
| `setMcpServerEnabled`                                            | `mcpToggleKey(ws, scope, name)` -> `mcp-toggle:${ws}:${scope}:${name}`                                       | `Turning server on...`, `Turning server off...`       |
| `setBundledMcpServerEnabled`                                     | `mcpToggleKey(ws, "bundled", name)`                                                                          | same as above                                         |
| `setCodemodeAlwaysOn`                                            | `mcpCodemodeKey(ws)` -> `mcp-codemode:${ws}`                                                                 | `Saving code mode...`                                 |
| `signInMcpServer`, `signOutMcpServer`                            | `mcpSignInKey(ws, scope, name)` -> `mcp-sign-in:${ws}:${scope}:${name}` (scope `"bundled"` for bundled rows) | `Signing in...`, `Signing out...`                     |
| `cancelMcpSignIn`                                                | `mcpCancelSignInKey(ws, name)` -> `mcp-cancel-sign-in:${ws}:${name}`                                         | `Cancelling sign-in...`                               |
| `setSkillEnabled`                                                | `skillToggleKey(ws, filePath)` -> `skill-toggle:${ws}:${filePath}`                                           | `Turning skill on...`, `Turning skill off...`         |
| `openSkillInFinder`                                              | `skillOpenFolderKey(ws, filePath)` -> `skill-open-folder:${ws}:${filePath}`                                  | `Opening folder...`                                   |
| `setExtensionEnabled`                                            | `extensionToggleKey(ws, path)` -> `extension-toggle:${ws}:${path}`                                           | `Turning extension on...`, `Turning extension off...` |
| `openExtensionInFinder`                                          | `extensionOpenFolderKey(ws, path)` -> `extension-open-folder:${ws}:${path}`                                  | `Opening folder...`                                   |
| `refreshRuntime` (Skills and Extensions page)                    | `customizeRefreshKey(ws)` -> `customize-refresh:${ws}`                                                       | `Refreshing...`                                       |
| `refreshMcpStatus(ws, "check-again")` (MCP "Check again" button) | `mcpCheckAgainKey(ws)` -> `mcp-check-again:${ws}`                                                            | `Checking servers...`                                 |
| `checkClaudeCode` (Claude Code "Check again" button)             | `CLAUDE_CODE_CHECK_KEY = "claude-code-check"`                                                                | `Checking Claude Code...`                             |

Notes on the keys:

- One key for `setScopedModelPatterns` per workspace, not per model. Each switch sends the whole list computed from the current list. Two lists in flight would undo each other. So all model switches are disabled while one save is pending.
- Sign in and Sign out share a key: a server shows only one of the two buttons at a time. Cancel has its own key, because it must run while a sign-in shows its progress.
- The API key dialog has one key for save and remove, so the dialog runs one request at a time.

### 4. Where feedback shows

A new optional prop `actionStatuses?: readonly ActionStatus[]` on `SettingsRow` (`settings-utils.tsx`) does the row work in one place:

- The `.settings-row` div gets `aria-busy="true"` while `isActionBusy(actionStatuses)`.
- `<ActionPendingIndicator statuses={actionStatuses} />` renders inside `.settings-row__control`, before the control.
- `<ActionErrorAlert statuses={actionStatuses} />` renders as the next sibling of the `.settings-row` div (the row and the alert are returned in a fragment).

`SettingsSelect` and `SettingsSegmented` get an optional `disabled` prop (on the `select`, and on every segmented button). `SettingsSwitch` already has one. Every control is disabled while its action is pending.

Placement per screen:

- **Appearance.** Theme mode: the radiogroup gets `aria-busy`, the radio inputs are disabled while pending, the indicator renders after the radiogroup's last tile inside the group, and `ActionErrorAlert` renders as the next sibling of the radiogroup div. Color preset and transparency: their `SettingsRow`s.
- **General.** Model scope, skill commands and shell: their `SettingsRow`s. On a failed shell save the text field goes back to main's value (`integratedTerminalShell`). `onSetIntegratedTerminalShell` returns the `ActionOutcome` promise so the section can reset its draft on `failed`.
- **Notifications.** Each switch: its `SettingsRow`. "Ask macOS" and "Open System Settings": the "Turn on" `SettingsRow` with the statuses of both keys; each button is disabled while either is pending. Remove the `notificationPermissionPending` state and prop. On a succeeded `requestNotificationPermission`, set the permission status from the answer as today.
- **Models.** Default model and reasoning: their `SettingsRow`s. Enabled models: `aria-busy`, indicator and alert on the "Enabled models" `.settings-section__header`, alert as the next sibling of that header; every model switch is disabled while pending.
- **Providers.** `ProviderRow` takes `actionStatuses` for `providerAuthKey(provider.id)` and works like `SettingsRow`; its buttons are disabled while pending. Custom endpoint rows: the same with `customProviderDeleteKey(entry.providerId)`; the delete error moves from the top `loadError` line to under the entry's row; `loadError` stays only for the list load.
- **MCP.** Each server row (`McpServerRow`, `BundledMcpServerRow`) takes the statuses of its own keys (toggle, sign-in, cancel, and remove for user servers), gets `aria-busy`, shows the indicator in `.settings-row__actions` and the alert as the next sibling of the row. A row's buttons and switch are disabled while any of its keys is pending; Cancel stays enabled while only the sign-in key is pending. The shared `pending` flag goes away. The add form uses `mcpAddServerKey`; the code mode switch uses its `SettingsRow`. The section's `error` state stays only for the list load; action errors no longer go to the `problems` list. After every MCP action settles, whatever its outcome, the section re-reads the list (`setReloadKey`) and, for server changes, calls `refreshAfterChange()` (Decision 5a), as `apply` calls `checkAgain()` today.
- **MCP "Check again".** The row that holds the button (the "Checked by pi" row) gets `aria-busy`, the indicator before the button in `.settings-row__control`, and the alert as the next sibling of the row. The button is disabled while the key is pending or while `status.checking`, as today. Its two texts stay ("Check again", and `mcp.checking` while pi reads).
- **Claude Code "Check again".** The `claude-code-notice` row gets `aria-busy`, the indicator before the button, and the alert as the next sibling of the row. The button is disabled while the key is pending.
- **Skills and Extensions.** `ResourceListItem` gets `actionKeys: readonly string[]`. The row becomes a small `ResourceRow` component that calls `useActionStatuses(item.actionKeys)`, sets `aria-busy` on `.resource-row`, disables the switch while pending, shows the indicator before the switch, and renders `ActionErrorAlert` as the next sibling of `.resource-row`. `ResourceDetail` gets `actionStatuses` for the item's toggle and open-folder keys: indicator in `.resource-detail__actions`, `aria-busy` on `.resource-detail__header`, alert as the next sibling of the header, switch and "Open folder" disabled while pending. The page Refresh button: `aria-busy` and disabled while pending, indicator before it in `.view-header__actions`, alert as the next sibling of the page's `.view-header`.

### 5. Forms

The provider API key dialog, the custom endpoint dialog (save and probe) and the MCP add form take their pending state and their main errors from the helper:

- The handler props return `Promise<ActionOutcome>` (or `ValueActionOutcome<T>` for `runAction`) instead of `Promise<string | undefined>`. Types: `onSetProviderApiKey`, `onRemoveProviderApiKey`, `onSaveCustomProvider`, `onDeleteCustomProvider`, and `McpSettingsActions.onAddServer`, `onRemoveServer`, `onSetServerEnabled`, `onSetBundledServerEnabled`, `onSetCodemodeAlwaysOn`.
- A form closes or clears only on `succeeded`. On `skipped` it does nothing. On `failed` it keeps its fields.
- Busy state: `isActionBusy(useActionStatuses([key]))` replaces the local `apiKeyPending`, `savePending`, `probePending` and MCP `pending` flags. The submit button gets `aria-busy` while busy, and `ActionPendingIndicator` renders next to it, outside it.
- Errors: `ActionErrorAlert` for the form's key renders where the form shows its error today (the API key dialog under the input, the endpoint dialog footer, the Models field of the endpoint dialog for the probe, the MCP add form's submit row). Local validation messages (invalid URL, no model selected, provider id rules, "select a workspace first", bridge unavailable) stay as local state: they are not main calls.
- Closing a dialog calls `dismissAction` for its keys, so a stale error does not show when it opens again.
- When no settings workspace is chosen, the provider handlers return `{ kind: "failed", error: t("settings.selectWorkspaceFirst") }` without calling main, as they return that text today.

### 5a. The two "Check again" hooks

- `useMcpStatus` returns `{ status, checkAgain, refreshAfterChange }`. `checkAgain()` is the button's click path: `runAction({ key: mcpCheckAgainKey(workspaceId), label: "Checking servers...", run: () => api.refreshMcpStatus(workspaceId, "check-again") })`, with the object literal written inline. It does nothing without a workspace or `window.piApp`. `refreshAfterChange` is `useCallback(() => { window.piApp?.refreshMcpStatus(workspaceId, "check-again").catch(...) }, [workspaceId])`, a direct call with today's logging. It is never skipped, so a re-check after a server change always runs (Spike 10).
- `settings-mcp-section.tsx` calls `refreshAfterChange()` where `apply` calls `checkAgain()` today, and wires the button to `checkAgain`.
- The focus and mount refreshes in the `useEffect` of `useMcpStatus` stay as they are.
- `useClaudeCodeStatus().checkAgain()` becomes `runAction({ key: CLAUDE_CODE_CHECK_KEY, label: "Checking Claude Code...", run: () => api.checkClaudeCode() })`, inline. Its mount read and subscription stay. The answer still arrives through `onClaudeCodeStatusChanged`, as today.
- The sidebar's calls of both hooks do not change, and it shows no new feedback.

### 6. The probe

`run` calls `api.probeCustomProviderModels(...)`. When the answer has `ok: false`, `run` throws `new Error(result.error)`, so the helper shows the message inline like any failure. On `succeeded` the dialog sets the candidate models from the value. The focus return after the probe (`restoreProbeFocusRef`) keys on the helper's busy state instead of `probePending`. The button keeps its two texts ("Detect models", and `ui.detecting` while busy).

### 7. Model patterns

`onSetScopedModelPatterns` uses `settingsModelPatternsKey(ws)`. While it is pending, every model switch is disabled, so no second list is sent from a stale list.

### 8. Labels

Labels are plain English strings with the "Doing..." pattern (table in Decision 3), passed as `label`. They are not translated (Spike 9). The turn settings label stays as it is.

### 9. The static check

New unit spec `apps/desktop/tests/unit/settings-actions-use-helper.spec.ts`, test "settings screens call main only through the action helper":

- Files: `src/app/secondary-surfaces.tsx`, `src/features/settings/settings-mcp-section.tsx`, `src/features/settings/settings-custom-endpoints-section.tsx`, `src/features/mcp/use-mcp-status.ts`, `src/features/claude-code/use-claude-code-status.ts`.
- Main methods: `Object.keys(desktopIpc)` imported from `apps/desktop/contracts/ipc.ts`.
- Read-only allowlist: `getNotificationPermissionStatus`, `listMcpServers`, `listCustomProviders`, `getMcpStatus`, `getClaudeCodeStatus`.
- Automatic-refresh allowance: in `use-mcp-status.ts` only, a `refreshMcpStatus` call is allowed outside a helper `run` when it is inside an arrow function passed as the first argument to `useEffect`, or inside the initializer of a variable declaration named `refreshAfterChange`.
- Offenders: every call whose callee is the identifier `updateSnapshot`; every call `x.m(...)` (property access, optional chain included) whose name `m` is a main method, not on the allowlist and not under the automatic-refresh allowance, unless an enclosing arrow function or function expression is the initializer of a property named `run` in an object literal that is the first argument of a call whose callee is the identifier `runStateAction` or `runAction`.
- In-scope list, each of which must be found inside such a `run` function at least once: `setDefaultModel`, `setDefaultThinkingLevel`, `setEnableSkillCommands`, `setScopedModelPatterns`, `setModelSettingsScopeMode`, `loginProvider`, `logoutProvider`, `setProviderApiKey`, `setCustomProvider`, `deleteCustomProvider`, `probeCustomProviderModels`, `addMcpServer`, `removeMcpServer`, `setMcpServerEnabled`, `setBundledMcpServerEnabled`, `setCodemodeAlwaysOn`, `signInMcpServer`, `cancelMcpSignIn`, `signOutMcpServer`, `setSkillEnabled`, `openSkillInFinder`, `setExtensionEnabled`, `openExtensionInFinder`, `setThemeMode`, `setThemePresetId`, `setNotificationPreferences`, `setTurnSlotSettings`, `setIntegratedTerminalShell`, `requestNotificationPermission`, `openSystemNotificationSettings`, `refreshRuntime`, `setEnableTransparency`, `refreshMcpStatus`, `checkClaudeCode`. This stops the check from passing because calls moved to another file.
- The test reports offenders as `file:line method`, and expects the offender list to be empty and the missing in-scope list to be empty.

TASK-204.9 will add a repository-wide `pnpm check` rule. This test covers only the five files of this change.

### 10. The new core spec

`apps/desktop/tests/core/responsive-settings-actions.spec.ts` is a new file, so it does not conflict with sibling tasks that edit `responsive-actions.spec.ts`. It reuses `slowMainIpc`, `releaseMainIpc`, `readMainIpcCalls`, `waitForMainIpcCalls` and `getDesktopState` from `tests/helpers/electron-app.ts`, and `desktopIpc` for channel names. "Directly under" means the element's next sibling, as `alertUnder` in `responsive-actions.spec.ts` checks (`xpath=following-sibling::*[1][@role='alert']`). A second click on a disabled control uses `click({ force: true })`, as `responsive-actions.spec.ts` does. The probe test holds the channel with `failWith`, so main never fetches the URL and no model server is needed.

## Risks / Trade-offs

- **A provider sign-in can take minutes.** `loginProvider` waits for the OAuth flow, so the provider row stays busy that long. This is correct feedback, and the row's buttons are disabled meanwhile, as a second login would be refused anyway.
- **Theme mode shows the choice before the colours.** Light or dark follows main's theme event, so the window colours change when main applies the mode. The radio itself changes at once.
- **The static check knows only the five files.** A new settings file that calls main directly is not caught until TASK-204.9's repository-wide rule lands.
- **Label text is English only.** A Chinese user sees English progress text in the indicator's tooltip and accessible name, as for the sidebar actions today.

## Migration Plan

One pull request, no data change, nothing to roll back beyond reverting it. Order of work: keys, shared row feedback, then screen by screen, each with its test (see tasks.md).
