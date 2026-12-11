## 1. Guard against sendSync in renderer and preload

- [x] 1.1 Write `scripts/renderer-sync-ipc.test.mjs` with the test "renderer and preload make no synchronous IPC calls", as described in design.md ("Guard"). Run `node --test scripts/renderer-sync-ipc.test.mjs` and see it fail on `apps/desktop/electron/preload.ts`.
- [x] 1.2 Add `scripts/renderer-sync-ipc.test.mjs` to the `test:guards` script in the root `package.json`.

## 2. Remove the renderer clipboard image read

- [x] 2.1 In `apps/desktop/electron/preload.ts`, delete `readClipboardImage` (around line 677) and any import that becomes unused.
- [x] 2.2 In `apps/desktop/contracts/ipc.ts`, delete the channel `readClipboardImage` (around line 347) and the API method `readClipboardImage()` (around line 1073). Keep `clipboardImagePasted`.
- [x] 2.3 In `apps/desktop/electron/ipc/register-desktop-ipc.ts`, delete the capability field `readClipboardImage` (around line 247) and the `ipcMain.on(desktopIpc.readClipboardImage, ...)` handler (around line 984). In `apps/desktop/electron/main.ts`, delete `readClipboardImage: readClipboardImageAttachment` (around line 1523). Keep `readClipboardImageAttachment` and its use in `before-input-event`.
- [x] 2.4 In `apps/desktop/src/features/conversation/composer-attachments.ts`, delete `handleClipboardImageShortcut` and imports that become unused. In `use-session-composer.tsx` and `use-new-thread-controller.tsx`, delete its call in `handleComposerKeyDown` and clean up unused imports and hook dependencies. Keep `handleComposerPaste` and `handleComposerDrop` unchanged.
- [x] 2.5 Run `node --test --test-name-pattern="renderer and preload make no synchronous IPC calls" scripts/renderer-sync-ipc.test.mjs` and `pnpm --filter @pi-gui/desktop run typecheck`; both pass.

## 3. Move the paste shortcut checks to the core lane

- [x] 3.1 Change `pasteTinyPngViaClipboard` in `apps/desktop/tests/helpers/native-input.ts` to send Cmd/Ctrl+V with `webContents.sendInputEvent`, as described in design.md ("End-to-end checks").
- [x] 3.2 Write `apps/desktop/tests/core/clipboard-paste.spec.ts` with the three paste-shortcut and text tests named in the scenarios. Delete `apps/desktop/tests/native/paste.spec.ts`.
- [x] 3.3 In `apps/desktop/package.json`, replace `test:native:paste` with `test:core:clipboard-paste`. Update `apps/desktop/README.md` and `apps/desktop/tests/AGENTS.md` as in design.md.
- [x] 3.4 Run each scenario's `Verified by` command for the `clipboard-image-paste` spec; all pass.

## 4. Edit > Paste attaches a clipboard image once

- [x] 4.1 Add `pasteTinyPngViaEditPaste` to `apps/desktop/tests/helpers/native-input.ts`, as described in design.md ("DOM paste").
- [x] 4.2 Add the two tests "edit paste attaches a clipboard image once in the thread composer" and "edit paste attaches a clipboard image once in the new-thread composer" to `apps/desktop/tests/core/clipboard-paste.spec.ts`, with the assertions in design.md. Run both `Verified by` commands and see them fail with a count of 2. Keep `--repeat-each=5` in the commands; design.md ("DOM paste") says why.
- [x] 4.3 Change `extractImageFilesFromClipboardData` in `apps/desktop/src/features/conversation/composer-attachments.ts` to the code in design.md ("DOM paste"). Keep `dedupeFiles` for `extractFilesFromDataTransfer`.
- [x] 4.4 Run both `Verified by` commands again; both pass. Run `pnpm --filter @pi-gui/desktop run test:core:attach-image` and the `new-thread-composer.spec.ts` core spec; both pass.

## 5. Repository checks

