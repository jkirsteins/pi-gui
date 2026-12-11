import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  startThreadViaIpc,
} from "../helpers/electron-app";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

test("quitting with an open provider connection exits within 5 s", async () => {
  test.setTimeout(120_000);
  const server = await startScriptedOpenAiServer(() => ({ text: "Quit test reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspace = await makeWorkspace("app-quit-workspace");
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
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspace],
    scrubProviderEnv: true,
    testMode: "background",
  });
  let closed = false;
  try {
    const window = await harness.firstWindow();
    await startThreadViaIpc(window, {
      prompt: "Say something",
      provider: "scripted-test",
      modelId: "scripted",
    });
    await expect(window.getByTestId("transcript")).toContainText("Quit test reply");
    await expect.poll(() => server.openConnectionCount()).toBeGreaterThan(0);
    const started = Date.now();
    closed = true;
    await harness.close();
    expect(Date.now() - started).toBeLessThan(5_000);
  } finally {
    if (!closed) await harness.close();
    await server.close();
  }
});

test("quitting leaves no DIPS bounce-tracking database", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("app-quit-dips-workspace");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspace],
    testMode: "background",
  });
  let closed = false;
  try {
    await harness.firstWindow();
    closed = true;
    await harness.close();
  } finally {
    if (!closed) await harness.close();
  }
  expect((await readdir(userDataDir)).filter((name) => name.startsWith("DIPS"))).toEqual([]);
});
