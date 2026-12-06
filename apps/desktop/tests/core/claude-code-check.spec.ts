import { chmod, mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  type DesktopHarness,
} from "../helpers/electron-app";

interface Fixture {
  readonly bin: string;
  readonly userDataDir: string;
  readonly launch: () => Promise<DesktopHarness>;
}

/** A profile whose PATH holds only `bin`, and later a stand-in `claude` the test writes there. */
async function setUp(name: string): Promise<Fixture> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(`${name}-workspace`);
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }), "utf8");
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  return {
    bin,
    userDataDir,
    launch: () =>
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
      }),
  };
}

async function writeClaude(bin: string, loggedIn: boolean): Promise<void> {
  const path = join(bin, "claude");
  await writeFile(
    path,
    ["#!/bin/sh", `echo '{"loggedIn": ${loggedIn}}'`, loggedIn ? "exit 0" : "exit 1", ""].join(
      "\n",
    ),
  );
  await chmod(path, 0o755);
}

async function openProviders(window: Page) {
  const surface = window.getByTestId("settings-surface");
  if (!(await surface.isVisible())) await window.keyboard.press(desktopShortcut(","));
  await expect(surface).toBeVisible();
  await window.getByRole("button", { name: "Providers", exact: true }).click();
}

async function openExtensionsList(window: Page) {
  const list = window.getByTestId("extensions-list");
  const openButton = window.getByRole("button", { name: "Extensions", exact: true });
  // A restart restores the last open view, so the list may already show.
  await expect(list.or(openButton)).toBeVisible();
  if (!(await list.isVisible())) await openButton.click();
  await expect(list).toBeVisible();
  return list;
}

test("Claude bridge is a built-in with a switch", async () => {
  test.setTimeout(90_000);
  const fixture = await setUp("claude-bridge-switch");
  await writeClaude(fixture.bin, true);
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const list = await openExtensionsList(window);
    const toggle = list.getByRole("switch", { name: "Enable Claude bridge" });
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(list.getByRole("switch", { name: "Enable Claude bridge" })).toHaveCount(1);
  } finally {
    await harness.close();
  }
});

test("a missing claude shows the badge and how to install it", async () => {
  test.setTimeout(90_000);
  const fixture = await setUp("claude-missing");
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const badge = window.getByTestId("claude-code-attention-badge");
    await expect(badge).toBeVisible();
    await badge.click();
    await expect(window.getByTestId("settings-surface")).toBeVisible();
    const notice = window.getByTestId("claude-code-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("not installed");
    await expect(notice).toContainText("https://claude.com/claude-code");
  } finally {
    await harness.close();
  }
});

test("a logged-out claude shows the badge until a check finds it logged in", async () => {
  test.setTimeout(90_000);
  const fixture = await setUp("claude-logged-out");
  await writeClaude(fixture.bin, false);
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(window.getByTestId("claude-code-attention-badge")).toBeVisible();
    await openProviders(window);
    const notice = window.getByTestId("claude-code-notice");
    await expect(notice).toContainText("claude auth login");

    await writeClaude(fixture.bin, true);
    await notice.getByRole("button", { name: "Check again" }).click();
    await expect(window.getByTestId("claude-code-notice")).toHaveCount(0);
    await expect(window.getByTestId("claude-code-attention-badge")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("no Claude Code badge while the bridge is switched off", async () => {
  test.setTimeout(120_000);
  const fixture = await setUp("claude-switched-off");
  let harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(window.getByTestId("claude-code-attention-badge")).toBeVisible();
    const list = await openExtensionsList(window);
    await list.getByRole("switch", { name: "Enable Claude bridge" }).click();
    await expect(window.getByTestId("claude-code-attention-badge")).toHaveCount(0);
  } finally {
    await harness.close();
  }

  harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const list = await openExtensionsList(window);
    await expect(list.getByRole("switch", { name: "Enable Claude bridge" })).not.toBeChecked();
    await window.getByRole("button", { name: "Back to app" }).click();
    await expect(window.locator("aside.sidebar")).toBeVisible();
    await expect(window.getByTestId("claude-code-attention-badge")).toHaveCount(0);
    await openProviders(window);
    await expect(window.getByTestId("claude-code-notice")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