- [x] 5.1 Run `pnpm check`; it passes.

## Review fix round 1

Source: the reviewer's 3 BLOCKING findings on PR #90 at `183f972f`. All 3 are accepted. No scenario's WHEN or THEN text changes, and no `Verified by` command changes. Only the tests and helpers that prove the scenarios change.

Spike record. The spike ran in a throwaway worktree `/tmp/spike-204-1r` at `183f972f` with the helpers below. It ran on macOS and on Linux (Docker `node:22-bookworm`, Xvfb and openbox, as CI runs). Temporary mutants in main were turned on by environment variables. Results were the same on both systems:

- Correct code: the new image tests saw 1 send from main, 0 key presses reaching the page, 0 DOM paste events and 1 chip. The new text test saw 0 image sends and 1 key press reaching the page. The tests passed 6 of 6 on macOS and 9 of 9 on Linux.
- Mutant "dup-late" (main sends a second attachment 1.2 s after the key): both image tests failed with 2 sends and 2 chips. Today's tests pass this mutant.
- Mutant "text-cancel" (main cancels Cmd/Ctrl+V when the clipboard has no image): the text test failed with "Expected: 1, Received: 0" key presses reaching the page. Today's test passes this mutant.
- Clipboard contention: a second test wrote `PI_TERMINAL_PASTE_ONCE` to the clipboard every 20 ms, with 2 workers and each test run twice. Without the lock, the text test failed 2 of 2 on each system with `Received: "PI_TERMINAL_PASTE_ONCE"`. With the lock, all 8 tests passed on each system.
- On Linux, the native Ctrl+V from `sendInputEvent` also pastes text into the page. On macOS it does not, because there the Edit menu handles Cmd+V. The text helper clears the composer before its Playwright paste, so it works on both systems.

### Finding 1 (accepted): the text test does not go through main's key handler

The test pastes with Playwright `press`, which never reaches main's `before-input-event` (design.md spike 2). So the test passes even when main cancels every text paste shortcut. Fix: the test also sends the shortcut as native input through main, and checks that the page receives the key.

### Finding 2 (accepted): the image shortcut tests stop at the first chip

`toHaveCount(1)` passes as soon as the first chip shows. A second attachment that arrives later is never seen. Fix: count main's sends for the key, check that the key never reaches the page and no DOM paste fires, then wait a fixed 2 s and count the chips again. The wait can only make a broken build pass; it cannot make a correct build fail. This follows the rule in `apps/desktop/tests/AGENTS.md`.

### Finding 3 (accepted): another test can overwrite the clipboard between the write and the paste

Electron test apps on one machine (macOS) or one display (Linux Xvfb) share one clipboard. The writers in core are `clipboard-paste.spec.ts`, `integrated-terminal.spec.ts`, `transcript-annotations.spec.ts` and `thread-menu.spec.ts`. Fix: a lock across worker processes, held by every test section that writes the clipboard and then uses its content. Merging the write and the key into one main call alone is not enough: main reads the clipboard later, in `before-input-event`.

### Tasks

- [x] R1.1 In `apps/desktop/tests/helpers/native-input.ts`, change the first import to `import { mkdir, readFile, rm, writeFile } from "node:fs/promises";`. Add `import { tmpdir } from "node:os";` and add `join` to the `node:path` import. Then add this lock and export it (`electron-app.ts` already re-exports the file with `export *`):

  ```ts
  const CLIPBOARD_LOCK = join(tmpdir(), "pi-gui-test-clipboard.lock");

  function processIsAlive(pid: number): boolean {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "EPERM";
    }
  }

  // Test apps on one machine or display share one clipboard, so every write-then-use
  // section takes this lock across Playwright workers.
  export async function withDesktopClipboard<T>(run: () => Promise<T>): Promise<T> {
    const deadline = Date.now() + 60_000;
    for (;;) {
      try {
        await mkdir(CLIPBOARD_LOCK);
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        const owner = Number(await readFile(join(CLIPBOARD_LOCK, "pid"), "utf8").catch(() => ""));
        if (owner > 0 && !processIsAlive(owner)) {
          await rm(CLIPBOARD_LOCK, { recursive: true, force: true });
          continue;
        }
        if (Date.now() > deadline) {
          throw new Error(`Clipboard lock ${CLIPBOARD_LOCK} was held for 60 s`);
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    await writeFile(join(CLIPBOARD_LOCK, "pid"), String(process.pid));
    try {
      return await run();
    } finally {
      await rm(CLIPBOARD_LOCK, { recursive: true, force: true });
    }
  }
  ```

