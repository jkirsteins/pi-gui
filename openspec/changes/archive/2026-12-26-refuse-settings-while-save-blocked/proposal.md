## Why

When the desktop cannot load its saved app state at startup, saving goes into a "blocked" state. Then `flushNow()` writes nothing and returns as if it saved. A setting change looks saved, but it is lost on restart. The known case is the bundled MCP server switch in Settings (backlog task TASK-391). A spike showed the same for the theme, the built-in extension switches and the other settings that live in `ui-state.json`.

## What Changes

- A settings save (`flushNow({ uiStateOnly: true })`) rejects with one shared error while saving is not ready: "Settings cannot change while saved settings cannot be written." This is the one shared check.
- Every setting setter that saves through app state uses that save and rolls the value back when it rejects. So a refused change shows an error, and the old value stays in effect and on screen.
- Setters that today save in the background (theme mode, theme preset, transparency, notification preferences, terminal shell, model settings scope) and the turn slot setter now wait for the settings save, like the MCP switch already does.
- The phone access and relay URL setters drop their own readiness checks. The shared check refuses them now, with the shared message.
- When saving works, every setting saves and survives a restart as today.

Not changing: why or when saving becomes blocked, startup recovery, the full save `flushNow()` used by quit and other non-setting callers, and background saves (`requestSave()`) of drafts, layout, selection and attachments.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ui-state-persistence`: adds the requirement that setting changes are refused while saving is blocked.

## Impact

- `apps/desktop/electron/persistence/ui-state-persistence.ts`: `flushNow` with `uiStateOnly` rejects when not ready.
- `apps/desktop/electron/application/app-store.ts`: a `saveSetting` helper and the setting setters listed in `design.md`.
- Tests: a new unit test, a new core test file `apps/desktop/tests/core/settings-save-blocked.spec.ts`, and the updated phone access test in `apps/desktop/tests/core/remote-bridge.spec.ts`.
