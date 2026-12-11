## Context

Cmd/Ctrl+V with an image on the clipboard has two handlers today:

1. Main: `before-input-event` in `apps/desktop/electron/main.ts` (around line 702). It calls `readClipboardImageAttachment()`. If the clipboard holds an image (or an image that breaks a limit), main calls `event.preventDefault()` and sends `desktopIpc.clipboardImagePasted`. `App.tsx` routes that message through `handlePastedClipboardImage` to the focused composer. The attachment is named `pasted-image.png`.
2. Renderer: the composer keydown calls `handleClipboardImageShortcut`, which calls the preload's `readClipboardImage`, which uses `ipcRenderer.sendSync`.

Main's `preventDefault()` cancels the key before the renderer sees it. So for real keyboard input the renderer path never attaches anything. It only costs a blocking round trip when the clipboard has no image.

Separately, the renderer handles the DOM `paste` event (`extractImageFilesFromClipboardData`). That path serves Edit > Paste, the context menu and synthetic paste events. Today it attaches a pasted image twice (spike 5). The user asked to fix that in this change.

## Goals / Non-Goals

**Goals:**

- No `sendSync` in renderer or preload code, enforced by a guard.
- Cmd/Ctrl+V still attaches a clipboard image once in both composers, and still pastes text.
- The end-to-end check exercises main's real shortcut path.
- Edit > Paste (the DOM `paste` path) attaches a clipboard image once in both composers.

**Non-Goals:**

- Other IPC changes, the action helper work of other TASK-204.x subtasks.
- Main's own synchronous `clipboard.readImage()` in `before-input-event`.

## Decisions

### Remove the renderer read; do not make it async

Keydown must call `preventDefault()` synchronously to stop the text paste. An async read would answer too late: the image would attach after the default paste already ran, or attach twice. The renderer read is dead for real input anyway (spike 1). The user chose removal.

### Guard: a `node --test` source scan in `pnpm test:guards`

New file `scripts/renderer-sync-ipc.test.mjs`, one test "renderer and preload make no synchronous IPC calls". It walks `apps/desktop/src` recursively (files ending `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`) and every `apps/desktop/electron/preload*.ts` file. It fails, listing each `file:line`, when a line matches `/\bsendSync\b/`. Add it to the `test:guards` script in the root `package.json`, which `pnpm check` runs.

Why not an ESLint rule: the renderer already has a `no-restricted-syntax` entry, and a second flat-config block for the same files would replace it, not merge with it. A plain scan is simpler, matches the other scripts guards (for example `scripts/ipc-main-frame-boundary.test.mjs`), and also catches `sendSync` reached through destructuring or comments. Before the implementation the test fails on `apps/desktop/electron/preload.ts`, so it is red first.

### End-to-end checks run in the core lane with `webContents.sendInputEvent`

Playwright's `press` does not reach main's `before-input-event` (spike 2). `webContents.sendInputEvent` does, in the background test mode, with no window focus (spike 3). So the checks move to the core lane:

