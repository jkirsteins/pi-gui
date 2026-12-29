## Why

When the user picks a model, a thinking level or a setting, the control keeps its old value until the desktop has finished the change. A skill switch waits for a session reload that can take seconds. The control is also locked during that time. On the phone the chip can show the old value again after the desktop said yes, because the answer and the new state travel separately.

## What Changes

- The shared client core gets one mechanism that holds a picked value until the desktop confirms or refuses it. The window and the phone both use it.
- The model chip and the thinking chip show the new value at once, on the desktop and on the phone. The composer stays usable.
- These settings show the new value at once: skills, extensions, skill commands, MCP servers, code mode, phone access, default model, default thinking level, enabled models and model scope.
- A refused change shows the old value again, with the error next to the control.
- The controls are no longer locked while a change is pending. The newest pick wins.
- Picks of one thread now apply in the order they were made, and a message waits for the picks made before it. Today two quick picks can end on the older one, and a quick message can go to the old model.

## Out of scope

- Theme, color preset, transparency and notifications. They are already instant.
- A settings screen on the phone. There is none.
- Blocked saves (TASK-391).
- Model picks on the New thread screen. They are local until the first message.
- The new model picker (TASK-470.4) and TASK-473.26.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-client-core`: the core holds picked values for both surfaces.
- `action-feedback`: model, thinking and settings controls show the new value at once and stay usable.
- `remote-client-core`: the phone composer shows a picked value at once and does not flip back.
- `composer-send`: a message uses the model and thinking level picked before it.

## Impact

- `crates/pi-client-core`, `crates/pi-client-wasm`, `crates/pi-remote-core`.
- `apps/desktop/src`: the action runner, the composer pickers, and the settings, skills and extensions screens.
- `apps/desktop/electron/ipc/register-desktop-ipc.ts` and `packages/pi-sdk-driver/src/session-supervisor.ts`: the order of picks and messages.
- No new protocol message, no new preload member and no Swift change.
