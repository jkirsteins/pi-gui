import { chmod, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  pasteTinyPng,
  refuseSends,
  releaseMainIpc,
  selectSession,
  slowMainIpc,
  waitForMainIpcCalls,
  type DesktopHarness,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

const env = { scrubProviderEnv: true, testMode: "background" as const };

const userRows = (window: Page, text: string) =>
  window.locator(".timeline-item--user", { hasText: text });

/** The user messages pi saved, over every session file. */
async function savedUserMessages(agentDir: string): Promise<string[]> {
  const sessions = join(agentDir, "sessions");
  const files = await readdir(sessions, { recursive: true });
  const saved: string[] = [];
  for (const file of files.filter((name) => name.endsWith(".jsonl"))) {
    for (const line of (await readFile(join(sessions, file), "utf8")).split("\n")) {
      if (!line) continue;
      const entry = JSON.parse(line) as { type?: string; message?: { role?: string } };
      if (entry.type === "message" && entry.message?.role === "user") {
        saved.push(JSON.stringify(entry.message));
      }
    }
  }
  return saved;
}

test("a held message shows at once and the confirmed one takes its place", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const model = await startScriptedOpenAiServer(() => ({ text: "Reply done" }));
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    ...env,
    agentDir,
    initialWorkspaces: [await makeWorkspace("sent-held")],
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Held send");
    await slowMainIpc(harness, { channels: [desktopIpc.submitComposer], hold: true });
    const composer = window.getByTestId("composer");
    await composer.fill("hello there");

    // Watched in the page, frame by frame, from the click on.
    const shownAfter = await window.evaluate(async () => {
      const rows = () =>
        [...document.querySelectorAll(".timeline-item--user")].filter((row) =>
          row.textContent?.includes("hello there"),
        );
      const watched = globalThis as unknown as { sentRow?: Element; rowCounts: number[] };
      watched.rowCounts = [];
      const clicked = performance.now();
      document.querySelector<HTMLButtonElement>('[data-testid="send"]')!.click();
      return new Promise<number>((shown) => {
        const frame = () => {
          const found = rows();
          if (!watched.sentRow && found[0]?.parentElement?.textContent?.includes("Sending")) {
            watched.sentRow = found[0];
            shown(performance.now() - clicked);
          }
          if (watched.sentRow) watched.rowCounts.push(found.length);
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
    });
    expect(shownAfter).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1);
    await expect(userRows(window, "hello there")).toContainText("Sending");
    await expect(window.locator(".timeline-item").last()).toContainText("hello there");
    await expect(composer).toHaveValue("");

    await releaseMainIpc(harness, desktopIpc.submitComposer);
    const reply = window.locator(".timeline-item--assistant", { hasText: "Reply done" });
    await expect(reply).toBeVisible();
    await expect(userRows(window, "hello there")).toHaveCount(1);
    await expect(window.getByTestId("send-status")).toHaveCount(0);
    expect(
      await window.evaluate(() => {
        const watched = globalThis as unknown as { sentRow: Element; rowCounts: number[] };
        const reply = document.querySelector(".timeline-item--assistant")!;
        return {
          sameElement:
            watched.sentRow.isConnected &&
            watched.sentRow === document.querySelector(".timeline-item--user"),
          counts: [...new Set(watched.rowCounts)],
          aboveReply: Boolean(
            watched.sentRow.compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        };
      }),
    ).toEqual({ sameElement: true, counts: [1], aboveReply: true });
  } finally {
    await harness.close();
    await model.close();
  }
});

/** The attachment ids in each saved attachment file, backups included. */
async function savedAttachmentIds(userDataDir: string): Promise<string[]> {
  const directory = join(userDataDir, "attachments");
  const ids: string[] = [];
  for (const file of await readdir(directory)) {
    const saved = JSON.parse(await readFile(join(directory, file), "utf8")) as { id: string }[];
    ids.push(...saved.map((attachment) => attachment.id));
  }
  return ids;
}

/** Main hands each send on, and the pi process never gets it. */
async function holdSends(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate((_electron, entry) => {
    const { createRequire } = process.getBuiltinModule("module");
    const { RuntimeClient: Client } = createRequire(entry)("@pi-gui/pi-sdk-driver") as {
      RuntimeClient: {
        prototype: { request: (method: string, ...rest: unknown[]) => Promise<unknown> };
      };
    };
    const forward = Client.prototype.request;
    Client.prototype.request = function (this: unknown, method: string, ...rest: unknown[]) {
      return method === "sendUserMessage"
        ? new Promise(() => undefined)
        : forward.call(this, method, ...rest);
    };
  }, resolve("apps/desktop/out/main/main.js"));
}

/** Holds what the window asks of main on this channel until the returned function is called. */
async function holdIpc(harness: DesktopHarness, channel: string): Promise<() => Promise<void>> {
  await harness.electronApp.evaluate(({ ipcMain }, name) => {
    type Handler = (...args: unknown[]) => unknown;
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })
      ._invokeHandlers;
    const forward = handlers.get(name)!;
    const gate = new Promise<void>((release) => {
      (globalThis as { releaseIpc?: () => void }).releaseIpc = release;
    });
    handlers.set(name, async (...args: unknown[]) => {
      await gate;
      return forward(...args);
    });
  }, channel);
  return () =>
    harness.electronApp.evaluate(() => (globalThis as { releaseIpc?: () => void }).releaseIpc!());
}

