import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  startThreadFromSurface,
  openNewThread,
  type PiAppWindow,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

const SCRIPTED = "scripted-test:scripted";
const OTHER = "scripted-test:other";

const badges = (window: Page) =>
  window.locator(".model-selector > .model-selector__anchor > .model-selector__badge");
const lines = (window: Page) => window.locator(".model-selector__dropdown .model-selector__item");

async function openPicker(window: Page, picker: "model" | "effort"): Promise<void> {
  await badges(window)
    .nth(picker === "model" ? 0 : 1)
    .click();
  await expect(lines(window).first()).toBeVisible();
}

async function pick(window: Page, picker: "model" | "effort", line: string): Promise<void> {
  await openPicker(window, picker);
  await lines(window)
    .filter({
      has: window.locator(".model-selector__item-label", {
        hasText: new RegExp(`^${line.replace(":", " · ")}$`),
      }),
    })
    .click();
  await expect(lines(window)).toHaveCount(0);
}

async function chooseDefault(window: Page, picker: "model" | "effort"): Promise<void> {
  await openPicker(window, picker);
  await lines(window).first().click();
  await expect(lines(window)).toHaveCount(0);
}

async function expectDefaultLine(
  window: Page,
  picker: "model" | "effort",
  value: string | undefined,
): Promise<void> {
  await openPicker(window, picker);
  await expect(lines(window).first().locator("span")).toHaveText(
    value ? ["Default", value] : ["Default"],
  );
  await window.keyboard.press("Escape");
  await expect(lines(window)).toHaveCount(0);
}

test("the user picks values and goes back to Default", async () => {
  test.setTimeout(90_000);
  const server = await startScriptedOpenAiServer(() => ({ text: "Done" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      packages: [],
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      defaultThinkingLevel: "medium",
      enabledModels: ["scripted-test/scripted", "scripted-test/other"],
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl: server.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [
            { id: "scripted", reasoning: true },
            { id: "other", reasoning: true },
          ],
        },
      },
    }),
  );
  const workspacePath = await makeWorkspace("picker-default");
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    await expect(badges(window)).toHaveText(["Default", "Default"]);
    await expectDefaultLine(window, "model", undefined);
    await expectDefaultLine(window, "effort", undefined);

    await pick(window, "model", OTHER);
    await expect(badges(window).nth(0)).toHaveText(OTHER);
    await chooseDefault(window, "model");
    await expect(badges(window).nth(0)).toHaveText("Default");
    await pick(window, "effort", "Low");
    await startThreadFromSurface(window, { prompt: "hello" });

    await expect(window.getByTestId("transcript")).toContainText("Done");
    await expect(badges(window)).toHaveText(["Default", "low"]);
    await expectDefaultLine(window, "model", SCRIPTED);
    await expect(window.getByTestId("extension-notice").filter({ hasText: "pi-gui-" })).toHaveCount(
      0,
    );
    await expect(window.getByTestId("transcript")).not.toContainText("pi-gui-");

    await window.keyboard.press(desktopShortcut("K"));
    const palette = window.getByTestId("command-palette");
    await window.getByTestId("command-palette-input").fill("Switch model");
    await palette.getByRole("option", { name: /Switch model/ }).click();
    await window.getByTestId("command-palette-input").fill("other");
    await palette.getByRole("option", { name: /other/ }).click();
    await expect(badges(window).nth(0)).toHaveText(OTHER);

    await chooseDefault(window, "model");
    await expect(badges(window).nth(0)).toHaveText("Default");
    await expectDefaultLine(window, "model", SCRIPTED);
    await pick(window, "model", SCRIPTED);
    await expect(badges(window).nth(0)).toHaveText(SCRIPTED);

    await pick(window, "model", OTHER);
    await expect(badges(window).nth(0)).toHaveText(OTHER);
    await chooseDefault(window, "model");
    await chooseDefault(window, "effort");
    await expect(badges(window)).toHaveText(["Default", "Default"]);
    await expectDefaultLine(window, "model", SCRIPTED);
    await expectDefaultLine(window, "effort", "medium");

    // A changed default reaches the thread only when Default is chosen again.
    await window.evaluate(async () => {
      const app = (window as PiAppWindow).piApp!;
      const { selectedWorkspaceId } = await app.getState();
      await app.setDefaultThinkingLevel(selectedWorkspaceId, "low");
    });
    await expectDefaultLine(window, "effort", "medium");
    await chooseDefault(window, "effort");
    await expectDefaultLine(window, "effort", "low");
  } finally {
    await harness.close();
    await server.close();
  }
});
