## 1. Guard against sendSync in renderer and preload

- [ ] 1.1 Write `scripts/renderer-sync-ipc.test.mjs` with the test "renderer and preload make no synchronous IPC calls", as described in design.md ("Guard"). Run `node --test scripts/renderer-sync-ipc.test.mjs` and see it fail on `apps/desktop/electron/preload.ts`.
- [ ] 1.2 Add `scripts/renderer-sync-ipc.test.mjs` to the `test:guards` script in the root `package.json`.

## 2. Remove the renderer clipboard image read

- [ ] 2.1 In `apps/desktop/electron/preload.ts`, delete `readClipboardImage` (around line 677) and any import that becomes unused.
- [ ] 2.2 In `apps/desktop/contracts/ipc.ts`, delete the channel `readClipboardImage` (around line 347) and the API method `readClipboardImage()` (around line 1073). Keep `clipboardImagePasted`.
- [ ] 2.3 In `apps/desktop/electron/ipc/register-desktop-ipc.ts`, delete the capability field `readClipboardImage` (around line 247) and the `ipcMain.on(desktopIpc.readClipboardImage, ...)` handler (around line 984). In `apps/desktop/electron/main.ts`, delete `readClipboardImage: readClipboardImageAttachment` (around line 1523). Keep `readClipboardImageAttachment` and its use in `before-input-event`.
- [ ] 2.4 In `apps/desktop/src/features/conversation/composer-attachments.ts`, delete `handleClipboardImageShortcut` and imports that become unused. In `use-session-composer.tsx` and `use-new-thread-controller.tsx`, delete its call in `handleComposerKeyDown` and clean up unused imports and hook dependencies. Keep `handleComposerPaste` and `handleComposerDrop` unchanged.
- [ ] 2.5 Run `node --test --test-name-pattern="renderer and preload make no synchronous IPC calls" scripts/renderer-sync-ipc.test.mjs` and `pnpm --filter @pi-gui/desktop run typecheck`; both pass.

## 3. Move the paste shortcut checks to the core lane

- [ ] 3.1 Change `pasteTinyPngViaClipboard` in `apps/desktop/tests/helpers/native-input.ts` to send Cmd/Ctrl+V with `webContents.sendInputEvent`, as described in design.md ("End-to-end checks").
- [ ] 3.2 Write `apps/desktop/tests/core/clipboard-paste.spec.ts` with the three paste-shortcut and text tests named in the scenarios. Delete `apps/desktop/tests/native/paste.spec.ts`.
- [ ] 3.3 In `apps/desktop/package.json`, replace `test:native:paste` with `test:core:clipboard-paste`. Update `apps/desktop/README.md` and `apps/desktop/tests/AGENTS.md` as in design.md.
- [ ] 3.4 Run each scenario's `Verified by` command for the `clipboard-image-paste` spec; all pass.

## 4. Edit > Paste attaches a clipboard image once

- [ ] 4.1 Add `pasteTinyPngViaEditPaste` to `apps/desktop/tests/helpers/native-input.ts`, as described in design.md ("DOM paste").
- [ ] 4.2 Add the two tests "edit paste attaches a clipboard image once in the thread composer" and "edit paste attaches a clipboard image once in the new-thread composer" to `apps/desktop/tests/core/clipboard-paste.spec.ts`, with the assertions in design.md. Run both `Verified by` commands and see them fail with a count of 2. Keep `--repeat-each=5` in the commands; design.md ("DOM paste") says why.
- [ ] 4.3 Change `extractImageFilesFromClipboardData` in `apps/desktop/src/features/conversation/composer-attachments.ts` to the code in design.md ("DOM paste"). Keep `dedupeFiles` for `extractFilesFromDataTransfer`.
- [ ] 4.4 Run both `Verified by` commands again; both pass. Run `pnpm --filter @pi-gui/desktop run test:core:attach-image` and the `new-thread-composer.spec.ts` core spec; both pass.

## 5. Repository checks

- [ ] 5.1 Run `pnpm check`; it passes.
