import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createNamedThread,
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  type DesktopHarness,
} from "../helpers/electron-app";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedOpenAiServer,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";
import { createStubBrowser, type StubBrowser, type StubBrowserMode } from "../helpers/stub-browser";

interface Fixture {
  readonly agentDir: string;
  readonly userDataDir: string;
  readonly workspacePath: string;
  readonly stub: StubBrowser;
  readonly launch: (extraEnv?: Record<string, string>) => Promise<DesktopHarness>;
}

interface SetUpOptions {
  /** `PI_APP_TEST_BUNDLED_MCP_SERVERS`: name -> config, or `true` for the real entry. */
  readonly bundled: Record<string, unknown>;
  /** The global `mcp.json` servers; no `mcp.json` is written when omitted. */
  readonly mcpJson?: Record<string, unknown>;
  readonly browser?: StubBrowserMode;
  /** A scripted model the threads use. */
  readonly model?: ScriptedOpenAiServer;
}

/** An agent directory, a folder, and the bundled servers the app is started with. */
async function setUp(options: SetUpOptions): Promise<Fixture> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("bundled-mcp-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  if (options.mcpJson) {
    await writeFile(join(agentDir, "mcp.json"), JSON.stringify({ mcpServers: options.mcpJson }));
  }
  if (options.model) {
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
            baseUrl: options.model.baseUrl,
            api: "openai-completions",
            apiKey: "unused",
            models: [{ id: "scripted" }],
          },
        },
      }),
    );
  }
  const stub = await createStubBrowser(options.browser ?? "approve");
  return {
    agentDir,
    userDataDir,
    workspacePath,
    stub,
    launch: (extraEnv = {}) =>
      launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: [workspacePath],
        scrubProviderEnv: true,
        testMode: "background",
        envOverrides: {
          ...stub.env,
          PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify(options.bundled),
          ...extraEnv,
        },
      }),
  };
}

/**
 * A model that, asked `prompt`, finds `tool` with `tool_search` and calls it with `args` once
 * loaded, then answers with the tool's result. Other requests (the thread title) get plain text.
 */