- [x] R1.2 In the same file, add the probes and one main call that writes the clipboard and sends the key:

  ```ts
  export interface PasteShortcutObservation {
    readonly mainImageSends: number;
    readonly rendererKeyDowns: number;
    readonly rendererPastes: number;
  }

  // A late second attachment shows up within this window; a correct build never fails it.
  const PASTE_SETTLE_MS = 2_000;

  async function installRendererPasteProbe(page: Page): Promise<void> {
    await page.evaluate(() => {
      const probe = { keyDowns: 0, pastes: 0 };
      (globalThis as { __piPasteProbe?: typeof probe }).__piPasteProbe = probe;
      globalThis.addEventListener(
        "keydown",
        (event) => {
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "v")
            probe.keyDowns += 1;
        },
        true,
      );
      globalThis.addEventListener(
        "paste",
        () => {
          probe.pastes += 1;
        },
        true,
      );
    });
  }

  async function readRendererPasteProbe(page: Page): Promise<{ keyDowns: number; pastes: number }> {
    return page.evaluate(
      () =>
        (globalThis as unknown as { __piPasteProbe: { keyDowns: number; pastes: number } })
          .__piPasteProbe,
    );
  }

  async function writeClipboardAndSendPasteShortcut(
    harness: DesktopHarness,
    content: { readonly image: string } | { readonly text: string },
  ): Promise<void> {
    await harness.electronApp.evaluate(
      ({ BrowserWindow, clipboard, nativeImage }, { platform, content }) => {
        const webContents = BrowserWindow.getAllWindows()[0].webContents;
        const counter = globalThis as { __piClipboardImageSends?: number };
        counter.__piClipboardImageSends = 0;
        const send = webContents.send.bind(webContents);
        webContents.send = (channel: string, ...args: unknown[]) => {
          if (channel === "pi-gui:clipboard-image-pasted") {
            counter.__piClipboardImageSends = (counter.__piClipboardImageSends ?? 0) + 1;
          }
          send(channel, ...args);
        };
        if ("image" in content) {
          const image = nativeImage.createFromDataURL(`data:image/png;base64,${content.image}`);
          if (image.isEmpty())
            throw new Error("The desktop-owned clipboard PNG fixture could not be decoded");
          clipboard.writeImage(image);
        } else {
          clipboard.writeText(content.text);
        }
        const modifier = platform === "darwin" ? "meta" : "control";
        webContents.sendInputEvent({ type: "keyDown", keyCode: "V", modifiers: [modifier] });
        webContents.sendInputEvent({ type: "keyUp", keyCode: "V", modifiers: [modifier] });
      },
      { platform: process.platform, content },
    );
  }

  async function takeMainImageSends(harness: DesktopHarness): Promise<number> {
    return harness.electronApp.evaluate(({ BrowserWindow }) => {
      Reflect.deleteProperty(BrowserWindow.getAllWindows()[0].webContents, "send");
      return (globalThis as { __piClipboardImageSends?: number }).__piClipboardImageSends ?? 0;
    });
  }
  ```

  Use the literal channel string `"pi-gui:clipboard-image-pasted"`: the callback runs in main and cannot use test imports. Fix any non-null type errors with a local `const`, not with `!`. `Reflect.deleteProperty` removes the instance wrapper, so the prototype `send` is used again.

