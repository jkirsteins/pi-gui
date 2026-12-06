import { readFile, writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createNamedThread,
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
  type DesktopHarness,
  type PiAppWindow,
} from "../helpers/electron-app";
import {
  reserveFreePort,
  startOAuthMcpServer,
  type OAuthMcpServer,
} from "../helpers/oauth-mcp-server";
import { runPiMcp } from "../helpers/pi-mcp-cli";
import { startScriptedOpenAiServer, type ScriptedReply } from "../helpers/scripted-openai-server";
import { createStubBrowser, type StubBrowser, type StubBrowserMode } from "../helpers/stub-browser";

interface Fixture {
  readonly agentDir: string;
  readonly workspacePath: string;
  readonly stub: StubBrowser;
  readonly launch: (extraEnv?: Record<string, string>) => Promise<DesktopHarness>;
}

/** An agent directory whose `mcp.json` holds `servers`, and a stub browser for pi's sign-in. */
async function setUp(
  servers: Record<string, unknown>,
  options: { readonly browser?: StubBrowserMode; readonly models?: string } = {},
): Promise<Fixture> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-sign-in-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(join(agentDir, "mcp.json"), JSON.stringify({ mcpServers: servers }));
  const stub = await createStubBrowser(options.browser ?? "approve");
  return {
    agentDir,
    workspacePath,
    stub,
    launch: (extraEnv = {}) =>
      launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: [workspacePath],
        scrubProviderEnv: true,
        testMode: "background",
        envOverrides: { ...stub.env, ...extraEnv },
      }),
  };
}

function row(window: Page, name: string): Locator {
  return window
    .getByTestId("settings-surface")
    .locator(`[data-testid="mcp-server-row"][data-server-name="${name}"]`);
}

async function openMcpSettings(window: Page) {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "MCP servers", exact: true }).click();
  await expect(window.locator(".view-header__title")).toHaveText("MCP servers");
}

async function backToApp(window: Page) {
  await window.getByRole("button", { name: "Back to app" }).click();
  await expect(window.getByTestId("settings-surface")).toHaveCount(0);
}

function badge(window: Page): Locator {
  return window.getByTestId("mcp-attention-badge");
}

/** The access token pi stored for a server in `mcp-auth.json`, if it holds one. */
async function storedAccessToken(agentDir: string, name: string): Promise<string | undefined> {
  let stored: Record<string, { tokens?: { access_token?: string } }>;
  try {
    stored = JSON.parse(await readFile(join(agentDir, "mcp-auth.json"), "utf8")) as typeof stored;
  } catch {
    return undefined;
  }
  const entry = Object.entries(stored).find(([key]) => key.startsWith(`mcp__${name}|`));
  return entry?.[1].tokens?.access_token;
}