test("a message and its image survive a killed app", async () => {
  test.setTimeout(150_000);
  const userDataDir = await makeUserDataDir();
  const model = await startScriptedOpenAiServer(() => ({ text: "Reply done" }));
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  const options = {
    ...env,
    agentDir,
    initialWorkspaces: [await makeWorkspace("sent-killed")],
  };
  let harness = await launchDesktop(userDataDir, options);
  try {
    let window = await harness.firstWindow();
    await createNamedThread(window, "Killed send");
    await holdSends(harness);
    await pasteTinyPng(window);
    await expect(window.locator(".composer-attachment")).toHaveCount(1);
    await window.getByTestId("composer").fill("cut off");
    await window.getByTestId("send").click();
    await expect(userRows(window, "cut off")).toHaveCount(1);
    await expect
      .poll(async () => readFile(join(userDataDir, "ui-state.json"), "utf8"))
      .toContain('"cut off"');

    const pid = harness.electronApp.process().pid!;
    process.kill(-pid, "SIGKILL");
    await harness.close().catch(() => undefined);
    harness = await launchDesktop(userDataDir, options);
    window = await harness.firstWindow();
    await selectSession(window, "Killed send");
    await expect(window.getByTestId("send-status")).toContainText(
      "The app closed before the message was sent.",
    );
    await expect(userRows(window, "cut off")).toHaveCount(1);
    await expect(userRows(window, "cut off").locator("img")).toHaveCount(1);
    await expect(window.getByTestId("composer")).toHaveValue("");
    await expect(window.locator(".composer-attachment")).toHaveCount(0);

    await window.getByRole("button", { name: "Retry" }).click();
    await expect(
      window.locator(".timeline-item--assistant", { hasText: "Reply done" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(userRows(window, "cut off")).toHaveCount(1);
    await expect(window.getByTestId("send-status")).toHaveCount(0);
    const saved = (await savedUserMessages(agentDir)).filter((message) =>
      message.includes("cut off"),
    );
    expect(saved).toHaveLength(1);
    expect(saved[0]).toContain('"type":"image"');
    await expect.poll(() => savedAttachmentIds(userDataDir)).toEqual([]);
  } finally {
    await harness.close();
    await model.close();
  }
});

test("a failed message survives a restart and is retried or edited", async () => {
  test.setTimeout(150_000);
  const userDataDir = await makeUserDataDir();
  const model = await startScriptedOpenAiServer(() => ({ text: "Reply done" }));
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  const workspacePath = await makeWorkspace("sent-failed");
  const options = { ...env, agentDir, initialWorkspaces: [workspacePath] };
  let harness = await launchDesktop(userDataDir, options);
  try {
    let window = await harness.firstWindow();
    await createNamedThread(window, "Failed send");
    await refuseSends(harness, "No API key");
    let composer = window.getByTestId("composer");

    await pasteTinyPng(window);
    await expect(window.locator(".composer-attachment")).toHaveCount(1);
    await composer.fill("with picture");
    await window.getByTestId("send").click();
    await expect(userRows(window, "with picture")).toContainText("Failed to send");
    await composer.fill("second try");
    await window.getByTestId("send").click();

    for (const text of ["with picture", "second try"]) {
      await expect(userRows(window, text).locator("..")).toContainText("Failed to send");
      await expect(userRows(window, text).locator("..")).toContainText("No API key");
    }
    await expect(window.locator(".timeline-item--user")).toHaveCount(2);
    await expect(window.locator(".timeline-item--user").last()).toContainText("second try");
    await expect(composer).toHaveValue("");
    await expect(window.locator(".composer-attachment")).toHaveCount(0);
    await expect(window.getByTestId("composer-action-errors")).toHaveCount(0);

    await harness.close();
    harness = await launchDesktop(userDataDir, options);
    window = await harness.firstWindow();
    composer = window.getByTestId("composer");
    await selectSession(window, "Failed send");
    await expect(window.getByTestId("send-status").filter({ hasText: "No API key" })).toHaveCount(
      2,
    );
    await expect(userRows(window, "with picture").locator("img")).toHaveCount(1);

    await userRows(window, "with picture").getByRole("button", { name: "Retry" }).dblclick();
    await expect(
      window.locator(".timeline-item--assistant", { hasText: "Reply done" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(userRows(window, "with picture")).toHaveCount(1);
    await expect(userRows(window, "with picture")).not.toContainText("Failed to send");
    await expect(userRows(window, "with picture").locator("img")).toHaveCount(1);
    const saved = (await savedUserMessages(agentDir)).filter((message) =>
      message.includes("with picture"),
    );
    expect(saved).toHaveLength(1);
    expect(saved[0]).toContain('"type":"image"');
    // The agent's requests are the ones with tools; a title request has none.
    const asked = model.requests.filter((request) => request.toolNames.length > 0);
    expect(asked).toHaveLength(1);
    expect(
      asked[0]!.messages.filter(
        (message) => message.role === "user" && message.content.includes("with picture"),
      ),
    ).toHaveLength(1);

    await refuseSends(harness, "Still no key");
    await composer.fill("third try");
    await window.getByTestId("send").click();
    await expect(userRows(window, "third try").locator("..")).toContainText("Still no key");

    // The second Edit is pressed while main still works on the first.
    const release = await holdIpc(harness, "pi-gui:edit-failed-message");
    await composer.fill("typed");
    await userRows(window, "second try").getByRole("button", { name: "Edit" }).click();
    await expect(composer).toHaveValue("second try\n\ntyped");
    await userRows(window, "third try").getByRole("button", { name: "Edit" }).click();
    await expect(composer).toHaveValue("third try\n\nsecond try\n\ntyped");
    await release();
    await expect(window.getByTestId("send-status")).toHaveCount(0);
    await expect(userRows(window, "second try")).toHaveCount(0);
    await expect(userRows(window, "third try")).toHaveCount(0);
    await expect
      .poll(async () => readFile(join(userDataDir, "ui-state.json"), "utf8"))
      .not.toContain('"unsentMessagesBySession"');

    // pi itself cannot take this one, after main handed it on: still only the row says so.
    // A new app, so main refuses nothing any more.
    await harness.close();
    harness = await launchDesktop(userDataDir, options);
    window = await harness.firstWindow();
    composer = window.getByTestId("composer");
    await selectSession(window, "Failed send");
    await composer.fill("");
    const sessions = join(agentDir, "sessions");
    const files = (await readdir(sessions, { recursive: true }))
      .filter((name) => name.endsWith(".jsonl"))
      .map((name) => join(sessions, name));
    for (const file of files) await chmod(file, 0o444);
    try {
      await composer.fill("cut by disk");
      await window.getByTestId("send").click();
      await expect(userRows(window, "cut by disk").locator("..")).toContainText("Failed to send", {
        timeout: 30_000,
      });
      await expect(userRows(window, "cut by disk").locator("..")).toContainText("EACCES");
      // The run has ended when the composer offers Send again.
      await expect(window.getByTestId("send")).not.toHaveAttribute("aria-label", "Stop run");
      await expect(window.locator(".timeline-activity--error")).toHaveCount(0);
      await expect(window.getByTestId("composer-error-banner")).toHaveCount(0);
    } finally {
      for (const file of files) await chmod(file, 0o644);
    }
  } finally {
    await harness.close();
    await model.close();
  }
});
