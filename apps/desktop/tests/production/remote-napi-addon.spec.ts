import { expect, test } from "@playwright/test";
import { launchPackagedDesktop, makeUserDataDir } from "../helpers/electron-app";

test("a napi-rs addon loads in a utility process of the packaged app", async () => {
  test.setTimeout(120_000);
  const harness = await launchPackagedDesktop(await makeUserDataDir("pi-gui-remote-napi-"), {
    testMode: "background",
  });
  try {
    await harness.firstWindow();
    const result = await harness.electronApp.evaluate(async ({ app, utilityProcess }) => {
      // Dynamic import() is not available here, so the entry path is built as a string.
      const entry = `${app.getAppPath()}/out/remote-spike/entry.js`;
      const child = utilityProcess.fork(entry, [], { serviceName: "remote napi spike" });
      try {
        const message = await new Promise<unknown>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("no message in 30 s")), 30_000);
          child.once("message", (value) => {
            clearTimeout(timer);
            resolve(value);
          });
        });
        return { entry, message, isPackaged: app.isPackaged };
      } finally {
        child.kill();
      }
    });
    expect(result.isPackaged).toBe(true);
    expect(result.entry).toContain("app.asar/out/remote-spike/entry.js");
    expect(result.message).toMatchObject({ ok: true, processType: "utility", sum: 5 });
  } finally {
    await harness.close();
  }
});