function portAccepts(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

async function signedInBeforeLaunch(fixture: Fixture, name: string) {
  const result = await runPiMcp(["login", name, "--timeout", "30"], {
    agentDir: fixture.agentDir,
    cwd: fixture.workspacePath,
    env: fixture.stub.env,
  });
  expect(result.exitCode, result.stderr).toBe(0);
}

test("settings shows connected, needs sign-in and failed servers", async () => {
  test.setTimeout(90_000);
  const open = await startOAuthMcpServer({ requireSignIn: false });
  const oauth = await startOAuthMcpServer();
  const deadPort = await reserveFreePort();
  const fixture = await setUp({
    open: { url: open.url },
    oauth: { url: oauth.url },
    down: { url: `http://127.0.0.1:${deadPort}/mcp` },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);

    const piList = await runPiMcp(["list", "--json"], {
      agentDir: fixture.agentDir,
      cwd: fixture.workspacePath,
    });
    const piError = (
      JSON.parse(piList.stdout) as { servers: { name: string; error?: string }[] }
    ).servers.find((server) => server.name === "down")?.error;
    expect(piError).toBeTruthy();

    const connected = row(window, "open").getByTestId("mcp-server-state");
    await expect(connected).toHaveAttribute("data-state", "connected");
    await expect(connected).toContainText("1 tool");
    await expect(row(window, "open").getByRole("button", { name: "Sign in" })).toHaveCount(0);

    const needsSignIn = row(window, "oauth").getByTestId("mcp-server-state");
    await expect(needsSignIn).toHaveAttribute("data-state", "needs-auth");
    await expect(needsSignIn).toContainText("Needs sign-in");
    await expect(row(window, "oauth").getByRole("button", { name: "Sign in" })).toBeVisible();

    const failed = row(window, "down").getByTestId("mcp-server-state");
    await expect(failed).toHaveAttribute("data-state", "failed");
    await expect(row(window, "down").getByTestId("mcp-server-error")).toHaveText(piError!);
    await expect(row(window, "down").getByRole("button", { name: "Sign in" })).toHaveCount(0);
  } finally {
    await harness.close();
    await Promise.all([open.close(), oauth.close()]);
  }
});

test("check again shows a server that came up as connected", async () => {
  test.setTimeout(90_000);
  const port = await reserveFreePort();
  const fixture = await setUp({ late: { url: `http://127.0.0.1:${port}/mcp` } });
  const harness = await fixture.launch();
  let late: OAuthMcpServer | undefined;
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const state = row(window, "late").getByTestId("mcp-server-state");
    await expect(state).toHaveAttribute("data-state", "failed");

    late = await startOAuthMcpServer({ port, requireSignIn: false });
    await window.getByRole("button", { name: "Check again" }).click();
    await expect(state).toHaveAttribute("data-state", "connected");
    await expect(state).toContainText("1 tool");
    await expect(row(window, "late").getByTestId("mcp-server-error")).toHaveCount(0);
  } finally {
    await harness.close();
    await late?.close();
  }
});

