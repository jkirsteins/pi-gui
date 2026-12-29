import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  seedAgentDir,
} from "../helpers/electron-app";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";

type Box = { x: number; y: number; width: number; height: number };
const START = ".new-thread .composer__actions .button--primary";

async function startSampling(window: Page): Promise<void> {
  await window.evaluate((selector) => {
    const w = globalThis as unknown as { __boxes: (Box | null)[]; __sampling: boolean };
    w.__boxes = [];
    w.__sampling = true;
    const tick = () => {
      const el = document.querySelector(selector);
      if (el) {
        const r = el.getBoundingClientRect();
        w.__boxes.push({ x: r.x, y: r.y, width: r.width, height: r.height });
      } else {
        w.__boxes.push(null);
      }
      if (w.__sampling) requestAnimationFrame(tick);
    };
    tick();
  }, START);
}

async function stopSampling(window: Page): Promise<(Box | null)[]> {
  return window.evaluate(() => {
    const w = globalThis as unknown as { __boxes: (Box | null)[]; __sampling: boolean };
    w.__sampling = false;
    return w.__boxes;
  });
}

async function gate(): Promise<string> {
  const file = join(await makeUserDataDir("pi-gui-start-gate-"), "gate");
  await writeFile(file, "");
  return file;
}

test("the Start thread button stays put from screen open until pi is ready", async () => {
  test.setTimeout(120_000);
  const startGate = await gate();
  const server = await startScriptedOpenAiServer(() => ({ text: "ok" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [await makeWorkspace("notice-slot-ready")],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: startGate },
  });
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    await expect(window.getByTestId("runtime-status")).toContainText("Starting pi...");
    await startSampling(window);
    await rm(startGate);
    await expect(window.getByTestId("runtime-status")).toHaveCount(0, { timeout: 30_000 });
    await expect(window.locator(".new-thread__hint .model-selector__badge").first()).toHaveText(
      "Default",
    );
    await window.waitForTimeout(300);
    const boxes = await stopSampling(window);
    console.log("ready boxes", JSON.stringify([...new Set(boxes.map((b) => JSON.stringify(b)))]));
    expect(boxes.length).toBeGreaterThan(5);
    expect(boxes[0]).not.toBeNull();
    for (const box of boxes) expect(box).toEqual(boxes[0]);
  } finally {
    await rm(startGate, { force: true });
    await harness.close();
    await server.close();
  }
});

test("the Start thread button stays put when a model notice appears and goes away", async () => {
  test.setTimeout(120_000);
  const startGate = await gate();
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, { withDefaultModel: false });
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [await makeWorkspace("notice-slot-notice")],
    testMode: "background",
    envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: startGate },
  });
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    await expect(window.getByTestId("runtime-status")).toContainText("Starting pi...");
    await startSampling(window);
    await rm(startGate);
    const notice = window.getByTestId("model-onboarding-notice");
    await expect(notice).toContainText("No default model set", { timeout: 30_000 });
    const badge = window.locator(".new-thread__hint .model-selector__badge").first();
    await badge.click();
    const dropdown = window.locator(".new-thread__hint .model-selector__dropdown").first();
    await dropdown.getByRole("button", { name: /GPT-4o/ }).click();
    await expect(notice).toHaveCount(0);
    await window.waitForTimeout(300);
    const boxes = await stopSampling(window);
    console.log("notice boxes", JSON.stringify([...new Set(boxes.map((b) => JSON.stringify(b)))]));
    expect(boxes[0]).not.toBeNull();
    for (const box of boxes) expect(box).toEqual(boxes[0]);
  } finally {
    await rm(startGate, { force: true });
    await harness.close();
  }
});

test("a click pressed while pi starts and released once pi is ready starts the thread", async () => {
  test.setTimeout(120_000);
  const startGate = await gate();
  const server = await startScriptedOpenAiServer(() => ({ text: "Slot reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [await makeWorkspace("notice-slot-click")],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: startGate },
  });
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    await window.getByLabel("New thread prompt").fill("Say hi");
    await expect(window.getByTestId("runtime-status")).toContainText("Starting pi...");
    const box = (await window.locator(START).boundingBox())!;
    await window.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await window.mouse.down();
    await rm(startGate);
    await expect(window.getByTestId("runtime-status")).toHaveCount(0, { timeout: 30_000 });
    await expect(window.locator(".new-thread__hint .model-selector__badge").first()).toHaveText(
      "Default",
    );
    await window.mouse.up();
    await expect(window.locator(".timeline-item--user")).toContainText("Say hi", {
      timeout: 30_000,
    });
    await expect(window.locator(".timeline-item--assistant").first()).toContainText("Slot reply", {
      timeout: 30_000,
    });
    const sessions = (await getDesktopState(window)).workspaces.flatMap((w) => w.sessions);
    expect(sessions.length).toBe(1);
  } finally {
    await rm(startGate, { force: true });
    await harness.close();
    await server.close();
  }
});

test("a model notice longer than one line keeps to one line and keeps its full text", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, { withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "openai",
      defaultModel: "gpt-missing",
      enabledModels: ["openai/gpt-5", "openai/gpt-4o"],
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [await makeWorkspace("notice-slot-long")],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    const description = window.locator(".model-onboarding-notice__description");
    await expect(description).toContainText("no longer available", { timeout: 30_000 });
    const m = await description.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight),
      text: el.textContent,
      title: el.getAttribute("title"),
    }));
    expect(m.height).toBeGreaterThanOrEqual(m.lineHeight - 1);
    expect(m.height).toBeLessThan(m.lineHeight * 1.5);
    expect(m.title).toBe(m.text);
  } finally {
    await harness.close();
  }
});