- [x] R1.3 Replace `pasteTinyPngViaClipboard`. Keep its parameters, but make it return `Promise<PasteShortcutObservation>`:

  ```ts
  const composer = window.getByTestId(composerTestId);
  await composer.click();
  await expect(composer).toBeFocused();
  await installRendererPasteProbe(window);
  return withDesktopClipboard(async () => {
    await writeClipboardAndSendPasteShortcut(harness, { image: TINY_PNG_BASE64 });
    await expect(
      window.getByRole("button", { name: "View pasted-image.png" }).first(),
    ).toBeVisible();
    await window.waitForTimeout(PASTE_SETTLE_MS);
    const renderer = await readRendererPasteProbe(window);
    return {
      mainImageSends: await takeMainImageSends(harness),
      rendererKeyDowns: renderer.keyDowns,
      rendererPastes: renderer.pastes,
    };
  });
  ```

- [x] R1.4 Add `export async function sendTextPasteShortcut(harness: DesktopHarness, window: Page, text: string, composerTestId = "composer"): Promise<PasteShortcutObservation>`:

  ```ts
  const composer = window.getByTestId(composerTestId);
  await composer.click();
  await expect(composer).toBeFocused();
  await installRendererPasteProbe(window);
  return withDesktopClipboard(async () => {
    await writeClipboardAndSendPasteShortcut(harness, { text });
    await expect.poll(async () => (await readRendererPasteProbe(window)).keyDowns).toBe(1);
    const renderer = await readRendererPasteProbe(window);
    const mainImageSends = await takeMainImageSends(harness);
    // On Linux the native Ctrl+V also pastes; on macOS the Edit menu owns Cmd+V.
    await composer.fill("");
    await composer.press(desktopShortcut("V"));
    await expect(composer).toHaveValue(text);
    return { mainImageSends, rendererKeyDowns: renderer.keyDowns, rendererPastes: renderer.pastes };
  });
  ```

- [x] R1.5 In `pasteTinyPngViaEditPaste`, wrap the existing `harness.electronApp.evaluate(...)` (write and `paste()`) together with a new `await expect(window.locator(".composer-attachment").first()).toBeVisible();` in `withDesktopClipboard`. Keep the click and focus check before the lock. Do not change the edit paste tests.

- [x] R1.6 In `apps/desktop/tests/core/clipboard-paste.spec.ts`:
  - In both "paste shortcut attaches a clipboard image once in the ..." tests, replace the helper call and the `toHaveCount(1)` line with:
    ```ts
    const observed = await pasteTinyPngViaClipboard(harness, window /* , "new-thread-composer" */);
    expect(observed).toEqual({ mainImageSends: 1, rendererKeyDowns: 0, rendererPastes: 0 });
    expect(await window.locator(".composer-attachment").count()).toBe(1);
    ```
    Keep the `View pasted-image.png` and empty value checks. Raise `test.setTimeout` to `60_000` in these two tests, because the lock wait plus the 2 s settle can exceed 30 s on a busy machine.
  - In "paste shortcut pastes clipboard text in the thread composer", replace the body after `createNamedThread` with:
    ```ts
    const observed = await sendTextPasteShortcut(harness, window, "pasted clipboard text");
    expect(observed.mainImageSends).toBe(0);
    expect(observed.rendererKeyDowns).toBe(1);
    await expect(window.locator(".composer-attachment")).toHaveCount(0);
    ```
    Import `sendTextPasteShortcut` from `../helpers/electron-app`. Remove `desktopShortcut` from the imports if it is no longer used.

