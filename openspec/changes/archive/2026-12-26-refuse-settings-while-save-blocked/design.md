## Context

`UiStatePersistence` in `apps/desktop/electron/persistence/ui-state-persistence.ts` has a readiness: `pending`, `ready` or `blocked`. Startup calls `block()` through `AppStore.blockPersistence()` when it cannot load, restore, validate or migrate the saved state. While not ready, `requestSave()` does nothing and `flushNow()` returns without writing.

Setters in `apps/desktop/electron/application/app-store.ts` save in three ways today:

- `flushNow({ uiStateOnly: true })` in a try/catch with rollback: bundled MCP switch, built-in extension switch, phone access, relay URL, workbench template. A blocked save does not throw, so the rollback never runs.
- `persistUiState()` (full `flushNow()`) with no rollback: turn slot settings.
- `schedulePersistUiState()` (debounced `requestSave()`): theme mode, theme preset, transparency, notification preferences, terminal shell, model settings scope, and layout and selection state.

Phone access and the relay URL refuse with their own `if (!this.uiStatePersistence.ready)` checks (TASK-360.4).

## Goals / Non-Goals

**Goals:** the confirmed understanding. A setting change while saving is blocked is refused with a visible error. The old value stays in effect and on screen. One shared check in the save path does it. Normal saves behave as today.

**Non-Goals:**

- Why or when saving becomes blocked, and startup recovery.
- The full save `flushNow()` and the background save `requestSave()`. Their callers are quit (`flushPersistence`), orchestration child notices, the save scheduler, drafts, layout, selection, read marks, pins, attachments and `withError`. They keep skipping silently while blocked.
- Layout and view state: active view, sidebar collapsed, thread grouping, collapsed folders, folder order, pinned order. These are layout, not settings.
- Settings saved in pi's own files (default model, thinking level, skills, user extensions, mcp.json servers, code mode, providers). They do not save through app state.
- `appGlobalModelSettings` in `ui-state.json`. It is a copy of pi's global model settings, written by `refreshState`, not by a setting setter.

## Decisions

### 1. The shared check: a settings save rejects while not ready

In `UiStatePersistence.flushNow`, when `options?.uiStateOnly` is true and readiness is not `ready`, reject with `new Error(SETTINGS_NOT_SAVED_MESSAGE)`:

```ts
const SETTINGS_NOT_SAVED_MESSAGE = "Settings cannot change while saved settings cannot be written.";
```

Keep the constant module-private (not exported), so the owner's export list stays `UiStatePersistence` and `UiStateSnapshot`. Tests use the literal text.

The full save (`flushNow()` without `uiStateOnly`) keeps returning without writing while not ready. So quit, orchestration notices and the save scheduler do not change.

`pending` is refused too. No setter can reach it: every setter awaits `initialize()` first, which ends in `ready` or `blocked`. A write while pending would overwrite a file that is not read yet, so refusing is the safe answer.