- `pasteTinyPngViaClipboard(harness, window, composerTestId)` in `apps/desktop/tests/helpers/native-input.ts` keeps its name and signature. It still clicks the composer and writes the PNG with `clipboard.writeImage`. It then sends, inside `harness.electronApp.evaluate`, to `BrowserWindow.getAllWindows()[0].webContents`: `sendInputEvent({ type: "keyDown", keyCode: "V", modifiers: [mod] })` and `sendInputEvent({ type: "keyUp", keyCode: "V", modifiers: [mod] })`, where `mod` is `"meta"` on darwin and `"control"` otherwise. It then waits for `View pasted-image.png` to be visible.
- New spec `apps/desktop/tests/core/clipboard-paste.spec.ts` with five tests, named as in the scenarios (three here, two in "DOM paste" below). It imports helpers only from `../helpers/electron-app`. It launches with `testMode: "background"` and does not call `focusWindow`.
  - Image tests: after the helper, assert `.composer-attachment` has count 1, the button `View pasted-image.png` is visible, and the composer value is `""`. The name proves main's path: the DOM `paste` path names the file `image.png`.
  - Text test: write `pasted clipboard text` with `clipboard.writeText`, click the thread composer, `press(desktopShortcut("V"))` (Playwright's paste editing command), then assert the composer value and zero `.composer-attachment`. `sendInputEvent` cannot test text paste: it bypasses the Edit menu accelerator, so no text arrives (spike 3).
- Delete `apps/desktop/tests/native/paste.spec.ts`. Its two cases move into the core spec. After the renderer read is gone, its `press` goes through the DOM `paste` path, so it would not test the shortcut path (spike 2).
- `apps/desktop/package.json`: replace `test:native:paste` with `"test:core:clipboard-paste": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/clipboard-paste.spec.ts"`. Update `apps/desktop/README.md` (line 222 command, line 260 helper text) and `apps/desktop/tests/AGENTS.md` (line 20) to say the helper sends the shortcut through main and belongs in core.

### DOM paste: take image files from one source only

Cause (spike 5): for one native paste, `clipboardData.items` and `clipboardData.files` each return a `File` for the same image. Chromium creates each `File` separately, so their `lastModified` differ by 1 ms. `dedupeFiles` keys on `path:name:type:size:lastModified`, so it keeps both, and both are attached in one batch.

Fix in `extractImageFilesFromClipboardData` (`apps/desktop/src/features/conversation/composer-attachments.ts`):

```ts
const clipboardFiles = Array.from(clipboardData.files ?? []).filter(isImageFile);
if (clipboardFiles.length > 0) {
  return clipboardFiles;
}
return Array.from(clipboardData.items ?? [])
  .filter((item) => item.kind === "file")
  .map((item) => item.getAsFile())
  .filter((file): file is File => Boolean(file))
  .filter(isImageFile);
```

It no longer calls `dedupeFiles`. Keep `dedupeFiles`: `extractFilesFromDataTransfer` (drag and drop) still uses it. Drag and drop is not changed.

Test: a new helper `pasteTinyPngViaEditPaste(harness, window, composerTestId = "composer")` in `apps/desktop/tests/helpers/native-input.ts` (exported through `electron-app.ts` by its existing `export *`). It clicks the composer, expects it focused, writes the PNG with `clipboard.writeImage`, and calls `BrowserWindow.getAllWindows()[0].webContents.paste()` inside `harness.electronApp.evaluate`. The two tests in `clipboard-paste.spec.ts`:

1. Call the helper.
2. `await expect(window.locator(".composer-attachment").first()).toBeVisible()`.
3. Then, without retry: `expect(await window.locator(".composer-attachment").count()).toBe(1)`. Then `await expect(window.getByRole("button", { name: "View image.png" })).toBeVisible()` and `await expect(composer).toHaveValue("")`.

Why this cannot pass early: one paste event adds all its files in one batch, so the chip count goes straight from 0 to its final value (spike 5: 0 -> 2 before the fix, 0 -> 1 after, never an intermediate 1). Step 3 reads the count once after the batch rendered, so it does not retry until it happens to see 1. The old native spec used a retrying `toHaveCount(1)` across two different paste paths, which is how it passed early. Before the fix step 3 reads 2 and fails.

The two scenario commands pass `--repeat-each=5`. The bug depends on timing: `dedupeFiles` does match the two copies when Chromium creates them in the same millisecond. On macOS they were 1 ms apart in every run (spike 5). On Linux they were 1 ms apart in 6 of 10 runs (spike 9). So one run on Linux catches the bug only about 60% of the time. Five runs catch it about 99% of the time (1 - 0.4^5). With the fix, the result does not depend on timing, so the repeats cannot fail on correct code.

`attach-image.spec.ts` and `new-thread-composer.spec.ts` keep covering the synthetic `pasteTinyPng` paste; they pass with the fix (spike 6).

## Spikes

Spikes 1 to 6 ran on macOS. Spikes 1 to 4 ran in a throwaway worktree `/tmp/spike-204-1` at `044a94b0`. The renderer read was disabled there: `handleClipboardImageShortcut` got `undefined` instead of calling the reader, and the preload's `readClipboardImage` threw.

1. Native lane, renderer read removed: `pnpm --dir apps/desktop run test:native:paste`. Both tests passed (thread composer and new-thread composer).
2. Which path attaches, with Playwright `press(Meta+V)`: main's `before-input-event` was instrumented to append to a log file at its first line. In both background and foreground mode the log stayed empty: Playwright key presses never reach `before-input-event`. The attachment came from the DOM `paste` event (chip `image.png`). The thread composer got one chip; the new-thread composer got two. Spike 1 still passed only because `toHaveCount(1)` matched before the second chip arrived. Text paste via `press` worked in both modes.
3. `webContents.sendInputEvent` Cmd+V, background mode: the log showed `before-input-event` keyDown with `meta=true` and `readClipboardImageAttachment` `ok=true`. Each composer showed exactly one chip, `pasted-image.png`, and empty text. Repeated 3 times per composer: 6 of 6 passed. With text on the clipboard, `sendInputEvent` Cmd+V inserted nothing (the Edit menu accelerator is not triggered by synthetic input).
4. `webContents.paste()` (the Edit > Paste route), background mode: two `image.png` chips in both composers. This is the DOM `paste` path and does not depend on this change.

Conclusion: no case relied on the renderer read. For real input, main handles the shortcut; in tests, `sendInputEvent` reproduces that path.

Spikes 5 and 6 ran in a second throwaway worktree `/tmp/spike-204-1b` at `044a94b0`, background mode.

5. DOM paste cause: `extractImageFilesFromClipboardData` logged the signature of each `File`. One `webContents.paste()` fired one paste event. `items` gave `:image.png:image/png:163:1796998121676` and `files` gave `:image.png:image/png:163:1796998121675`: the same image, `lastModified` 1 ms apart. `dedupeFiles` kept 2. Polling the chip count every 25 ms showed only 0 then 2, in both composers, 4 of 4 runs. With the fix above: one file from `files`, counts only 0 then 1, 6 of 6 runs over both composers.
6. With the fix, every core spec that uses `pasteTinyPng` or `pasteTinyPngFromClipboardFiles` ran (9 files, including `new-thread-composer.spec.ts`, `composer-attachments-while-running.spec.ts`, `slash-command-attachments.spec.ts`): 77 passed, 1 failed. The failure, `runtime-process.spec.ts` "...crash and are not sent", also failed 2 of 2 without the fix, so it is not caused by this change.

Spikes 7 to 9 ran on Linux. They used a third throwaway tree `/tmp/spike-204-1c`: `044a94b0` with the renderer read disabled, the DOM paste fix, and a spike spec with the five planned tests and the assertions in this design. The tree ran in Docker (`node:22-bookworm`, linux/arm64). The container installed `xvfb openbox libnotify4` plus Electron's GTK and NSS libraries. It ran `pnpm install --frozen-lockfile` and `pnpm --dir apps/desktop run build`. The tests ran as CI does: `xvfb-run --auto-servernum --server-args="-screen 0 1920x1080x24" sh -c 'openbox >/dev/null 2>&1 & exec "$@"' sh` with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background`. Nothing was pushed.

7. With the fix, `PI_APP_TEST_WORKERS=1 --repeat-each=3`: 15 of 15 passed. That covers Ctrl+V via `sendInputEvent` (one `pasted-image.png` chip in both composers), `webContents.paste()` (one `image.png` chip in both composers) and the text test.
8. With the fix, shared clipboard: `PI_APP_TEST_WORKERS=3 --repeat-each=3` passed 15 of 15. `PI_APP_TEST_WORKERS=4 --repeat-each=6 --fully-parallel` passed 30 of 30.
9. Without the DOM paste fix, the two Edit > Paste tests with `--repeat-each=5` and a log of each File's `lastModified` failed 6 of 10 runs with "Expected: 1, Received: 2". Each failure had `items` and `files` 1 ms apart. Each pass had equal timestamps, so `dedupeFiles` matched them. Both composers failed at least twice.

## Risks / Trade-offs

- [The core lane also runs on Linux (Xvfb), where workers on one display share a clipboard] -> Checked in spikes 7 and 8: 15 of 15 runs passed with 1 worker, 15 of 15 with 3 workers, and 30 of 30 with 4 workers and `--fully-parallel`. In the last run, image and text tests ran at the same time on one display. On Linux the helper sends `control`, which `platformShortcutModifier` maps to the shortcut modifier, and main attached `pasted-image.png` as on macOS. The images are the same in every test and are written right before the key or `paste()`, so a test that reads another worker's image still sees the same image. A worker that wrote text at the same moment could still race in theory. It did not happen in 60 parallel runs.
- [The macOS-only foreground proof of a real OS key press is gone] -> `sendInputEvent` goes through the same `before-input-event` as an OS key press, which is the only part this change affects.

## Open Questions

None.