test("sidebar badge counts servers that need attention and opens MCP settings", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const deadPort = await reserveFreePort();
  const fixture = await setUp({
    oauth: { url: oauth.url },
    down: { url: `http://127.0.0.1:${deadPort}/mcp` },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(badge(window)).toHaveText("2 MCP servers need attention");
    await badge(window).click();
    await expect(window.getByTestId("settings-surface")).toBeVisible();
    await expect(window.locator(".view-header__title")).toHaveText("MCP servers");
    await expect(row(window, "oauth")).toBeVisible();
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("sidebar badge is hidden when every server is connected", async () => {
  test.setTimeout(90_000);
  const open = await startOAuthMcpServer({ requireSignIn: false });
  const fixture = await setUp({ open: { url: open.url } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    await expect(row(window, "open").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );
    await backToApp(window);
    await expect(window.locator("aside.sidebar")).toBeVisible();
    await expect(badge(window)).toHaveCount(0);
  } finally {
    await harness.close();
    await open.close();
  }
});

test("a sign-in done outside the app shows up when the window gains focus", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  // The 30 s limit between reads on focus is lifted so the test need not wait it out.
  const harness = await fixture.launch({ PI_APP_MCP_STALE_AFTER_MS: "0" });
  try {
    const window = await harness.firstWindow();
    await expect(badge(window)).toHaveText("1 MCP server needs attention");

    await signedInBeforeLaunch(fixture, "oauth");
    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      for (const win of BrowserWindow.getAllWindows()) win.emit("focus");
    });
    await expect(badge(window)).toHaveCount(0);
    await openMcpSettings(window);
    await expect(row(window, "oauth").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("signing in from settings connects the server and stores the credentials", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
    await openMcpSettings(window);
    expect(await storedAccessToken(fixture.agentDir, "oauth")).toBeUndefined();

    await row(window, "oauth").getByRole("button", { name: "Sign in" }).click();
    const state = row(window, "oauth").getByTestId("mcp-server-state");
    await expect(state).toHaveAttribute("data-state", "connected");
    await expect(state).toContainText("1 tool");
    expect(await storedAccessToken(fixture.agentDir, "oauth")).toBeTruthy();
    expect(oauth.tokensIssued()).toBe(1);
    const opened = await fixture.stub.openedUrls();
    expect(opened).toHaveLength(1);
    expect(opened[0]).toContain(new URL(oauth.url).origin);
    await expect(row(window, "oauth").getByRole("button", { name: "Sign out" })).toBeVisible();
    await backToApp(window);
    await expect(window.locator("aside.sidebar")).toBeVisible();
    await expect(badge(window)).toHaveCount(0);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("cancelling a sign-in leaves the server needing sign-in", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } }, { browser: "never" });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const oauthRow = row(window, "oauth");
    await expect(oauthRow.getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "needs-auth",
    );

    await oauthRow.getByRole("button", { name: "Sign in" }).click();
    await expect(oauthRow.getByTestId("mcp-sign-in-waiting")).toBeVisible();
    await expect.poll(() => fixture.stub.openedUrls()).toHaveLength(1);
    const [authorizeUrl] = await fixture.stub.openedUrls();
    await expect(oauthRow.getByTestId("mcp-sign-in-link")).toHaveText(authorizeUrl!);
    await expect(oauthRow.getByRole("button", { name: "Copy link" })).toBeVisible();
    const callbackPort = Number(
      new URL(new URL(authorizeUrl!).searchParams.get("redirect_uri")!).port,
    );
    expect(await portAccepts(callbackPort)).toBe(true);

    await oauthRow.getByRole("button", { name: "Cancel" }).click();
    await expect(oauthRow.getByTestId("mcp-sign-in-waiting")).toHaveCount(0);
    await expect(oauthRow.getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "needs-auth",
    );
    await expect(oauthRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(oauthRow.getByTestId("mcp-server-error")).toHaveCount(0);
    await expect.poll(() => portAccepts(callbackPort)).toBe(false);
    expect(await storedAccessToken(fixture.agentDir, "oauth")).toBeUndefined();
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("a denied sign-in shows the error on the server row", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  oauth.setAuthorizeMode("deny");
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const oauthRow = row(window, "oauth");
    await oauthRow.getByRole("button", { name: "Sign in" }).click();
    await expect(oauthRow.getByTestId("mcp-server-error")).toContainText(
      'Sign-in to MCP server "oauth" failed: The user denied access',
    );
    await expect(oauthRow.getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "needs-auth",
    );
    await expect(oauthRow.getByTestId("mcp-sign-in-waiting")).toHaveCount(0);
    await expect(oauthRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(await storedAccessToken(fixture.agentDir, "oauth")).toBeUndefined();
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("signing out removes the credentials and the server needs sign-in again", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  await signedInBeforeLaunch(fixture, "oauth");
  expect(await storedAccessToken(fixture.agentDir, "oauth")).toBeTruthy();
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const oauthRow = row(window, "oauth");
    await expect(oauthRow.getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );

    await oauthRow.getByRole("button", { name: "Sign out" }).click();
    await expect(oauthRow.getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "needs-auth",
    );
    expect(await storedAccessToken(fixture.agentDir, "oauth")).toBeUndefined();
    await expect(oauthRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    await backToApp(window);
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("a thread opened before sign-in calls the server tool on its next turn", async () => {
  test.setTimeout(120_000);
  const oauth = await startOAuthMcpServer({ toolName: "echo" });
  const toolCallsIssued: string[] = [];
  const model = await startScriptedOpenAiServer((request): ScriptedReply => {
    const tool = request.toolNames.find((name) => name === "mcp__srv__echo");
    if (!tool && !request.toolNames.includes("tool_search")) return { text: "Thread title" };
    const last = request.messages[request.messages.length - 1];
    if (last?.role === "tool" && last.content.includes("echo-result-from-server")) {
      return { text: "The server answered echo-result-from-server." };
    }
    if (tool) {
      toolCallsIssued.push(tool);
      return { tool, args: { text: "hi" } };
    }
    if (last?.role === "tool") return { text: `No echo tool was found: ${last.content}` };
    toolCallsIssued.push("tool_search");
    return { tool: "tool_search", args: { query: "echo" } };
  });
  const fixture = await setUp({ srv: { url: oauth.url, exposure: "deferred" } });
  await writeFile(
    join(fixture.agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      enabledModels: ["scripted-test/scripted"],
    }),
  );
  await writeFile(
    join(fixture.agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl: model.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted" }],
        },
      },
    }),
  );
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Open before sign-in");
    await expect(badge(window)).toHaveText("1 MCP server needs attention");

    await openMcpSettings(window);
    await row(window, "srv").getByRole("button", { name: "Sign in" }).click();
    await expect(row(window, "srv").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );
    expect(oauth.toolCalls).toHaveLength(0);

    await backToApp(window);
    await expect(badge(window)).toHaveCount(0);
    await window.getByRole("button", { name: "Open before sign-in" }).first().click();
    await window.getByTestId("composer").fill("Use the echo tool");
    await window.getByTestId("composer").press("Enter");
    await expect(window.getByTestId("transcript")).toContainText(
      "The server answered echo-result-from-server.",
    );
    expect(oauth.toolCalls).toEqual([{ name: "echo", arguments: { text: "hi" } }]);
    // The server is deferred: its tool is not listed to the model until tool_search loads it.
    expect(toolCallsIssued).toEqual(["tool_search", "mcp__srv__echo"]);
    const askedIndex = model.requests.findIndex((request) =>
      request.messages.some((message) => message.content === "Use the echo tool"),
    );
    expect(askedIndex).toBeGreaterThanOrEqual(0);
    expect(model.requests[askedIndex]?.toolNames).toContain("tool_search");
    expect(model.requests[askedIndex]?.toolNames).not.toContain("mcp__srv__echo");
    expect(
      model.requests.slice(askedIndex + 1).some((r) => r.toolNames.includes("mcp__srv__echo")),
    ).toBe(true);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("a sign-in made in one folder shows in every other folder", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const otherPath = await makeWorkspace("mcp-sign-in-other-folder");
  const userDataDir = join(fixture.agentDir, "..");
  const harness = await launchDesktop(userDataDir, {
    agentDir: fixture.agentDir,
    initialWorkspaces: [fixture.workspacePath, otherPath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: fixture.stub.env,
  });
  try {
    const window = await harness.firstWindow();
    const folderA = await waitForWorkspaceByPath(window, fixture.workspacePath);
    const folderB = await waitForWorkspaceByPath(window, otherPath);
    const selectFolder = (id: string) =>
      window.evaluate(
        (target) => (globalThis.window as PiAppWindow).piApp?.selectWorkspace(target),
        id,
      );

    await selectFolder(folderB.id);
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
    await selectFolder(folderA.id);
    await expect(badge(window)).toHaveText("1 MCP server needs attention");

    await openMcpSettings(window);
    await row(window, "oauth").getByRole("button", { name: "Sign in" }).click();
    await expect(row(window, "oauth").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );
    await backToApp(window);

    await selectFolder(folderB.id);
    await expect
      .poll(async () =>
        window.evaluate(
          async (id) =>
            (await (globalThis.window as PiAppWindow).piApp?.getMcpStatus(id))?.servers?.[0]?.state,
          folderB.id,
        ),
      )
      .toBe("connected");
    await expect(badge(window)).toHaveCount(0);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

/** Two folders that share one global OAuth server, both read once; folder A is selected. */
async function twoFoldersRead(oauth: OAuthMcpServer) {
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const otherPath = await makeWorkspace("mcp-sign-in-other-folder");
  const harness = await launchDesktop(join(fixture.agentDir, ".."), {
    agentDir: fixture.agentDir,
    initialWorkspaces: [fixture.workspacePath, otherPath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: fixture.stub.env,
  });
  const window = await harness.firstWindow();
  const folderA = await waitForWorkspaceByPath(window, fixture.workspacePath);
  const folderB = await waitForWorkspaceByPath(window, otherPath);
  const selectFolder = (id: string) =>
    window.evaluate(
      (target) => (globalThis.window as PiAppWindow).piApp?.selectWorkspace(target),
      id,
    );
  const stateIn = (id: string) =>
    window.evaluate(
      async (target) =>
        (await (globalThis.window as PiAppWindow).piApp?.getMcpStatus(target))?.servers?.[0]?.state,
      id,
    );
  await selectFolder(folderB.id);
  await expect(badge(window)).toHaveText("1 MCP server needs attention");
  await selectFolder(folderA.id);
  await expect(badge(window)).toHaveText("1 MCP server needs attention");
  return { fixture, harness, window, folderA, folderB, selectFolder, stateIn };
}

test("a sign-in done outside the app shows when switching to a folder read moments ago", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const { fixture, harness, window, folderB, selectFolder, stateIn } = await twoFoldersRead(oauth);
  try {
    const signedInAt = Date.now();
    await signedInBeforeLaunch(fixture, "oauth");
    await selectFolder(folderB.id);
    await expect.poll(() => stateIn(folderB.id)).toBe("connected");
    await expect(badge(window)).toHaveCount(0);
    expect(Date.now() - signedInAt).toBeLessThan(30_000);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("switching folders reads the folder that is shown every time", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const { harness, window, folderA, folderB, selectFolder } = await twoFoldersRead(oauth);
  try {
    const settled = (id: string) =>
      expect
        .poll(() =>
          window.evaluate(
            async (target) =>
              (await (globalThis.window as PiAppWindow).piApp?.getMcpStatus(target))?.checking,
            id,
          ),
        )
        .toBe(false);
    await settled(folderA.id);
    let reads = oauth.mcpRequests();
    for (const folder of [folderB, folderA, folderB]) {
      await selectFolder(folder.id);
      await expect.poll(() => oauth.mcpRequests()).toBeGreaterThan(reads);
      await settled(folder.id);
      reads = oauth.mcpRequests();
    }
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("going back to the app on the same folder starts no new read", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
    await openMcpSettings(window);
    await expect(row(window, "oauth").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "needs-auth",
    );
    const before = oauth.mcpRequests();
    await backToApp(window);
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
    // A read would reach the server within milliseconds of the sidebar mounting; this bounds the wait.
    await window.waitForTimeout(1_500);
    expect(oauth.mcpRequests()).toBe(before);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("with the sidebar collapsed, switching folders reads the folder shown in settings", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const { fixture, harness, window, folderB, selectFolder } = await twoFoldersRead(oauth);
  try {
    await window.evaluate(() =>
      (globalThis.window as PiAppWindow).piApp?.setSidebarCollapsed(true),
    );
    await expect(window.locator("aside.sidebar")).toHaveCount(0);
    const signedInAt = Date.now();
    await signedInBeforeLaunch(fixture, "oauth");
    await selectFolder(folderB.id);
    await openMcpSettings(window);
    await expect(row(window, "oauth").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );
    expect(Date.now() - signedInAt).toBeLessThan(30_000);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("opening settings on the folder the sidebar already showed starts no new read", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
    const before = oauth.mcpRequests();
    await openMcpSettings(window);
    await expect(row(window, "oauth").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "needs-auth",
    );
    // A read would reach the server within milliseconds of Settings mounting; this bounds the wait.
    await window.waitForTimeout(1_500);
    expect(oauth.mcpRequests()).toBe(before);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("the sidebar badge styles leave every icon button as it was", async () => {
  test.setTimeout(60_000);
  const open = await startOAuthMcpServer({ requireSignIn: false });
  const fixture = await setUp({ open: { url: open.url } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const openFolder = window.getByRole("button", { name: "Open folder" });
    await expect(openFolder).toBeVisible();
    const style = await openFolder.evaluate((element) => {
      const computed = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        padding: computed.padding,
        borderTopWidth: computed.borderTopWidth,
        borderTopStyle: computed.borderTopStyle,
      };
    });
    expect(style).toEqual({
      width: 28,
      height: 28,
      padding: "1px 6px",
      borderTopWidth: "1px",
      borderTopStyle: "solid",
    });
  } finally {
    await harness.close();
    await open.close();
  }
});
