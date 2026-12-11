import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { basename, extname } from "node:path";
import { expect, type Page } from "@playwright/test";
import type { DesktopHarness } from "./electron-app";

export const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const desktopModifierKey = process.platform === "darwin" ? "Meta" : "Control";

export function desktopShortcut(keyChord: string): string {
  return `${desktopModifierKey}+${keyChord}`;
}

// Test apps on one machine or display share one clipboard. Only one process can listen on
// this port, and the OS frees it when the process dies, so a crashed worker leaves no lock.
// The lock serves no clients, so it drops every connection at once; an open one would hold `close()`.
const CLIPBOARD_LOCK_PORT = 47_823;

function tryListenOnLockPort(): Promise<Server | undefined> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("connection", (socket) => socket.destroy());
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

export interface PasteShortcutObservation {
  readonly keyHandled: { readonly sends: number; readonly canceled: boolean } | undefined;
  readonly mainImageSends: number;
  readonly composerAttachmentsInMain: number;
  readonly chips: number;
  readonly rendererKeyDowns: number;
  readonly rendererPastes: number;
}

async function installRendererPasteProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    const probe = { keyDowns: 0, pastes: 0 };
    (globalThis as { __piPasteProbe?: typeof probe }).__piPasteProbe = probe;
    globalThis.addEventListener(
      "keydown",
      (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "v") {
          probe.keyDowns += 1;
        }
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
      const keyProbe = globalThis as { __piPasteKeyHandled?: { sends: number; canceled: boolean } };
      keyProbe.__piPasteKeyHandled = undefined;
      // Added after main's own listener, so it runs once main's handler for this key has returned.
      webContents.once("before-input-event", (event) => {
        keyProbe.__piPasteKeyHandled = {
          sends: counter.__piClipboardImageSends ?? 0,
          canceled: event.defaultPrevented,
        };
      });
      webContents.send = (channel: string, ...args: unknown[]) => {
        if (channel === "pi-gui:clipboard-image-pasted") {
          counter.__piClipboardImageSends = (counter.__piClipboardImageSends ?? 0) + 1;
        }
        send(channel, ...args);
      };
      if ("image" in content) {
        const image = nativeImage.createFromDataURL(`data:image/png;base64,${content.image}`);
        if (image.isEmpty()) {
          throw new Error("The desktop-owned clipboard PNG fixture could not be decoded");
        }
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

async function readMainState(page: Page): Promise<{ composerAttachments: readonly unknown[] }> {
  return page.evaluate(() => {
    const app = globalThis.window.piApp;
    if (!app) throw new Error("piApp IPC bridge is unavailable");
    return app.getState();
  });
}

async function readKeyHandled(
  harness: DesktopHarness,
): Promise<{ sends: number; canceled: boolean } | undefined> {
  return harness.electronApp.evaluate(
    () =>
      (globalThis as { __piPasteKeyHandled?: { sends: number; canceled: boolean } })
        .__piPasteKeyHandled,
  );
}

async function takeMainImageSends(harness: DesktopHarness): Promise<number> {
  return harness.electronApp.evaluate(({ BrowserWindow }) => {
    Reflect.deleteProperty(BrowserWindow.getAllWindows()[0].webContents, "send");
    return (globalThis as { __piClipboardImageSends?: number }).__piClipboardImageSends ?? 0;
  });
}

export async function pasteTinyPngViaClipboard(
  harness: DesktopHarness,
  window: Page,
  composerTestId = "composer",
): Promise<PasteShortcutObservation> {
  const composer = window.getByTestId(composerTestId);
  await composer.click();
  await expect(composer).toBeFocused();
  await installRendererPasteProbe(window);
  return withDesktopClipboard(async () => {
    await writeClipboardAndSendPasteShortcut(harness, { image: TINY_PNG_BASE64 });
    await expect(
      window.getByRole("button", { name: "View pasted-image.png" }).first(),
    ).toBeVisible();
    // Round trip renderer -> main -> renderer: main answers after the IPC this renderer sent
    // earlier, and the answer arrives after every message main sent earlier.
    const state = await readMainState(window);
    const keyHandled = await readKeyHandled(harness);
    const renderer = await readRendererPasteProbe(window);
    return {
      keyHandled,
      mainImageSends: await takeMainImageSends(harness),
      composerAttachmentsInMain: state.composerAttachments.length,
      chips: await window.locator(".composer-attachment").count(),
      rendererKeyDowns: renderer.keyDowns,
      rendererPastes: renderer.pastes,
    };
  });
}

export async function sendTextPasteShortcut(
  harness: DesktopHarness,
  window: Page,
  text: string,
  composerTestId = "composer",
): Promise<PasteShortcutObservation> {
  const composer = window.getByTestId(composerTestId);
  await composer.click();
  await expect(composer).toBeFocused();
  await installRendererPasteProbe(window);
  return withDesktopClipboard(async () => {
    await writeClipboardAndSendPasteShortcut(harness, { text });
    await expect.poll(async () => (await readRendererPasteProbe(window)).keyDowns).toBe(1);
    const renderer = await readRendererPasteProbe(window);
    const keyHandled = await readKeyHandled(harness);
    const mainImageSends = await takeMainImageSends(harness);
    // On Linux the native Ctrl+V also pastes; on macOS the Edit menu owns Cmd+V.
    await composer.fill("");
    await composer.press(desktopShortcut("V"));
    await expect(composer).toHaveValue(text);
    return {
      keyHandled,
      mainImageSends,
      composerAttachmentsInMain: 0,
      chips: await window.locator(".composer-attachment").count(),
      rendererKeyDowns: renderer.keyDowns,
      rendererPastes: renderer.pastes,
    };
  });
}

export async function pasteTinyPngViaEditPaste(
  harness: DesktopHarness,
  window: Page,
  composerTestId = "composer",
): Promise<void> {
  const composer = window.getByTestId(composerTestId);
  await composer.click();
  await expect(composer).toBeFocused();
  await withDesktopClipboard(async () => {
    await harness.electronApp.evaluate(({ BrowserWindow, clipboard, nativeImage }, pngBase64) => {
      const image = nativeImage.createFromDataURL(`data:image/png;base64,${pngBase64}`);
      if (image.isEmpty()) {
        throw new Error("The desktop-owned clipboard PNG fixture could not be decoded");
      }
      clipboard.writeImage(image);
      BrowserWindow.getAllWindows()[0].webContents.paste();
    }, TINY_PNG_BASE64);
    await expect(window.locator(".composer-attachment").first()).toBeVisible();
  });
}

export async function pasteTinyPngFromClipboardFiles(
  window: Page,
  fileName = "screenshot.png",
  composerTestId = "composer",
): Promise<void> {
  await dispatchTinyPngPaste(window, fileName, composerTestId, "files");
}

export async function pasteTinyPng(
  window: Page,
  fileName = "screenshot.png",
  composerTestId = "composer",
): Promise<void> {
  await dispatchTinyPngPaste(window, fileName, composerTestId, "data-transfer");
}

export async function dragFilesOverComposer(
  window: Page,
  filePaths: readonly string[],
  composerSurfaceTestId = "composer-surface",
): Promise<void> {
  const files = await Promise.all(filePaths.map(loadComposerDragFile));
  await dispatchComposerDragEvent(window, "dragenter", files, composerSurfaceTestId);
  await dispatchComposerDragEvent(window, "dragover", files, composerSurfaceTestId);
}

export async function dropFilesOnComposer(
  window: Page,
  filePaths: readonly string[],
  composerSurfaceTestId = "composer-surface",
): Promise<void> {
  const files = await Promise.all(filePaths.map(loadComposerDragFile));
  await dispatchComposerDragEvent(window, "drop", files, composerSurfaceTestId);
}

async function dispatchTinyPngPaste(
  window: Page,
  fileName: string,
  composerTestId: string,
  mode: "files" | "data-transfer",
): Promise<void> {
  await window.evaluate(
    ({ encodedPng, name, testId, clipboardMode }) => {
      const composer = document.querySelector<HTMLTextAreaElement>(`[data-testid='${testId}']`);
      if (!composer) {
        throw new Error(`Composer was unavailable for test id: ${testId}`);
      }

      const bytes = Uint8Array.from(atob(encodedPng), (char) => char.charCodeAt(0));
      const file = new File([bytes], name, { type: "image/png" });
      const event = new Event("paste", { bubbles: true, cancelable: true });
      const clipboardData =
        clipboardMode === "files"
          ? { items: [], files: [file], types: ["Files"] }
          : (() => {
              const transfer = new DataTransfer();
              transfer.items.add(file);
              return transfer;
            })();

      Object.defineProperty(event, "clipboardData", { configurable: true, value: clipboardData });
      composer.focus();
      composer.dispatchEvent(event);
    },
    { encodedPng: TINY_PNG_BASE64, name: fileName, testId: composerTestId, clipboardMode: mode },
  );
}

async function dispatchComposerDragEvent(
  window: Page,
  eventType: "dragenter" | "dragover" | "drop",
  files: readonly {
    readonly encoded: string;
    readonly mimeType: string;
    readonly name: string;
    readonly path: string;
  }[],
  composerSurfaceTestId: string,
): Promise<void> {
  await window.evaluate(
    ({ eventName, entries, surfaceTestId }) => {
      const surface = document.querySelector<HTMLElement>(`[data-testid='${surfaceTestId}']`);
      if (!surface) {
        throw new Error(`Composer surface was unavailable for test id: ${surfaceTestId}`);
      }

      const transfer = new DataTransfer();
      for (const entry of entries) {
        const bytes = Uint8Array.from(atob(entry.encoded), (char) => char.charCodeAt(0));
        const file = new File([bytes], entry.name, { type: entry.mimeType });
        Object.defineProperty(file, "path", { configurable: true, value: entry.path });
        transfer.items.add(file);
      }

      const event = new Event(eventName, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { configurable: true, value: transfer });
      surface.dispatchEvent(event);
    },
    { eventName: eventType, entries: files, surfaceTestId: composerSurfaceTestId },
  );
}

async function loadComposerDragFile(filePath: string): Promise<{
  readonly encoded: string;
  readonly mimeType: string;
  readonly name: string;
  readonly path: string;
}> {
  const buffer = await readFile(filePath);
  return {
    encoded: buffer.toString("base64"),
    mimeType: mimeTypeForTestFile(filePath),
    name: basename(filePath),
    path: filePath,
  };
}

function mimeTypeForTestFile(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    case ".txt":
    case ".md":
      return "text/plain";
    case ".json":
      return "application/json";
    default:
      return "application/octet-stream";
  }
}

export async function stubNextOpenDialogResult(
  harness: DesktopHarness,
  result: { readonly canceled: boolean; readonly filePaths: readonly string[] },
): Promise<void> {
  await harness.electronApp.evaluate(({ dialog }, nextResult) => {
    const original = dialog.showOpenDialog;
    (globalThis as { __PI_TEST_OPEN_DIALOG_COUNT?: number }).__PI_TEST_OPEN_DIALOG_COUNT = 0;
    dialog.showOpenDialog = async (...args: Parameters<typeof dialog.showOpenDialog>) => {
      dialog.showOpenDialog = original;
      const globals = globalThis as { __PI_TEST_OPEN_DIALOG_COUNT?: number };
      globals.__PI_TEST_OPEN_DIALOG_COUNT = (globals.__PI_TEST_OPEN_DIALOG_COUNT ?? 0) + 1;
      return { canceled: nextResult.canceled, filePaths: [...nextResult.filePaths] };
    };
  }, result);
}

export async function stubNextOpenDialog(
  harness: DesktopHarness,
  filePaths: readonly string[],
): Promise<void> {
  await stubNextOpenDialogResult(harness, { canceled: false, filePaths });
}

export async function getOpenDialogInvocationCount(harness: DesktopHarness): Promise<number> {
  return harness.electronApp.evaluate(
    () => (globalThis as { __PI_TEST_OPEN_DIALOG_COUNT?: number }).__PI_TEST_OPEN_DIALOG_COUNT ?? 0,
  );
}

export async function triggerNativeOpenFolderShortcut(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.webContents.sendInputEvent({
      type: "keyDown",
      keyCode: "o",
      modifiers: ["meta"],
    });
  });
}

