import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForTimelineLayout,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  reserveFreePort,
  startOAuthMcpServer,
  type OAuthMcpServer,
} from "../helpers/oauth-mcp-server";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedOpenAiServer,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";
import { createStubBrowser } from "../helpers/stub-browser";

const PROMPT = "Use the srv server";

interface Fixture {
  readonly launch: () => Promise<DesktopHarness>;
}

/** Bundled servers (name -> config), a scripted model, and a stub browser that approves sign-ins. */
async function setUp(
  bundled: Record<string, unknown>,
  model: ScriptedOpenAiServer,
): Promise<Fixture> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-use-hold-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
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
          baseUrl: model.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted" }],
        },
      },
    }),
  );
  const stub = await createStubBrowser("approve");
  return {
    launch: () =>
      launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: [workspacePath],
        scrubProviderEnv: true,
        testMode: "background",
        envOverrides: {
          ...stub.env,
          PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify(bundled),
        },
      }),
  };
}

/** The tool results since the prompt, and the last of them. */
function resultsAfterPrompt(request: ScriptedChatRequest): ScriptedChatRequest["messages"] {
  const messages = request.messages;
  let asked = -1;
  messages.forEach((message, index) => {
    if (message.role === "user" && message.content === PROMPT) asked = index;
  });
  return asked < 0 ? [] : messages.slice(asked).filter((message) => message.role === "tool");
}

/** Searches with `query`, calls `mcp__<server>__echo` once it is declared, then answers. */
function searchThenEcho(server: string, query: string) {
  return (request: ScriptedChatRequest): ScriptedReply => {
    const results = resultsAfterPrompt(request);
    if (!request.messages.some((message) => message.content === PROMPT)) {
      return { text: "Thread title" };
    }
    const last = results.at(-1)?.content ?? "";
    if (results.length === 0) return { tool: "tool_search", args: { query } };
    if (results.length === 1) {
      return request.toolNames.includes(`mcp__${server}__echo`)
        ? { tool: `mcp__${server}__echo`, args: { text: "hi" } }
        : { text: `Search said: ${last}` };
    }
    return { text: `Tool answered: ${last}` };
  };
}

/** Searches "model prices", asks for `server`, then searches "echo" and calls the tool. */
function requestThenEcho(server: string) {
  return (request: ScriptedChatRequest): ScriptedReply => {
    const results = resultsAfterPrompt(request);
    if (!request.messages.some((message) => message.content === PROMPT)) {
      return { text: "Thread title" };
    }
    const last = results.at(-1)?.content ?? "";
    switch (results.length) {
      case 0:
        return { tool: "tool_search", args: { query: "model prices" } };
      case 1:
        return { tool: "request_mcp_server", args: { server } };
      case 2:
        return last.includes("connected")
          ? { tool: "tool_search", args: { query: "echo" } }
          : { text: `Request said: ${last}` };
      case 3:
        return request.toolNames.includes(`mcp__${server}__echo`)
          ? { tool: `mcp__${server}__echo`, args: { text: "hi" } }
          : { text: `Search said: ${last}` };
      default:
        return { text: `Tool answered: ${last}` };
    }
  };
}

function card(window: Page): Locator {
  return window.getByTestId("transcript").getByTestId("mcp-card");
}

function cardRow(window: Page, name: string): Locator {
  return card(window).locator(`[data-testid="mcp-card-row"][data-server-name="${name}"]`);
}

async function clickCardButton(window: Page, button: Locator): Promise<void> {
  await expect(button).toBeVisible();
  await waitForTimelineLayout(window);
  await button.click();
}

async function send(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
}

/** The model gets no further request while the thread waits on the card. */
async function expectModelQuiet(model: ScriptedOpenAiServer): Promise<void> {
  const before = model.requests.length;
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  expect(model.requests.length).toBe(before);
}

async function expectHolding(window: Page, name: string): Promise<void> {
  await expect(cardRow(window, name).getByTestId("mcp-card-row-holding")).toBeVisible({
    timeout: 60_000,
  });
}

const SRV = (oauth: OAuthMcpServer) => ({ srv: { url: oauth.url, exposure: "deferred" } });

async function startWaitingOnSrv(
  window: Page,
  request: "named" | "request",
  model: ScriptedOpenAiServer,
): Promise<void> {
  await createNamedThread(window, "Hold thread");
  await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "needs-auth", {
    timeout: 30_000,
  });
  await send(window, PROMPT);
  await expectHolding(window, "srv");
  await expect(card(window)).toHaveAttribute("data-holding", "true");
  await expect(card(window).getByTestId("mcp-card-status")).toHaveText("Waiting for you");
  expect(request === "named" || model.requests.length > 0).toBe(true);
  await expectModelQuiet(model);
}

