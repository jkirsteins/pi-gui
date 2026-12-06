import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  getDesktopState,
  launchPackagedDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const driverPackage = JSON.parse(
  readFileSync(join(__dirname, "../../../../packages/pi-sdk-driver/package.json"), "utf8"),
) as { dependencies: Record<string, string> };

test("The packaged app carries the pinned Claude bridge without the native binary", async () => {
  test.setTimeout(120_000);
  const pinned = driverPackage.dependencies["pi-claude-bridge"];
  expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);

  const userDataDir = await makeUserDataDir("pi-gui-packaged-claude-bridge-");
  const workspacePath = await makeWorkspace("packaged-claude-bridge");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }), "utf8");
  const harness = await launchPackagedDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PI_APP_TEST_CLAUDE_BRIDGE: "1" },
  });

  try {
    const packaged = await harness.electronApp.evaluate(({ app }) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = process.mainModule!.require("node:fs") as typeof import("node:fs");
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const path = process.mainModule!.require("node:path") as typeof import("node:path");
      const modules = path.join(app.getAppPath(), "node_modules");
      const bridge = JSON.parse(
        fs.readFileSync(path.join(modules, "pi-claude-bridge", "package.json"), "utf8"),
      ) as { version: string };
      const platformPackages = fs
        .readdirSync(path.join(modules, "@anthropic-ai"))
        .filter((name) => name.startsWith("claude-agent-sdk-"));
      return { version: bridge.version, platformPackages };
    });
    expect(packaged.version).toBe(pinned);
    expect(packaged.platformPackages).toEqual([]);

    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        const workspace = state.workspaces.find((entry) => entry.path === workspacePath);
        const runtime = workspace ? state.runtimeByWorkspace[workspace.id] : undefined;
        return (runtime?.models ?? []).filter((model) => model.providerId === "claude-bridge")
          .length;
      })
      .toBeGreaterThan(0);
  } finally {
    await harness.close();
  }
});
