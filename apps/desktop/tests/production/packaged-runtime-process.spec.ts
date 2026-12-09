import { writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  launchPackagedDesktop,
  makeUserDataDir,
  makeWorkspace,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

test("The packaged app runs pi in a runtime process", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir("pi-gui-packaged-runtime-");
  const workspacePath = await makeWorkspace("packaged-runtime");
  const model = await startScriptedOpenAiServer((request) => {
    const last = request.messages.at(-1)?.content ?? "";
    return { text: last === "say hello" ? "said: hello" : "Thread title" };
  });
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  await writeFile(join(agentDir, "mcp.json"), JSON.stringify({ mcpServers: {} }), "utf8");
  const harness = await launchPackagedDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Packaged runtime thread");
    await window.getByTestId("composer").fill("say hello");
    await window.getByTestId("send").click();
    await expect(
      window
        .locator(".timeline-item--assistant .message__content")
        .filter({ hasText: "said: hello" }),
    ).toBeVisible();

    const info = await harness.electronApp.evaluate(() => {
      const hooks = (
        globalThis as {
          __PI_APP_TEST_HOOKS?: {
            runtimeProcesses(): { kind: string; pid: number; sessionKeys: string[] }[];
            runtimeEntry(): string;
          };
        }
      ).__PI_APP_TEST_HOOKS;
      return {
        mainPid: process.pid,
        entry: hooks?.runtimeEntry() ?? "",
        family: hooks?.runtimeProcesses().filter((entry) => entry.kind === "family") ?? [],
      };
    });
    expect(info.family.length).toBeGreaterThan(0);
    expect(info.family[0]!.pid).not.toBe(info.mainPid);
    expect(info.entry).toContain(`app.asar${sep}`);
  } finally {
    await harness.close();
    await model.close();
  }
});