- [x] R1.7 Wrap the other clipboard sections in core in `withDesktopClipboard` (import it from `../helpers/electron-app`). Each wrapped section starts at the clipboard write and ends at the first check that the content was used:
  - `integrated-terminal.spec.ts` "opens task terminals ...": from `clipboard.writeImage` through the `composerAttachments.length` poll `toBe(0)`.
  - `integrated-terminal.spec.ts` "pastes clipboard text into the integrated terminal once": from `clipboard.writeText("PI_TERMINAL_PASTE_ONCE")` through the `countOccurrences ... toBe(1)` poll.
  - `integrated-terminal.spec.ts` "writes an oversized terminal paste in chunks ...": from `clipboard.writeText(text)` through a new poll `await expect.poll(() => readFile(payloadPath, "utf8").catch(() => "")).not.toBe("")`. Once the receiver has data, xterm has already read the clipboard. Move the `payloadPath` const above the lock. Keep the existing `ENDMARKER` poll after the lock.
  - `transcript-annotations.spec.ts`: from `clipboard.writeText("")` (line 330) through the `clipboard.readText()` poll `toBe("official admission record")`, and from `clipboard.writeText("")` (line 510) through `const copied = ... readText()`. Declare `copied` outside the lock (`let copied = ""`).
  - `thread-menu.spec.ts`: from the "Copy session ID" click through the `navigator.clipboard.readText()` poll.

- [x] R1.8 Prove that each new check fails on a broken build, then revert each mutant. Commit no mutant.
  - In `before-input-event` (`apps/desktop/electron/main.ts`), after `window.webContents.send(desktopIpc.clipboardImagePasted, clipboardImage);`, temporarily add `if (clipboardImage.ok) setTimeout(() => window.webContents.send(desktopIpc.clipboardImagePasted, { ...clipboardImage, attachment: { ...clipboardImage.attachment, id: randomUUID() } }), 1200);`. Both "paste shortcut attaches ..." `Verified by` commands must fail with `mainImageSends: 2`.
  - Temporarily add, just before the existing `if (platformModifier && !input.shift && lowerKey === "v")` block, `if (platformModifier && !input.shift && lowerKey === "v" && !readClipboardImageAttachment().ok) { event.preventDefault(); return; }`. The text scenario's `Verified by` command must fail at the `keyDowns` poll.
  - Revert both mutants and rerun all 6 `clipboard-image-paste` `Verified by` commands. All pass.

