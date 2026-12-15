import { EventEmitter } from "node:events";
import { expect, test } from "@playwright/test";
import { attachRendererCrashRecovery } from "../../electron/windows/renderer-crash-recovery";

test("a wall clock jump does not allow a fourth automatic reload", () => {
  let pages = 0;
  let loads = 0;
  const webContents = Object.assign(new EventEmitter(), {
    getURL: () => "file:///index.html",
    executeJavaScript: () => new Promise(() => undefined),
  });
  const window = {
    webContents,
    isDestroyed: () => false,
    loadURL: async () => {
      pages += 1;
    },
  };
  const loadApp = async () => {
    loads += 1;
  };
  const realNow = Date.now;
  let wall = realNow();
  Date.now = () => wall;
  try {
    attachRendererCrashRecovery(window as never, loadApp);
    const crash = () =>
      webContents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 5 });
    for (let i = 0; i < 3; i += 1) {
      crash();
      wall += 1_000;
    }
    wall += 60_000;
    crash();
    expect(loads).toBe(3);
    expect(pages).toBe(1);
  } finally {
    Date.now = realNow;
  }
});
