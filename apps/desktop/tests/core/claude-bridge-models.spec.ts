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
  const reportLogin = (loggedIn: boolean) =>
    writeFile(claude, `#!/bin/sh\necho '{"loggedIn": ${loggedIn}}'\nexit 0\n`);
  await reportLogin(true);
  await chmod(claude, 0o755);
  const launch = () =>
    launchDesktop(userDataDir, {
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
  let harness = await launch();
  try {
    let window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await openNewThread(window);
    const badge = () => window.locator(".new-thread__hint .model-selector__badge").first();
    const dropdown = () => window.locator(".new-thread__hint .model-selector__dropdown").first();
    const planGroup = () =>
      dropdown().locator("> div", {
        has: window.getByText("Anthropic - Plan", { exact: true }),
      });
    await badge().click();
    await expect(planGroup().getByRole("button", { name: /Opus 5\.6/ })).toBeVisible();
    await expect(planGroup().getByRole("button", { name: /Sonnet 5\.6/ })).toBeVisible();
    await planGroup()
      .getByRole("button", { name: /Opus 5\.6/ })
      .click();
    await expect(badge()).toHaveText("Anthropic - Opus 5.6 - Plan");

    await harness.close();
    await reportLogin(false);
    harness = await launch();
    window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await openNewThread(window);
    // The login check runs after the window opens.
    await expect(badge()).toHaveText("No models available", { timeout: 30_000 });
    await badge().click();
    await expect(dropdown()).toBeVisible();
    await expect(dropdown()).not.toContainText("Anthropic - Plan");
  } finally {
    await harness.close();
  }
});