- [x] R1.9 Run `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/clipboard-paste.spec.ts apps/desktop/tests/core/integrated-terminal.spec.ts apps/desktop/tests/core/transcript-annotations.spec.ts apps/desktop/tests/core/thread-menu.spec.ts --workers=3` with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background`. All pass. Then run `pnpm check`; it passes. Report both results, then commit and push.

## Review fix round 2

Source: the reviewer's 2 remaining BLOCKING findings on PR #90 at `bf0a72ad`. Finding A is accepted in part. Finding B is accepted. No scenario's WHEN or THEN text changes, and no `Verified by` command changes.

Spike record. The spike ran in a throwaway worktree `/tmp/spike-204-1s` at `bf0a72ad` with the changes below. Temporary mutants were turned on by environment variables. The spike ran on macOS and on Linux (Docker `node:22-bookworm`, Xvfb and openbox, as CI runs), with the same results:

- Correct code: `clipboard-paste.spec.ts` with 3 workers, each test run 3 times, passed 15 of 15 on each system.
- Mutant "dup-sync" (main sends a second attachment inside the same key handler): both image shortcut tests fail (`keyHandled.sends: 2`, 2 chips).
- Mutant "dup-immediate" (main sends the second attachment in `setImmediate`): both fail (`mainImageSends: 2`, 2 chips; thread state has 2 attachments).
- Mutant "renderer dup" (the renderer handles one message from main as two attachments): both fail (2 chips; thread state has 2 attachments).
- The reviewer's mutant "dup-4200" (second send from a 4.2 s timer): both tests pass. This is expected; see finding A.
- Lock: worker processes on a fixed localhost port. On macOS (Node 26) and Linux (Node 22), a waiter stayed blocked while the holder was alive. It entered about 1 s after the holder was killed with SIGKILL. 6 processes x 25 entries never overlapped. A control run with no lock did overlap. A second listener on the port got `EADDRINUSE`.

### Finding A (accepted in part): the fixed 2 s wait is not a completion signal

Accepted: a sleep is not the app's real state, against `apps/desktop/tests/AGENTS.md`. The wait is removed and replaced with real completion barriers.

Refuted: that the test must catch a second send from an arbitrary later timer. No finite observation can rule that out. Any wait only moves the limit (1.2 s, then 2 s, then 4.2 s), and the repository rules forbid long waits. The test instead proves every duplicate path that real code has for one key:

1. Main's handling of the key. A `before-input-event` listener that the test adds after main's own listener runs when main's handler has returned. It records the sends so far and `event.defaultPrevented`. The expected result is exactly 1 send, and the key is canceled.
2. Work that main queues right after the key, such as a microtask or `setImmediate`, and everything the renderer does with the message. One renderer -> main -> renderer round trip (`piApp.getState()`) is the barrier. Main answers it only after the IPC the renderer sent earlier. The answer reaches the renderer after every message main sent earlier, because both travel in order on one channel. After it: main's total sends must be 1. The thread composer's attachments in main's state must be 1. The chip count must be 1.
3. The page never receiving the key or a DOM paste: the round 1 probes stay.

The 1.2 s and 4.2 s timer mutants pass this test. The spike shows that the test catches a second send in the handler, a second send queued right after it, and a renderer that attaches twice.

### Finding B (accepted): the stale-lock takeover can let two workers in

Two contenders can both read the same dead pid, and the slower one then removes the faster one's live lock. Fix: replace the `mkdir` lock with a TCP listener on `127.0.0.1` at a fixed port. Only one process can listen at a time. The OS closes the socket when its process dies, even after SIGKILL. So there is no stale state, no pid file and no takeover code. If an unrelated program holds the port, the lock fails closed: it throws after 60 s and names the port.

### Tasks

- [x] R2.1 In `apps/desktop/tests/helpers/native-input.ts`, replace the lock. Delete `CLIPBOARD_LOCK`, `processIsAlive` and the body of `withDesktopClipboard`. Change the imports to `import { readFile } from "node:fs/promises";`, `import { createServer, type Server } from "node:net";` and `import { basename, extname } from "node:path";`, and drop `tmpdir`, `join`, `mkdir`, `rm` and `writeFile` if nothing else uses them. Then add:

  ```ts
  // Test apps on one machine or display share one clipboard. Only one process can listen on
  // this port, and the OS frees it when the process dies, so a crashed worker leaves no lock.
  const CLIPBOARD_LOCK_PORT = 47_823;

  function tryListenOnLockPort(): Promise<Server | undefined> {
    return new Promise((resolve, reject) => {
      const server = createServer();
      server.once("error", (error: NodeJS.ErrnoException) => {
        if (error.code === "EADDRINUSE") resolve(undefined);
        else reject(error);
      });
      server.listen({ host: "127.0.0.1", port: CLIPBOARD_LOCK_PORT, exclusive: true }, () =>
        resolve(server),
      );
    });
  }

  export async function withDesktopClipboard<T>(run: () => Promise<T>): Promise<T> {
    const deadline = Date.now() + 60_000;
    let server = await tryListenOnLockPort();
    while (!server) {
      if (Date.now() > deadline) {
        throw new Error(`Clipboard lock port ${CLIPBOARD_LOCK_PORT} was held for 60 s`);
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
      server = await tryListenOnLockPort();
    }
    const held = server;
    try {
      return await run();
    } finally {
      await new Promise<void>((resolve) => held.close(() => resolve()));
    }
  }
  ```

  Keep every `withDesktopClipboard` call site from round 1 unchanged.

- [x] R2.2 In the same file, add the key handler probe to `writeClipboardAndSendPasteShortcut`. Right after `const send = webContents.send.bind(webContents);`, add:

  ```ts
  const keyProbe = globalThis as { __piPasteKeyHandled?: { sends: number; canceled: boolean } };
  keyProbe.__piPasteKeyHandled = undefined;
  // Added after main's own listener, so it runs once main's handler for this key has returned.
  webContents.once("before-input-event", (event) => {
    keyProbe.__piPasteKeyHandled = {
      sends: counter.__piClipboardImageSends ?? 0,
      canceled: event.defaultPrevented,
    };
  });
  ```

  Register it before the `sendInputEvent` calls. `once` keeps it to the keyDown event, which comes first.

- [x] R2.3 Change `PasteShortcutObservation` to:

  ```ts
  export interface PasteShortcutObservation {
    readonly keyHandled: { readonly sends: number; readonly canceled: boolean } | undefined;
    readonly mainImageSends: number;
    readonly composerAttachmentsInMain: number;
    readonly chips: number;
    readonly rendererKeyDowns: number;
    readonly rendererPastes: number;
  }
  ```

  Delete `PASTE_SETTLE_MS` and its comment. In `pasteTinyPngViaClipboard`, replace `await window.waitForTimeout(PASTE_SETTLE_MS);` and the return statement with:

  ```ts
  // Round trip renderer -> main -> renderer: main answers after the IPC this renderer sent
  // earlier, and the answer arrives after every message main sent earlier.
  const state = await getDesktopState(window);
  const keyHandled = await harness.electronApp.evaluate(
    () =>
      (globalThis as { __piPasteKeyHandled?: { sends: number; canceled: boolean } })
        .__piPasteKeyHandled,
  );
  const renderer = await readRendererPasteProbe(window);
  return {
    keyHandled,
    mainImageSends: await takeMainImageSends(harness),
    composerAttachmentsInMain: state.composerAttachments.length,
    chips: await window.locator(".composer-attachment").count(),
    rendererKeyDowns: renderer.keyDowns,
    rendererPastes: renderer.pastes,
  };
  ```

  `getDesktopState` lives in `electron-app.ts`, and `native-input.ts` must not import from it at runtime, because `electron-app.ts` imports `native-input.ts`. So write the call inline: `const state = await window.evaluate(() => { const app = globalThis.window.piApp; if (!app) throw new Error("piApp IPC bridge is unavailable"); return app.getState(); });`. In `sendTextPasteShortcut`, return the same shape: `keyHandled` from the same main read, `composerAttachmentsInMain: 0` and `chips: 0`, read the same way after its existing checks.

- [x] R2.4 In `apps/desktop/tests/core/clipboard-paste.spec.ts`:
  - Thread composer image test: replace the `toEqual` line and the separate `count()` line with:
    ```ts
    expect(observed).toEqual({
      keyHandled: { sends: 1, canceled: true },
      mainImageSends: 1,
      composerAttachmentsInMain: 1,
      chips: 1,
      rendererKeyDowns: 0,
      rendererPastes: 0,
    });
    ```
  - New-thread composer image test: the same, with `composerAttachmentsInMain: 0`. The new-thread composer keeps its attachments in the renderer, and the spike saw 0 in main.
  - Text test: unchanged assertions (`mainImageSends` 0, `rendererKeyDowns` 1, no chips).
  - Delete every `test.setTimeout(...)` call in this spec (all 5 tests), so each test uses the default `timeout: 60_000` in `apps/desktop/playwright.config.ts`. Reason: `harness.close()` may itself wait up to `APP_EXIT_TIMEOUT_MS` (30 s, `apps/desktop/tests/helpers/electron-app.ts`) for the app to quit. So a 30 s test timeout cannot hold launch, checks and quit under load. In the implementer's repro (`/tmp/repro204`), every failure was "Test timeout of 30000ms exceeded" inside `harness.close()`, with the checks already done 2 to 3 s into the test. `attach-image.spec.ts` under the same load took 16 to 54 s per test and passed only because its limit is 60 s.

- [x] R2.5 Prove each check red, then revert. Commit no mutant. In `before-input-event` (`apps/desktop/electron/main.ts`), after `window.webContents.send(desktopIpc.clipboardImagePasted, clipboardImage);`, add each line below in turn. Run both "paste shortcut attaches ..." `Verified by` commands each time; both must fail.
  - `if (clipboardImage.ok) window.webContents.send(desktopIpc.clipboardImagePasted, { ...clipboardImage, attachment: { ...clipboardImage.attachment, id: randomUUID() } });`
  - The same send wrapped in `setImmediate(() => ...)`.
  - Then revert main and rerun all 6 `clipboard-image-paste` `Verified by` commands; all pass.

- [x] R2.6 Prove the lock in a throwaway folder outside the worktree, not in the repository. Run two Node processes that use `withDesktopClipboard`. Kill the holder with SIGKILL while it is inside, and show that the waiter then enters. Run 6 processes x 25 entries, and show that an exclusive-create marker file never collides. Report the output in the PR description.

- [x] R2.7 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/clipboard-paste.spec.ts apps/desktop/tests/core/integrated-terminal.spec.ts apps/desktop/tests/core/transcript-annotations.spec.ts apps/desktop/tests/core/thread-menu.spec.ts --workers=3`. All pass. Then run `pnpm check`; it passes. Commit and push.

## Review fix round 3

Source: the reviewer's one BLOCKING finding on PR #90 at `f3caa6e4`, accepted. The user decided the fix. No product code changes. No scenario's WHEN or THEN text and no `Verified by` command changes.

Finding (accepted): the lock's server accepts TCP connections but never closes them. `server.close()` calls back only when every open connection has ended. So an idle local client on port 47823 keeps the worker in `await held.close(...)` after its clipboard work is done, and the 60 s acquisition timeout does not apply there.

Spike record: in a scratch folder I ran the reviewer's `port-repro.test.mjs` and `port-worker.mjs` (from `/tmp/pi-pr90-r2.TgdBgO`) against a copy of `native-input.ts` at `f3caa6e4`. "an idle local TCP client cannot stall lock release past the callback" failed ("first helper still blocked ..."). "two waiters recover from SIGKILL without overlapping" passed. With the one-line fix below, both tests passed in 3 of 3 runs.

- [x] R3.1 In `apps/desktop/tests/helpers/native-input.ts`, in `tryListenOnLockPort`, add `server.on("connection", (socket) => socket.destroy());` right after `const server = createServer();`. Extend the comment above `CLIPBOARD_LOCK_PORT` with: "The lock serves no clients, so it drops every connection at once; an open one would hold `close()`."
- [x] R3.2 Prove the fix in a scratch folder outside the worktree, not in the repository. Copy `port-repro.test.mjs` and `port-worker.mjs` from `/tmp/pi-pr90-r2.TgdBgO`. Use a copy of the changed `native-input.ts` at the path the worker imports (`apps/desktop/tests/helpers/native-input.ts`), with a `node_modules` that resolves `@playwright/test`. Run `node --test --test-timeout=60000 port-repro.test.mjs`. Both tests ("two waiters recover from SIGKILL without overlapping" and "an idle local TCP client cannot stall lock release past the callback") must pass. Then run it against the unfixed helper, and show that the idle-client test fails. Report both outputs in the PR description.
- [x] R3.3 Run the six `Verified by` commands of this change. All pass:
  - `node --test --test-name-pattern="renderer and preload make no synchronous IPC calls" scripts/renderer-sync-ipc.test.mjs`
  - `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "paste shortcut attaches a clipboard image once in the thread composer"`
  - `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "paste shortcut attaches a clipboard image once in the new-thread composer"`
  - `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "edit paste attaches a clipboard image once in the thread composer" --repeat-each=5`
  - `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "edit paste attaches a clipboard image once in the new-thread composer" --repeat-each=5`
  - `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "paste shortcut pastes clipboard text in the thread composer"`

  Then run `pnpm check`; it passes. Commit and push.