export async function getApplicationMenuItemInfo(
  harness: DesktopHarness,
  menuItemId: string,
): Promise<{ id: string; label: string; accelerator: string; parentLabel: string | null } | null> {
  return harness.electronApp.evaluate(({ Menu }, targetId) => {
    const menu = Menu.getApplicationMenu();
    if (!menu) return null;

    const stack = menu.items.map((item) => ({ item, parentLabel: item.label ?? null }));
    while (stack.length > 0) {
      const entry = stack.shift();
      if (!entry) continue;
      const { item, parentLabel } = entry;
      if (item.id === targetId) {
        return {
          id: item.id,
          label: item.label,
          accelerator: item.accelerator ? String(item.accelerator) : "",
          parentLabel,
        };
      }
      for (const child of item.submenu?.items ?? []) {
        stack.push({ item: child, parentLabel: item.label || parentLabel });
      }
    }
    return null;
  }, menuItemId);
}

export async function triggerApplicationMenuItem(
  harness: DesktopHarness,
  menuItemId: string,
): Promise<boolean> {
  return harness.electronApp.evaluate(({ BrowserWindow, Menu }, targetId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(targetId);
    if (!item?.click) return false;
    Reflect.apply(item.click, item, [item, BrowserWindow.getFocusedWindow() ?? undefined, {}]);
    return true;
  }, menuItemId);
}
