import { constants } from "node:fs";
import { execFile } from "node:child_process";
import { access, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import {
  desktopShortcut,
  launchPackagedDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
} from "../helpers/electron-app";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";

// Only system directories: no Homebrew or npm-global one, where a separately installed `pi` lives.
const SYSTEM_PATH = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(delimiter);

async function commandOnPath(command: string, path: string): Promise<boolean> {
  for (const directory of path.split(delimiter)) {
    try {
      await access(join(directory, command), constants.X_OK);
      return true;
    } catch {
      // Not in this directory.
    }
  }
  return false;
}

test("packaged app reads MCP server state through its bundled pi", async () => {
  test.setTimeout(120_000);
  expect(await commandOnPath("pi", SYSTEM_PATH)).toBe(false);

  const userDataDir = await makeUserDataDir("pi-gui-packaged-mcp-");
  const workspacePath = await makeWorkspace("packaged-mcp-status");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const server = await startOAuthMcpServer();
  await writeFile(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { oauth: { url: server.url } } }),
  );
  const harness = await launchPackagedDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PATH: SYSTEM_PATH, PI_APP_TEST_EXACT_PATH: "1" },
  });

  try {
    const window = await harness.firstWindow();
    await expect(window.getByTestId("mcp-attention-badge")).toHaveText(
      "1 MCP server needs attention",
    );

    await window.keyboard.press(desktopShortcut(","));
    await window.getByRole("button", { name: "MCP servers", exact: true }).click();
    const row = window
      .getByTestId("settings-surface")
      .locator('[data-testid="mcp-server-row"][data-server-name="oauth"]');
    await expect(row.getByTestId("mcp-server-state")).toHaveAttribute("data-state", "needs-auth");
    await expect(row.getByRole("button", { name: "Sign in" })).toBeVisible();
  } finally {
    await harness.close();
    await server.close();
  }
});

test("packaged app connects the bundled chrome devtools server", async () => {
  test.setTimeout(180_000);
  for (const command of ["node", "npm", "npx"]) {
    expect(await commandOnPath(command, SYSTEM_PATH), command).toBe(false);
  }

  const userDataDir = await makeUserDataDir("pi-gui-packaged-chrome-devtools-");
  const workspacePath = await makeWorkspace("packaged-chrome-devtools");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const harness = await launchPackagedDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: {
      PATH: SYSTEM_PATH,
      PI_APP_TEST_EXACT_PATH: "1",
      PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify({ "chrome-devtools": true }),
    },
  });

  try {
    const window = await harness.firstWindow();
    await window.keyboard.press(desktopShortcut(","));
    await window.getByRole("button", { name: "MCP servers", exact: true }).click();
    const row = window
      .getByTestId("settings-surface")
      .locator('[data-testid="mcp-server-row"][data-server-name="chrome-devtools"]');
    await expect(row.getByTestId("mcp-server-bundled")).toBeVisible();
    const state = row.getByTestId("mcp-server-state");
    await expect(state).toHaveAttribute("data-state", "connected", { timeout: 60_000 });
    await expect(state).toHaveText(/^Connected, \d+ tools$/);

    // The answer came from the packaged hub: its utility process runs, and it saved the server's
    // answers, which only the hub writes.
    const hub = await harness.electronApp.evaluate(() =>
      (
        globalThis as unknown as { __PI_APP_TEST_HOOKS: { mcpHub(): { pid?: number } } }
      ).__PI_APP_TEST_HOOKS.mcpHub(),
    );
    expect(hub.pid).toBeDefined();
    const { stdout } = await promisify(execFile)("ps", ["-o", "command=", "-p", String(hub.pid)]);
    expect(stdout).toContain("--type=utility");
    expect(stdout).toContain("pi-gui.app/Contents/Frameworks/pi-gui Helper.app");
    const saved = JSON.parse(
      await readFile(join(userDataDir, "mcp-hub", "servers.json"), "utf8"),
    ) as Record<string, { tools: unknown[] }>;
    expect(saved["chrome-devtools"]?.tools.length).toBeGreaterThan(0);
  } finally {
    await harness.close();
  }
});
