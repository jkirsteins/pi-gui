import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  seedAgentDir,
} from "../helpers/electron-app";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

test("a start held while pi starts shows its progress, then the thread opens", async () => {
  test.setTimeout(120_000);
  const server = await startScriptedOpenAiServer(() => ({ text: "Start test reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspace = await makeWorkspace("new-thread-start-workspace");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: ["scripted-test/scripted"],
  });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      enabledModels: ["scripted-test/scripted"],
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
          models: [{ id: "scripted" }],
        },
      },
    }),
  );
  const gate = join(userDataDir, "start-gate");
  await writeFile(gate, "");
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspace],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: gate },
  });
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    await window.getByRole("button", { name: "Local", exact: true }).click();
    await window.getByLabel("New thread prompt").fill("Say something");
    const start = window.getByRole("button", { name: "Start thread", exact: true });
    await expect(start).toBeEnabled();
    await start.click();

    const pending = window.getByRole("button", { name: "Starting thread...", exact: true });
    await expect(pending).toBeDisabled();
    await expect(pending).toHaveAttribute("aria-busy", "true");
    await expect(window.getByLabel("New thread prompt")).toHaveValue("Say something");

    await rm(gate);
    await expect(window.getByTestId("composer")).toBeVisible({ timeout: 30_000 });
    await expect(pending).toHaveCount(0);
  } finally {
    await rm(gate, { force: true });
    await harness.close();
    await server.close();
  }
});
