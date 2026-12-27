import { chmod, mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  seedAgentDir,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

test("the composer offers Opus 5.6 and Sonnet 5.6 on the Claude bridge", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("claude-bridge-models-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, {
    enabledModels: ["claude-bridge/claude-opus-5-6", "claude-bridge/claude-sonnet-5-6"],
  });
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  const claude = join(bin, "claude");
  await writeFile(claude, `#!/bin/sh\necho '{"loggedIn": true}'\nexit 0\n`);
  await chmod(claude, 0o755);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: {
      PATH: `${bin}${delimiter}/usr/bin${delimiter}/bin`,
      PI_APP_TEST_EXACT_PATH: "1",
      PI_APP_TEST_CLAUDE_BRIDGE: "1",
    },
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await openNewThread(window);
    const scope = window.locator(".new-thread__hint").first();
    await scope.locator(".model-selector__badge").first().click();
    const dropdown = scope.locator(".model-selector__dropdown").first();
    await expect(dropdown).toBeVisible();
    await expect(dropdown).toContainText("Claude Opus 5.6");
    await expect(dropdown).toContainText("Claude Sonnet 5.6");
    await dropdown.getByRole("button", { name: /Claude Opus 5\.6/ }).click();
    await expect(
      window.getByRole("button", { name: "claude-bridge:claude-opus-5-6" }).first(),
    ).toBeVisible();
  } finally {
    await harness.close();
  }
});
