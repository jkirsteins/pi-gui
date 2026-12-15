import type { BrowserWindow } from "electron";

export const MAX_AUTOMATIC_RELOADS = 3;
export const AUTOMATIC_RELOAD_PERIOD_MS = 60_000;
export const CRASH_PAGE_TEXT = "pi-gui's window crashed several times in a row.";

/** The app page is never a data: URL, so this tells the crash page apart. */
export function isCrashPageUrl(url: string): boolean {
  return url.startsWith("data:");
}

function crashPageDataUrl(): string {
  const html = `<!doctype html><html><head><meta charset="utf-8" />
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; padding: 48px 32px; font: 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    background: #f4f5f7; color: #1b1d22; display: flex; flex-direction: column; gap: 14px; align-items: flex-start; }
  @media (prefers-color-scheme: dark) { body { background: #23262d; color: #e7e9ee; } }
  button { padding: 6px 16px; font-size: 13px; border-radius: 6px; border: 1px solid transparent; cursor: pointer;
    background: #2f6ae0; color: #fff; }
</style></head>
<body>
  <p>${CRASH_PAGE_TEXT}</p>
  <button id="pi-crash-reload" type="button">Reload</button>
  <script>
    window.__piReloadRequested = new Promise(function (resolve) {
      document.getElementById('pi-crash-reload').addEventListener('click', function () { resolve(true); });
    });
  </script>
</body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

/** Reloads a window whose renderer died, and shows an error page after repeated crashes. */
export function attachRendererCrashRecovery(
  window: BrowserWindow,
  loadApp: () => Promise<void>,
  now: () => number = () => performance.now(),
): void {
  let reloadTimes: number[] = [];
  const contents = window.webContents;

  const awaitReloadClick = (): void => {
    contents
      .executeJavaScript("window.__piReloadRequested", true)
      .then(
        (requested: unknown) => {
          if (requested !== true || window.isDestroyed() || !isCrashPageUrl(contents.getURL())) {
            return;
          }
          reloadTimes = [];
          return loadApp();
        },
        // The page went away before a click; its next load waits again.
        () => undefined,
      )
      .catch((error: unknown) => {
        console.error("[window] renderer recovery failed", error);
      });
  };
  contents.on("did-finish-load", () => {
    if (isCrashPageUrl(contents.getURL())) awaitReloadClick();
  });

  contents.on("render-process-gone", (_event, details) => {
    console.error(`[window] renderer gone: reason=${details.reason} exitCode=${details.exitCode}`);
    if (details.reason === "clean-exit" || window.isDestroyed()) {
      return;
    }
    const cutoff = now() - AUTOMATIC_RELOAD_PERIOD_MS;
    reloadTimes = reloadTimes.filter((time) => time > cutoff);
    const action =
      reloadTimes.length < MAX_AUTOMATIC_RELOADS
        ? (reloadTimes.push(now()), loadApp())
        : window.loadURL(crashPageDataUrl());
    action.catch((error: unknown) => {
      console.error("[window] renderer recovery failed", error);
    });
  });
}
