## Why

The renderer must never block on synchronous IPC. Today one call does: `readClipboardImage` in the preload uses `ipcRenderer.sendSync`. Both composers call it from their keydown handler on Cmd/Ctrl+V. Each call freezes the renderer until main answers.

For real keyboard input this read is dead code. Main already handles Cmd/Ctrl+V in its `before-input-event` handler. If the clipboard holds an image, main cancels the key and sends the image to the focused composer. The renderer keydown never fires in that case, so the sync read only costs a blocking round trip. This is backlog task TASK-204.1, part of the epic TASK-281 (pi-gui stays responsive).

The user decided to remove the renderer read, not to make it async. An async read cannot work in keydown: keydown must decide `preventDefault()` at once.

## What Changes

- Remove `readClipboardImage` from the preload API, the IPC contract, the `ipcMain` handler and its capability wiring in main.
- Remove `handleClipboardImageShortcut` and its calls in the thread composer and the new-thread composer.
- Keep main's `before-input-event` Cmd/Ctrl+V path and its `readClipboardImageAttachment`. It stays the only clipboard image read on the shortcut.
- Fix the renderer `paste` event path (Edit > Paste, context menu): it attaches a pasted image twice. Take image files from `clipboardData.files`, and fall back to `clipboardData.items` only when `files` has no image. Drag and drop stays unchanged.
- Add a guard test that fails when renderer or preload code uses `sendSync`.
- Move the clipboard paste end-to-end specs from the native lane to the core lane. Their helper sends Cmd/Ctrl+V with `webContents.sendInputEvent`, which reaches main's `before-input-event`. Playwright's `press` does not reach it, so the old native specs never tested main's path.

## Capabilities

### New Capabilities

- `renderer-ipc`: the renderer and preload make no synchronous IPC calls.
- `clipboard-image-paste`: Cmd/Ctrl+V and Edit > Paste with an image on the clipboard attach it once to the focused composer, and Cmd/Ctrl+V with text pastes the text.

### Modified Capabilities

None.

## Impact

- `apps/desktop/electron/preload.ts`, `apps/desktop/contracts/ipc.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`, `apps/desktop/electron/main.ts`.
- `apps/desktop/src/features/conversation/composer-attachments.ts`, `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`, `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`.
- Tests: new `scripts/renderer-sync-ipc.test.mjs` (in `pnpm test:guards`), new `apps/desktop/tests/core/clipboard-paste.spec.ts`, removed `apps/desktop/tests/native/paste.spec.ts`, changed helper `pasteTinyPngViaClipboard`.
- Scripts and docs: `apps/desktop/package.json` (`test:native:paste` -> `test:core:clipboard-paste`), root `package.json` (`test:guards`), `apps/desktop/README.md`, `apps/desktop/tests/AGENTS.md`.