function searchThenCall(
  prompt: string,
  query: string,
  tool: string,
  args: Record<string, unknown>,
): (request: ScriptedChatRequest) => ScriptedReply {
  return (request) => {
    if (!request.messages.some((message) => message.content === prompt)) {
      return { text: "Thread title" };
    }
    const last = request.messages[request.messages.length - 1];
    if (last?.role === "tool" && request.messages.at(-2)?.role === "assistant") {
      const searched = request.messages.filter((message) => message.role === "tool").length === 1;
      if (searched && request.toolNames.includes(tool)) return { tool, args };
      if (searched) return { text: `Search found no ${tool}: ${last.content}` };
      return { text: `Tool answered: ${last.content}` };
    }
    return { tool: "tool_search", args: { query } };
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

async function send(window: Page, text: string) {
  await window.getByTestId("composer").fill(text);
  await window.getByTestId("composer").press("Enter");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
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

test("a thread calls a bundled server tool without an mcp.json", async () => {
  test.setTimeout(120_000);
  const server = await startOAuthMcpServer({ requireSignIn: false, toolName: "echo" });
  const prompt = "Use the bundled echo tool";
  const model = await startScriptedOpenAiServer(
    searchThenCall(prompt, "echo", "mcp__bundledsrv__echo", { text: "hi" }),
  );
  const fixture = await setUp({ bundled: { bundledsrv: { url: server.url } }, model });
  expect(await exists(join(fixture.agentDir, "mcp.json"))).toBe(false);
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Bundled tool thread");
    await send(window, prompt);
    await expect(window.getByTestId("transcript")).toContainText(
      "Tool answered: echo-result-from-server",
    );
    expect(server.toolCalls).toEqual([{ name: "echo", arguments: { text: "hi" } }]);
    // Deferred: the tool is declared to the model only after tool_search loaded it.
    const asked = model.requests.find((request) =>
      request.messages.some((message) => message.content === prompt),
    );
    expect(asked?.toolNames).toContain("tool_search");
    expect(asked?.toolNames).not.toContain("mcp__bundledsrv__echo");
  } finally {
    await harness.close();
    await Promise.all([server.close(), model.close()]);
  }
});

test("an mcp.json server with a bundled server's name replaces it", async () => {
  test.setTimeout(120_000);
  const bundled = await startOAuthMcpServer({ requireSignIn: false, toolName: "echo" });
  const configured = await startOAuthMcpServer({ requireSignIn: false, toolName: "echo" });
  const prompt = "Use the vercel echo tool";
  const model = await startScriptedOpenAiServer(
    searchThenCall(prompt, "echo", "mcp__vercel__echo", { text: "hi" }),
  );
  const fixture = await setUp({
    bundled: { vercel: { url: bundled.url } },
    mcpJson: { vercel: { url: configured.url, exposure: "deferred" } },
    model,
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    await expect(row(window, "vercel")).toHaveCount(1);
    await expect(row(window, "vercel").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );
    await expect(row(window, "vercel").getByTestId("mcp-server-bundled")).toHaveCount(0);
    await backToApp(window);

    await createNamedThread(window, "Overridden bundled thread");
    await send(window, prompt);
    await expect(window.getByTestId("transcript")).toContainText(
      "Tool answered: echo-result-from-server",
    );
    expect(configured.toolCalls).toEqual([{ name: "echo", arguments: { text: "hi" } }]);
    expect(bundled.mcpRequests()).toBe(0);
  } finally {
    await harness.close();
    await Promise.all([bundled.close(), configured.close(), model.close()]);
  }
});

test("a bundled server that needs sign-in shows in settings and the badge", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ bundled: { bundledauth: { url: oauth.url } } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
    await badge(window).click();
    await expect(window.locator(".view-header__title")).toHaveText("MCP servers");
    const bundledRow = row(window, "bundledauth");
    await expect(bundledRow).toHaveCount(1);
    await expect(bundledRow.getByTestId("mcp-server-bundled")).toHaveText("Bundled");
    const state = bundledRow.getByTestId("mcp-server-state");
    await expect(state).toHaveAttribute("data-state", "needs-auth");
    await expect(state).toContainText("Needs sign-in");
    await expect(bundledRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(window.getByTestId("mcp-servers-empty")).toHaveCount(0);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("signing in to a bundled server connects it and stores the credentials", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ bundled: { bundledauth: { url: oauth.url } } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
    await openMcpSettings(window);
    expect(await storedAccessToken(fixture.agentDir, "bundledauth")).toBeUndefined();

    const bundledRow = row(window, "bundledauth");
    await bundledRow.getByRole("button", { name: "Sign in" }).click();
    const state = bundledRow.getByTestId("mcp-server-state");
    await expect(state).toHaveAttribute("data-state", "connected", { timeout: 30_000 });
    await expect(state).toContainText("1 tool");
    expect(await storedAccessToken(fixture.agentDir, "bundledauth")).toBeTruthy();
    expect(oauth.tokensIssued()).toBe(1);
    const opened = await fixture.stub.openedUrls();
    expect(opened).toHaveLength(1);
    expect(opened[0]).toContain(new URL(oauth.url).origin);
    await expect(bundledRow.getByRole("button", { name: "Sign out" })).toBeVisible();
    await backToApp(window);
    await expect(window.locator("aside.sidebar")).toBeVisible();
    await expect(badge(window)).toHaveCount(0);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("signing out of a bundled server removes its credentials", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ bundled: { bundledauth: { url: oauth.url } } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const bundledRow = row(window, "bundledauth");
    const state = bundledRow.getByTestId("mcp-server-state");
    await bundledRow.getByRole("button", { name: "Sign in" }).click();
    await expect(state).toHaveAttribute("data-state", "connected", { timeout: 30_000 });
    expect(await storedAccessToken(fixture.agentDir, "bundledauth")).toBeTruthy();

    await bundledRow.getByRole("button", { name: "Sign out" }).click();
    await expect(state).toHaveAttribute("data-state", "needs-auth");
    expect(await storedAccessToken(fixture.agentDir, "bundledauth")).toBeUndefined();
    await expect(bundledRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    await backToApp(window);
    await expect(badge(window)).toHaveText("1 MCP server needs attention");
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("a bundled server renews an expired access token without a new sign-in", async () => {
  test.setTimeout(120_000);
  const oauth = await startOAuthMcpServer({
    toolName: "echo",
    refreshTokenScope: "offline_access",
  });
  const prompt = "Use the renewing echo tool";
  const model = await startScriptedOpenAiServer(
    searchThenCall(prompt, "echo", "mcp__renewing__echo", { text: "hi" }),
  );
  const fixture = await setUp({
    bundled: { renewing: { url: oauth.url, oauth: { scope: "openid offline_access" } } },
    model,
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const renewingRow = row(window, "renewing");
    const state = renewingRow.getByTestId("mcp-server-state");
    await renewingRow.getByRole("button", { name: "Sign in" }).click();
    await expect(state).toHaveAttribute("data-state", "connected", { timeout: 30_000 });
    expect(oauth.authorizeScopes()).toEqual(["openid offline_access"]);
    const signedInToken = await storedAccessToken(fixture.agentDir, "renewing");
    expect(signedInToken).toBeTruthy();
    expect(oauth.refreshRequests()).toBe(0);

    oauth.expireAccessTokens();
    await backToApp(window);
    await createNamedThread(window, "Renewing thread");
    await send(window, prompt);
    await expect(window.getByTestId("transcript")).toContainText(
      "Tool answered: echo-result-from-server",
      { timeout: 30_000 },
    );
    expect(oauth.toolCalls).toEqual([{ name: "echo", arguments: { text: "hi" } }]);
    expect(oauth.refreshRequests()).toBeGreaterThanOrEqual(1);
    expect(await storedAccessToken(fixture.agentDir, "renewing")).not.toBe(signedInToken);
    expect(await fixture.stub.openedUrls()).toHaveLength(1);

    await openMcpSettings(window);
    await window.getByRole("button", { name: "Check again" }).click();
    await expect(state).toHaveAttribute("data-state", "connected");
    await expect(state).toContainText("1 tool");
    expect(await fixture.stub.openedUrls()).toHaveLength(1);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});
