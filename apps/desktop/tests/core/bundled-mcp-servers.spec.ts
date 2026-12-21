import { execFile } from "node:child_process";
import { access, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createNamedThread,
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  type DesktopHarness,
  getDesktopState,
  waitForTimelineLayout,
  type PiAppWindow,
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
    const asked = lastUserIndex(request);
    if (request.messages[asked]?.content !== prompt) return { text: "Thread title" };
    const results = request.messages.slice(asked).filter((message) => message.role === "tool");
    const last = results.at(-1);
    if (!last) return { tool: "tool_search", args: { query } };
    if (results.length === 1 && request.toolNames.includes(tool)) return { tool, args };
    if (results.length === 1) return { text: `Search found no ${tool}: ${last.content}` };
    return { text: `Tool answered: ${last.content}` };
  };
}

/** Where the newest user message of the request is. */
function lastUserIndex(request: ScriptedChatRequest): number {
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    if (request.messages[index]?.role === "user") return index;
  }
  return -1;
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

/**
 * The sidebar mounts again on every return from Settings and gets its MCP state over IPC after it
 * does; the badge's absence counts only once that state is loaded and no read is running.
 */
async function expectBadgeHidden(window: Page): Promise<void> {
  await expect(window.locator("aside.sidebar")).toHaveAttribute("data-mcp-status", "ready");
  await expect(badge(window)).toHaveCount(0);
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

test("sign in on a bundled server's card works while another bundled server cannot be read", async () => {
  test.setTimeout(240_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({
    bundled: {
      srv: { url: oauth.url, exposure: "deferred" },
      pid: {
        command: process.execPath,
        args: [join(__dirname, "..", "helpers", "pid-mcp-server.mjs")],
        scope: "app",
      },
    },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Card sign in thread");
    const cardRow = window
      .getByTestId("transcript")
      .getByTestId("mcp-card")
      .locator('[data-testid="mcp-card-row"][data-server-name="srv"]');
    await expect(cardRow).toHaveAttribute("data-state", "needs-auth", { timeout: 30_000 });
    const workspaceId = (await getDesktopState(window)).selectedWorkspaceId;
    const hub = await harness.electronApp.evaluate(() => {
      const hooks = (
        globalThis as unknown as {
          __PI_APP_TEST_HOOKS: { holdHubRestarts: () => void; mcpHub: () => { pid: number } };
        }
      ).__PI_APP_TEST_HOOKS;
      hooks.holdHubRestarts();
      return hooks.mcpHub();
    });
    process.kill(hub.pid, "SIGKILL");
    await window.waitForTimeout(1_000);
    const status = await window.evaluate(
      (id) =>
        (
          globalThis as unknown as {
            piApp: {
              refreshMcpStatus: (
                id: string,
                reason: string,
              ) => Promise<{
                servers?: { name: string; state: string; error?: string }[];
                readError?: string;
              }>;
            };
          }
        ).piApp.refreshMcpStatus(id, "folder-shown"),
      workspaceId,
    );
    expect(status.servers?.find((server) => server.name === "srv")?.state).toBe("needs-auth");
    const local = status.servers?.find((server) => server.name === "pid");
    expect(local?.state).toBe("failed");
    expect(local?.error).toBeTruthy();
    await waitForTimelineLayout(window);
    await cardRow.getByRole("button", { name: "Sign in" }).click();
    await expect(cardRow).toHaveAttribute("data-state", "connected", { timeout: 60_000 });
    await expect(cardRow).not.toContainText("pi has not listed MCP server");
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("a thread calls a bundled server tool without an mcp.json", async () => {
  test.setTimeout(240_000);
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
  test.setTimeout(240_000);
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
  test.setTimeout(210_000);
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
  test.setTimeout(210_000);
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
    await expectBadgeHidden(window);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("signing out of a bundled server removes its credentials", async () => {
  test.setTimeout(210_000);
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
  test.setTimeout(240_000);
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

/** The system prompt of the newest model request that carried `prompt`. */
function systemPromptFor(model: ScriptedOpenAiServer, prompt: string): string {
  const request = [...model.requests]
    .reverse()
    .find((candidate) => candidate.messages.some((message) => message.content === prompt));
  return request?.messages.find((message) => message.role === "system")?.content ?? "";
}

async function settledStatus(window: Page) {
  await expect
    .poll(() =>
      window.evaluate(async () => {
        const app = (globalThis.window as PiAppWindow).piApp;
        const state = await app?.getState();
        const id = state?.selectedWorkspaceId;
        return id ? (await app?.getMcpStatus(id))?.checking : undefined;
      }),
    )
    .toBe(false);
}

test("switching a bundled server off hides it from threads and the badge", async () => {
  test.setTimeout(270_000);
  const oauth = await startOAuthMcpServer({ toolName: "echo" });
  const prompt = "Search for the switchable echo tool";
  const model = await startScriptedOpenAiServer(
    searchThenCall(prompt, "echo", "mcp__switchable__echo", { text: "hi" }),
  );
  const fixture = await setUp({ bundled: { switchable: { url: oauth.url } }, model });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Open while switching");
    // The open thread connected the server: pi's warning about it holds the thread up.
    const cardRow = window
      .getByTestId("transcript")
      .locator('[data-testid="mcp-card-row"][data-server-name="switchable"]');
    await expect(cardRow).toHaveAttribute("data-state", "needs-auth");
    await expect(window.getByTestId("composer-mcp-blocked")).toBeVisible();
    await expect(badge(window)).toHaveText("1 MCP server needs attention");

    await openMcpSettings(window);
    const switchableRow = row(window, "switchable");
    const toggle = switchableRow.getByRole("switch", { name: "Enable switchable" });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    const state = switchableRow.getByTestId("mcp-server-state");
    await expect(state).toHaveAttribute("data-state", "disabled");
    await expect(state).toHaveText("Off");
    await expect(switchableRow.getByRole("button", { name: "Sign in" })).toHaveCount(0);
    await settledStatus(window);
    const requestsAfterSwitch = oauth.mcpRequests();

    await backToApp(window);
    await expect(window.locator("aside.sidebar")).toBeVisible();
    await expectBadgeHidden(window);
    await window.getByRole("button", { name: "Open while switching" }).first().click();
    await expect(window.getByTestId("composer-mcp-blocked")).toHaveCount(0);
    await send(window, prompt);
    await expect(window.getByTestId("transcript")).toContainText(
      "Search found no mcp__switchable__echo",
    );
    expect(systemPromptFor(model, prompt)).not.toContain("switchable");
    expect(oauth.toolCalls).toHaveLength(0);
    expect(oauth.mcpRequests()).toBe(requestsAfterSwitch);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("a switched off bundled server stays off after a restart", async () => {
  test.setTimeout(390_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ bundled: { switchable: { url: oauth.url } } });
  const first = await fixture.launch();
  try {
    const window = await first.firstWindow();
    await openMcpSettings(window);
    const toggle = row(window, "switchable").getByRole("switch", { name: "Enable switchable" });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(row(window, "switchable").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "disabled",
    );
  } finally {
    await first.close();
  }

  const requestsBeforeRestart = oauth.mcpRequests();
  const second = await fixture.launch();
  try {
    const window = await second.firstWindow();
    await openMcpSettings(window);
    const switchableRow = row(window, "switchable");
    await expect(
      switchableRow.getByRole("switch", { name: "Enable switchable" }),
    ).not.toBeChecked();
    await expect(switchableRow.getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "disabled",
    );
    await settledStatus(window);
    await backToApp(window);
    await expect(window.locator("aside.sidebar")).toBeVisible();
    await expectBadgeHidden(window);
    expect(oauth.mcpRequests()).toBe(requestsBeforeRestart);
  } finally {
    await second.close();
    await oauth.close();
  }
});

test("a thread reads a local page through the bundled chrome devtools server", async () => {
  test.setTimeout(300_000);
  const knownText = "Bundled Chrome Page 4821";
  const page = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html><title>${knownText}</title><h1>${knownText}</h1>`);
  });
  await new Promise<void>((resolve) => page.listen(0, "127.0.0.1", resolve));
  const pageUrl = `http://127.0.0.1:${(page.address() as AddressInfo).port}/`;
  const prompt = "Open the local page and read it";
  const newPage = "mcp__chrome_devtools__new_page";
  const snapshot = "mcp__chrome_devtools__take_snapshot";
  // Find new_page, open the page, find take_snapshot, take it of that page, then answer with what
  // it read.
  const model = await startScriptedOpenAiServer((request): ScriptedReply => {
    const asked = lastUserIndex(request);
    if (request.messages[asked]?.content !== prompt) return { text: "Thread title" };
    const results = request.messages.slice(asked).filter((message) => message.role === "tool");
    switch (results.length) {
      case 0:
        return { tool: "tool_search", args: { query: "new_page" } };
      case 1:
        return request.toolNames.includes(newPage)
          ? { tool: newPage, args: { url: pageUrl } }
          : { text: `Search found no ${newPage}: ${results[0]?.content}` };
      case 2:
        return { tool: "tool_search", args: { query: "take_snapshot" } };
      case 3: {
        // Page tools take the id of their page, which new_page lists as the selected one.
        const pageId = /^(\d+): .*\[selected\]/m.exec(results[1]?.content ?? "")?.[1];
        return request.toolNames.includes(snapshot)
          ? { tool: snapshot, args: { pageId: Number(pageId) } }
          : { text: `Search found no ${snapshot}: ${results[2]?.content}` };
      }
      default:
        return { text: `Snapshot read: ${results.at(-1)?.content}` };
    }
  });
  const fixture = await setUp({ bundled: { "chrome-devtools": true }, model });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const chromeRow = row(window, "chrome-devtools");
    await expect(chromeRow.getByTestId("mcp-server-bundled")).toBeVisible();
    const state = chromeRow.getByTestId("mcp-server-state");
    await expect(state).toHaveAttribute("data-state", "connected", { timeout: 60_000 });
    await expect(state).toHaveText(/^Connected, \d+ tools$/);
    await backToApp(window);

    await createNamedThread(window, "Chrome DevTools thread");
    await send(window, prompt);
    const answer = window.getByTestId("transcript").getByText(/^Snapshot read:/);
    await expect(answer).toContainText(knownText, { timeout: 90_000 });

    // The browser ran through the hub: the app's list of MCP copies holds it, and the hub process
    // is its parent, so it was not started by the session itself.
    const hooks = await harness.electronApp.evaluate(() => {
      const test = (
        globalThis as unknown as {
          __PI_APP_TEST_HOOKS: {
            mcpServers(): { name: string; scopeKey: string; pid: number }[];
            mcpHub(): { pid?: number };
          };
        }
      ).__PI_APP_TEST_HOOKS;
      return { copies: test.mcpServers(), hub: test.mcpHub() };
    });
    const browser = hooks.copies.filter((copy) => copy.name === "chrome-devtools");
    expect(browser).toHaveLength(1);
    expect(browser[0]?.scopeKey).toMatch(/^thread:/);
    expect(hooks.hub.pid).toBeDefined();
    const { stdout } = await promisify(execFile)("ps", [
      "-o",
      "ppid=",
      "-p",
      String(browser[0]!.pid),
    ]);
    expect(Number(stdout.trim())).toBe(hooks.hub.pid);
  } finally {
    await harness.close();
    await model.close();
    page.closeAllConnections();
    await new Promise<void>((resolve) => page.close(() => resolve()));
  }
});