`uiStateOnly` already means "settings that live only there and roll back when that write fails" (the method's doc comment). So no new method is needed, and the "Only the UI state owner can write UI state" member list does not change. Update the doc comment to say it rejects while saving is blocked.

### 2. One helper for setters that save in the background today

Add to `AppStore`:

```ts
/** Saves a setting already applied; when the save fails, `restore` puts the old value back and the error is rethrown. */
private async saveSetting(restore: () => void): Promise<void> {
  try {
    await this.uiStatePersistence.flushNow({ uiStateOnly: true });
  } catch (error) {
    restore();
    this.state = { ...this.state, revision: this.state.revision + 1 };
    this.emit();
    throw error;
  }
}
```

The emit after `restore` covers an emit from other work during the await that published the unsaved value.

Each converted setter keeps its validation and early return, sets its field as today, then calls `await this.saveSetting(restore)` in place of `this.schedulePersistUiState()` or `await this.persistUiState()`. `restore` puts back only its own field, and only when the field still holds the value this call set (compare by `===`), so a concurrent change of that field is not undone. Then the setter emits or refreshes as today.

The helper rethrows instead of returning `withError`, because:

- `setEnableTransparency`'s IPC handler (`register-desktop-ipc.ts`, `runUnscopedStateAction`) calls `capabilities.setTransparency(enabled)` after the setter returns. A thrown error stops it. A returned error state would not, and that handler has no action error scope, so the renderer would not get `actionError` either.
- The renderer's shared runner (`createStateActionRunner` in `src/app/actions/use-desktop-actions.ts`) shows a rejected action as the row's inline error and drops the optimistic value. The guard test `tests/unit/settings-actions-use-helper.spec.ts` already makes every settings action go through that runner.

### 3. The setter inventory

| Setter | Today | After |
| --- | --- | --- |
| `setBundledMcpServerEnabled` | `flushNow({ uiStateOnly })`, rollback, `withError` | unchanged code; the shared check refuses |
| `setBuiltinExtensionEnabled` (from `setExtensionEnabled`) | same | unchanged code; the shared check refuses |
| `setPhoneAccessEnabled` | own `ready` check, then same | own refusal removed (Decision 4) |
| `setRemoteRelayUrl` | own `ready` check, then same | own `ready` check removed (Decision 4) |
| `saveTaskWorkbenchTemplate` | `requireWorkbenchTask` refuses when not ready, then same | unchanged |
| `setTurnSlotSettings` | `persistUiState()`, no rollback | `saveSetting`; `applyTurnSlotSettings()` moves after the save |
| `setNotificationPreferences` | `schedulePersistUiState()` | `saveSetting` |
| `setIntegratedTerminalShell` | `schedulePersistUiState()` | `saveSetting` |
| `setEnableTransparency` | `schedulePersistUiState()` | `saveSetting` |
| `setThemeMode` | `schedulePersistUiState()` | `saveSetting` |
| `setThemePresetId` | `schedulePersistUiState()` | `saveSetting` |
| `setModelSettingsScopeMode` | `schedulePersistUiState()` | `saveSetting`; `restoreGlobalModelSettings` stays before it |

`saveTaskWorkbenchTemplate` keeps `requireWorkbenchTask`, because `getTaskWorkbenchTemplate` uses the same guard. Its own message stays.

`setModelSettingsScopeMode`: when switching to `app-global`, `restoreGlobalModelSettings` still runs first, as today. If the save is then refused, the mode goes back to `per-repo`. In `per-repo` mode with stored global settings, `refreshStateNow` already writes the stored copy back into pi when it differs, so the early restore has no lasting effect. Keeping the order keeps today's behaviour when the restore fails.

`setTurnSlotSettings` today applies the settings to the load monitor and turn gate before it saves. After this change it applies them only after the save succeeds, so a refused change never takes effect.

Converted setters now write `ui-state.json` at once instead of 250 ms later. Each is a user action in Settings, so the extra writes are few. The MCP and built-in switches already work this way.

### 4. Phone access and relay URL fold into the shared check

- `setPhoneAccessEnabled`: remove `const ready` and the `if (!ready)` refusal. The early return becomes `if (process.platform !== "darwin" || this.phoneAccessEffective() === enabled)`. While blocked, `phoneAccessEffective()` is false, so the switch shows off. Turning it on sets the field, the save rejects, the rollback runs and `withError` shows the shared message. Turning it off while it shows off is a no-op, as the switch cannot be clicked to off there anyway.
- `setRemoteRelayUrl`: remove the `if (!this.uiStatePersistence.ready)` block. The URL check still runs first.
- `phoneAccessEffective()` keeps its `ready` check. It decides whether the bridge runs, not whether a save is refused.
- The message changes from "Phone access cannot change ..." and "The relay URL cannot change ..." to the shared message. The phone test in `remote-bridge.spec.ts` changes its expected text.

## Spikes

All spikes ran in `/tmp/spike391`, outside the worktree, against this worktree's code after `pnpm install` and `pnpm --filter @pi-gui/desktop build`.

1. `UiStatePersistence` bundled with esbuild and run in node. After `block()`, `flushNow({ uiStateOnly: true })` and `flushNow()` both resolved and wrote no file. After `markReady()`, `flushNow({ uiStateOnly: true })` wrote `ui-state.json`. Confirms the silent no-op.
2. Electron, with a corrupt `attachments/probe.json` (the TASK-360.4 test's way to block). Startup blocks after restoring the saved settings, but the store has no folders, and `addWorkspacePath` fails with "Cannot prune corrupt saved attachments". So the MCP and built-in switches, which need a folder, cannot be reached in this blocked state.
3. Electron, with an invalid `ui-state.json`: `{"version":19,"composerDraftsBySession":5}` plus a bundled server `switchable` from `PI_APP_TEST_BUNDLED_MCP_SERVERS`. Startup blocks and shows defaults (theme `system`). `addWorkspacePath` works. The MCP settings page shows "Enable switchable" checked. Today's bug reproduced:
   - Clicking the switch turned it off with no error.
   - `piApp.setThemeMode("light")` resolved with theme `light` and no `actionError`.
   - `piApp.setExtensionEnabled(ws, "<inline:pi-gui-scheduled-tasks>", false)` resolved with no `actionError`, and `runtimeByWorkspace[ws].extensions` then listed `<inline:pi-gui-scheduled-tasks>` with `enabled: false`.
   - After quit, `ui-state.json` still had the seeded bytes.
   - Defaults seen: scope `app-global`, preset `default`, transparency `false`, shell `""`, notifications `{"backgroundFailure":true,"attentionNeeded":true}`, turn slots `cap: 5`.

   So the tests use this invalid `ui-state.json` to block saving.

## Review bar

The scenario checks prove:

- `flushNow({ uiStateOnly: true })` rejects with the shared message and writes nothing while blocked and while pending; the full `flushNow()` still resolves and writes nothing while blocked; a ready settings save writes the file.
- In the real Electron app with saving blocked: the bundled MCP switch click is refused with the shared message in an alert, stays on, and stays on after a restart; `ui-state.json` keeps its bytes.
- Through `window.piApp` with saving blocked: each of the other app-state setters in Decision 3 is refused with the shared message, and the app state (and for the built-in switch, the runtime extension list) still shows the old value.
- With saving working: the converted setters' values are in `ui-state.json` and come back after a restart.
- On macOS: phone access and the relay URL are refused with the shared message.

They leave out (accepted risks):

- The inline error rendering for each converted setter's own row. Only the MCP row and the phone access row are checked in the UI. The others rely on the shared renderer runner, which the existing guard test enforces.
- The blocked state caused by a corrupt attachment or a failed migration. The check is the readiness flag, so any cause behaves the same; only the invalid `ui-state.json` cause is run.
- Phone access and relay URL on Linux and Windows. Those setters do nothing there, and the test skips off macOS.
- The concurrent-change guard in `restore` (Decision 2). No test races two changes of one field.
- `saveTaskWorkbenchTemplate`, whose own guard is unchanged.