test("a call that names a server needing sign-in waits on the card and sign in continues the run", async () => {
  test.setTimeout(240_000);
  const oauth = await startOAuthMcpServer();
  const model = await startScriptedOpenAiServer(searchThenEcho("srv", "srv echo"));
  const fixture = await setUp(SRV(oauth), model);
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await startWaitingOnSrv(window, "named", model);
    expect(oauth.toolCalls).toHaveLength(0);

    await clickCardButton(window, cardRow(window, "srv").getByRole("button", { name: "Sign in" }));
    await expect(window.getByTestId("transcript")).toContainText(
      "Tool answered: echo-result-from-server",
      { timeout: 60_000 },
    );
    expect(oauth.toolCalls).toEqual([{ name: "echo", arguments: { text: "hi" } }]);
    await expect(card(window).getByTestId("mcp-card-row-holding")).toHaveCount(0);
    expect(
      model.requests.filter((request) => request.messages.some((m) => m.content === PROMPT)),
    ).toHaveLength(3);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("skip on a waiting call tells the agent the server is unavailable", async () => {
  test.setTimeout(240_000);
  const oauth = await startOAuthMcpServer();
  const model = await startScriptedOpenAiServer(searchThenEcho("srv", "srv echo"));
  const fixture = await setUp(SRV(oauth), model);
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await startWaitingOnSrv(window, "named", model);

    await clickCardButton(window, cardRow(window, "srv").getByRole("button", { name: "Skip" }));
    await expect(window.getByTestId("transcript")).toContainText(
      'MCP server "srv" is not available in this thread',
      { timeout: 60_000 },
    );
    await expect(window.getByTestId("transcript")).toContainText("Search said:");
    expect(oauth.toolCalls).toHaveLength(0);
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "skipped");
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("stop ends a run that waits on the card", async () => {
  test.setTimeout(240_000);
  const oauth = await startOAuthMcpServer();
  const model = await startScriptedOpenAiServer(searchThenEcho("srv", "srv echo"));
  const fixture = await setUp(SRV(oauth), model);
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await startWaitingOnSrv(window, "named", model);

    await window.getByRole("button", { name: "Stop run" }).click();
    await expect(window.getByRole("button", { name: "Send message" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(cardRow(window, "srv").getByTestId("mcp-card-row-holding")).toHaveCount(0);
    await expectModelQuiet(model);
    expect(oauth.toolCalls).toHaveLength(0);
    await expect(cardRow(window, "srv").getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(cardRow(window, "srv").getByRole("button", { name: "Skip" })).toBeVisible();
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("request_mcp_server waits on the card and sign in continues the run", async () => {
  test.setTimeout(240_000);
  const oauth = await startOAuthMcpServer();
  const model = await startScriptedOpenAiServer(requestThenEcho("srv"));
  const fixture = await setUp(SRV(oauth), model);
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await startWaitingOnSrv(window, "request", model);

    await clickCardButton(window, cardRow(window, "srv").getByRole("button", { name: "Sign in" }));
    await expect(window.getByTestId("transcript")).toContainText(
      "Tool answered: echo-result-from-server",
      { timeout: 60_000 },
    );
    expect(oauth.toolCalls).toEqual([{ name: "echo", arguments: { text: "hi" } }]);
    const resultOfRequest = model.requests
      .flatMap((request) => request.messages)
      .find((message) => message.role === "tool" && message.content.includes("is connected now"));
    expect(resultOfRequest?.content).toContain('"srv"');
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("skip answers request_mcp_server with the server unavailable", async () => {
  test.setTimeout(240_000);
  const oauth = await startOAuthMcpServer();
  const model = await startScriptedOpenAiServer(requestThenEcho("srv"));
  const fixture = await setUp(SRV(oauth), model);
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await startWaitingOnSrv(window, "request", model);

    await clickCardButton(window, cardRow(window, "srv").getByRole("button", { name: "Skip" }));
    await expect(window.getByTestId("transcript")).toContainText(
      'Request said: MCP server "srv" is not available in this thread',
      { timeout: 60_000 },
    );
    expect(oauth.toolCalls).toHaveLength(0);
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "skipped");
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("check again answers request_mcp_server for a failed server", async () => {
  test.setTimeout(240_000);
  const port = await reserveFreePort();
  const model = await startScriptedOpenAiServer(requestThenEcho("down"));
  const fixture = await setUp(
    { down: { url: `http://127.0.0.1:${port}/mcp`, exposure: "deferred" } },
    model,
  );
  const harness = await fixture.launch();
  let late: OAuthMcpServer | undefined;
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Hold thread");
    await expect(cardRow(window, "down")).toHaveAttribute("data-state", "failed", {
      timeout: 30_000,
    });
    await send(window, PROMPT);
    await expectHolding(window, "down");

    late = await startOAuthMcpServer({ port, requireSignIn: false });
    await clickCardButton(
      window,
      cardRow(window, "down").getByRole("button", { name: "Check again" }),
    );
    await expect(window.getByTestId("transcript")).toContainText(
      "Tool answered: echo-result-from-server",
      { timeout: 60_000 },
    );
    expect(late.toolCalls).toEqual([{ name: "echo", arguments: { text: "hi" } }]);
  } finally {
    await harness.close();
    await Promise.all([late?.close(), model.close()]);
  }
});
