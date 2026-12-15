import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  type DesktopHarness,
} from "../helpers/electron-app";

async function launchWithThread() {
  const workspacePath = await makeWorkspace("renderer-crash");
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await createNamedThread(window, "Thread A");
  return harness;
}

// A crashed renderer's Playwright page is dead, so the page is read through main. Reading a
// renderer that just died can hang, so each read gives up after two seconds.
function readPage(harness: DesktopHarness, script: string): Promise<string> {
  return harness.electronApp.evaluate(({ BrowserWindow }, code) => {
    const read = BrowserWindow.getAllWindows()[0]!
      .webContents.executeJavaScript(code)
      .catch(() => "");
    const timeout = new Promise<string>((resolve) => setTimeout(() => resolve(""), 2_000));
    return Promise.race([read, timeout]) as Promise<string>;
  }, script);
}

const headerText = (harness: DesktopHarness) =>
  readPage(harness, 'document.querySelector(".chat-header__title")?.textContent ?? ""');

async function crash(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]!.webContents.forcefullyCrashRenderer();
  });
}

test("a crashed window reloads by itself", async () => {
  test.setTimeout(120_000);
  const harness = await launchWithThread();
  try {
    let stderr = "";
    harness.electronApp.process().stderr?.on("data", (chunk) => {
      stderr += String(chunk);
    });
    await crash(harness);
    await expect.poll(() => headerText(harness), { timeout: 30_000 }).toBe("Thread A");
    expect(stderr).toMatch(/\[window\] renderer gone: reason=[a-z-]+ exitCode=-?\d+/);
  } finally {
    await harness.close();
  }
});

test("a fourth crash within a minute shows the error page, and reload brings the app back", async () => {
  test.setTimeout(180_000);
  const harness = await launchWithThread();
  try {
    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      const g = globalThis as unknown as { __piLoadedUrls: string[] };
      g.__piLoadedUrls = [];
      const contents = BrowserWindow.getAllWindows()[0]!.webContents;
      contents.on("did-finish-load", () => g.__piLoadedUrls.push(contents.getURL()));
    });
    for (let i = 0; i < 3; i += 1) {
      await crash(harness);
      await expect.poll(() => headerText(harness), { timeout: 30_000 }).toBe("Thread A");
    }
    await crash(harness);
    const pageText = () => readPage(harness, "document.body.innerText");
    const loadedUrls = () =>
      harness.electronApp.evaluate(
        () => (globalThis as unknown as { __piLoadedUrls: string[] }).__piLoadedUrls,
      );
    const crashText = "pi-gui's window crashed several times in a row.";
    await expect.poll(pageText, { timeout: 30_000 }).toContain(crashText);
    // An automatic reload would land in this time; the check is that none does.
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    const held = await loadedUrls();
    expect(held).toHaveLength(4);
    expect(held.slice(0, 3).some((url) => url.startsWith("data:"))).toBe(false);
    expect(held[3]!.startsWith("data:")).toBe(true);

    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]!.webContents.reload();
    });
    await expect.poll(async () => (await loadedUrls()).length, { timeout: 30_000 }).toBe(5);
    await expect.poll(pageText, { timeout: 30_000 }).toContain(crashText);
    expect(
      await readPage(harness, 'document.querySelector("#pi-crash-reload")?.textContent ?? ""'),
    ).toBe("Reload");
    // The reloaded page must not open the app by itself either.
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    const heldAgain = await loadedUrls();
    expect(heldAgain).toHaveLength(5);
    expect(heldAgain[4]!.startsWith("data:")).toBe(true);

    await harness.electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.executeJavaScript(
        'document.querySelector("#pi-crash-reload").click()',
      ),
    );
    await expect.poll(() => headerText(harness), { timeout: 30_000 }).toBe("Thread A");
    const finalUrls = await loadedUrls();
    expect(finalUrls).toHaveLength(6);
    expect(finalUrls[3]!.startsWith("data:")).toBe(true);
    expect(finalUrls[4]!.startsWith("data:")).toBe(true);
    expect(finalUrls[5]!.startsWith("data:")).toBe(false);
  } finally {
    await harness.close();
  }
});
