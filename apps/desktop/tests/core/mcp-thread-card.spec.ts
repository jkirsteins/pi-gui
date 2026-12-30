import { writeFile } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createNamedThread,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  selectSession,
  triggerWindowActivation,
  waitForTimelineLayout,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  reserveFreePort,
  startOAuthMcpServer,
  type OAuthMcpServer,
} from "../helpers/oauth-mcp-server";
import { runPiMcp } from "../helpers/pi-mcp-cli";
import {
  startScriptedOpenAiServer,
  type ScriptedOpenAiServer,
} from "../helpers/scripted-openai-server";
import { appendMessagesToSessionFile, sessionFilePathFromCatalog } from "../helpers/session-file";
import { createStubBrowser, type StubBrowser, type StubBrowserMode } from "../helpers/stub-browser";

interface Fixture {
  readonly userDataDir: string;
  readonly agentDir: string;
  readonly workspacePath: string;
  readonly stub: StubBrowser;
  readonly launch: () => Promise<DesktopHarness>;
}

/** An agent directory whose `mcp.json` holds `servers`, and a stub browser for pi's sign-in. */
async function setUp(
  servers: Record<string, unknown>,
  options: { readonly browser?: StubBrowserMode; readonly model?: ScriptedOpenAiServer } = {},
): Promise<Fixture> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-thread-card-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(join(agentDir, "mcp.json"), JSON.stringify({ mcpServers: servers }));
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
    userDataDir,
    agentDir,
    workspacePath,
    stub,
    launch: () =>
      launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: [workspacePath],
        scrubProviderEnv: true,
        testMode: "background",
        envOverrides: stub.env,
      }),
  };
}

const ECHO_RESULT = "echo-result-from-server";

/**
 * A model that answers plainly, except for "Use the echo tool": then it searches for the server's
 * deferred tool with `tool_search`, calls it, and reports what the server answered.
 */
function startEchoModel(serverName: string): Promise<ScriptedOpenAiServer> {
  const toolName = `mcp__${serverName}__echo`;
  return startScriptedOpenAiServer((request) => {
    const last = request.messages[request.messages.length - 1];
    if (last?.role === "tool" && last.content.includes(ECHO_RESULT)) {
      return { text: `The server answered ${ECHO_RESULT}.` };
    }
    const asked = request.messages.some((message) => message.content === "Use the echo tool");
    if (!asked) return { text: "Plain reply." };
    if (request.toolNames.includes(toolName)) return { tool: toolName, args: { text: "hi" } };
    if (last?.role === "tool") return { text: `No echo tool was found: ${last.content}` };
    return { tool: "tool_search", args: { query: "echo" } };
  });
}

function card(window: Page): Locator {
  return window.getByTestId("transcript").getByTestId("mcp-card");
}

function cardRow(window: Page, name: string): Locator {
  return card(window).locator(`[data-testid="mcp-card-row"][data-server-name="${name}"]`);
}

/** Rows move once measured, and a click straddling that move is lost, so wait for layout first. */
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

/** Asks the model for the server's tool and expects the server to have answered it. */
async function expectNextTurnUsesServer(
  window: Page,
  oauth: OAuthMcpServer,
  callsBefore = 0,
): Promise<void> {
  await send(window, "Use the echo tool");
  await expect(window.getByTestId("transcript")).toContainText(
    `The server answered ${ECHO_RESULT}.`,
  );
  expect(oauth.toolCalls).toHaveLength(callsBefore + 1);
  expect(oauth.toolCalls.at(-1)).toEqual({ name: "echo", arguments: { text: "hi" } });
}

/** A listener that takes connections and never answers, until released: a server mid-start. */
async function startHoldingListener(port: number) {
  const sockets: Socket[] = [];
  let released = false;
  const server: Server = createServer((socket) => {
    sockets.push(socket);
    socket.on("error", () => undefined);
    // pi retries a dropped connection, so after the release every attempt is dropped too.
    if (released) socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    held: () => sockets.length,
    release: () => {
      released = true;
      for (const socket of sockets) socket.destroy();
    },
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function describeTranscript(window: Page) {
  const record = await getSelectedTranscript(window);
  // Local "Resumed session" markers are not in the session file, so they are left out.
  return (record?.transcript ?? [])
    .filter((item) => item.kind !== "activity")
    .map((item) =>
      item.kind === "message"
        ? item.text
        : item.kind === "mcp-card"
          ? { card: item.rows.map((row) => `${row.name}:${row.state}`) }
          : item.kind,
    );
}

async function expectCardInView(window: Page): Promise<void> {
  await expect
    .poll(async () => {
      const pane = await window.getByTestId("timeline-pane").boundingBox();
      const box = await card(window)
        .boundingBox()
        .catch(() => null);
      if (!pane || !box) return false;
      return box.y >= pane.y - 1 && box.y + Math.min(box.height, 40) <= pane.y + pane.height + 1;
    })
    .toBe(true);
}

async function userMessages(window: Page): Promise<string[]> {
  const record = await getSelectedTranscript(window);
  return (record?.transcript ?? []).flatMap((item) =>
    item.kind === "message" && item.role === "user" ? [item.text] : [],
  );
}

async function noticesOf(window: Page): Promise<readonly string[]> {
  const state = await getDesktopState(window);
  return Object.values(state.sessionExtensionUiBySession).flatMap((ui) =>
    ui.notices.map((notice) => notice.message),
  );
}

test("warning shows as a card in the transcript and not as a toast", async () => {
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
    const piList = await runPiMcp(["list", "--json"], {
      agentDir: fixture.agentDir,
      cwd: fixture.workspacePath,
    });
    const piError = (
      JSON.parse(piList.stdout) as { servers: { name: string; error?: string }[] }
    ).servers.find((server) => server.name === "down")?.error;
    expect(piError).toBeTruthy();

    await createNamedThread(window, "Card thread");
    await expect(card(window)).toBeVisible();

    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    await expect(cardRow(window, "oauth").getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(cardRow(window, "oauth").getByRole("button", { name: "Skip" })).toBeVisible();

    await expect(cardRow(window, "down")).toHaveAttribute("data-state", "failed");
    await expect(cardRow(window, "down").getByTestId("mcp-card-row-error")).toHaveText(
      piError!.split("\n")[0]!,
    );
    await expect(
      cardRow(window, "down").getByRole("button", { name: "Check again" }),
    ).toBeVisible();
    await expect(cardRow(window, "down").getByRole("button", { name: "Skip" })).toBeVisible();
    await expect(cardRow(window, "down").getByRole("button", { name: "Sign in" })).toHaveCount(0);

    await expect(window.getByTestId("extension-notice")).toHaveCount(0);
    expect((await noticesOf(window)).filter((text) => text.includes("need attention"))).toEqual([]);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("no card when every server is connected", async () => {
  test.setTimeout(90_000);
  const open = await startOAuthMcpServer({ requireSignIn: false });
  const model = await startEchoModel("open");
  const fixture = await setUp({ open: { url: open.url } }, { model });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "No card thread");
    await send(window, "Hello there");
    await expect(window.getByTestId("transcript")).toContainText("Plain reply.");
    expect(open.mcpRequests()).toBeGreaterThan(0);
    await expect(card(window)).toHaveCount(0);
    await expect(window.getByTestId("extension-notice")).toHaveCount(0);
  } finally {
    await harness.close();
    await Promise.all([open.close(), model.close()]);
  }
});

test("config errors are listed on the card as text", async () => {
  test.setTimeout(90_000);
  const deadPort = await reserveFreePort();
  const fixture = await setUp({
    bad: { url: 123 },
    down: { url: `http://127.0.0.1:${deadPort}/mcp` },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const piList = await runPiMcp(["list", "--json"], {
      agentDir: fixture.agentDir,
      cwd: fixture.workspacePath,
    });
    const [configError] = (JSON.parse(piList.stdout) as { errors: string[] }).errors;
    expect(configError).toContain('server "bad"');

    await createNamedThread(window, "Config thread");
    await expect(card(window)).toBeVisible();
    const configLine = card(window).getByTestId("mcp-card-config-line");
    await expect(configLine).toHaveCount(1);
    await expect(configLine).toHaveText(`config: ${configError}`);
    await expect(configLine.getByRole("button")).toHaveCount(0);
    await expect(cardRow(window, "down")).toHaveAttribute("data-state", "failed");
    await expect(card(window).getByTestId("mcp-card-row")).toHaveCount(1);
  } finally {
    await harness.close();
  }
});

test("card keeps its place after the transcript is reloaded", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const deadPort = await reserveFreePort();
  const fixture = await setUp({
    oauth: { url: oauth.url },
    down: { url: `http://127.0.0.1:${deadPort}/mcp` },
  });
  const seeded = await seedNamedTextSessionFixture(fixture.agentDir, fixture.workspacePath, {
    title: "Reload thread",
    userText: "Earlier question",
    assistantText: "Earlier answer",
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await selectSession(window, "Reload thread");
    await expect(card(window)).toBeVisible();
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    await expect(cardRow(window, "down")).toHaveAttribute("data-state", "failed");

    const describeTranscript = async () => {
      const record = await getSelectedTranscript(window);
      return (record?.transcript ?? [])
        .filter((item) => item.kind !== "activity")
        .map((item) =>
          item.kind === "message"
            ? item.text
            : item.kind === "mcp-card"
              ? { card: item.rows.map((row) => `${row.name}:${row.state}`) }
              : item.kind,
        );
    };
    const before = await describeTranscript();
    expect(before).toEqual([
      "Earlier question",
      "Earlier answer",
      { card: ["oauth:needs-auth", "down:failed"] },
    ]);

    const sessionFilePath = await sessionFilePathFromCatalog(fixture.userDataDir, {
      workspaceId: (await getDesktopState(window)).selectedWorkspaceId,
      sessionId: seeded.sessionId,
    });
    await appendMessagesToSessionFile(sessionFilePath, [
      { role: "user", text: "Added outside the app" },
    ]);
    await triggerWindowActivation(harness);
    await expect(window.getByTestId("transcript")).toContainText("Added outside the app");

    await expect(card(window)).toHaveCount(1);
    expect(await describeTranscript()).toEqual([
      "Earlier question",
      "Earlier answer",
      "Added outside the app",
      { card: ["oauth:needs-auth", "down:failed"] },
    ]);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("the composer sends while the card has an open row and the model gets the server list", async () => {
  test.setTimeout(120_000);
  const oauth = await startOAuthMcpServer();
  const deadPort = await reserveFreePort();
  const typed = "Please do something";
  const model = await startScriptedOpenAiServer((request) => {
    const asked = request.messages.some((message) => message.content === typed);
    if (!asked) return { text: "Thread title" };
    const last = request.messages[request.messages.length - 1];
    if (last?.role === "tool") return { text: "Plain reply." };
    return { tool: "tool_search", args: { query: "model prices" } };
  });
  const fixture = await setUp(
    {
      oauth: { url: oauth.url, description: "OAuth test server.", exposure: "deferred" },
      down: { url: `http://127.0.0.1:${deadPort}/mcp`, exposure: "deferred" },
    },
    { model },
  );
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Sends thread");
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    await expect(cardRow(window, "down")).toHaveAttribute("data-state", "failed");

    const composer = window.getByTestId("composer");
    await composer.fill(typed);
    await expect(window.getByTestId("composer-mcp-blocked")).toHaveCount(0);
    await expect(window.getByTestId("send")).toBeEnabled();
    await expect(window.getByTestId("send")).not.toHaveAttribute("title", /.*/);
    await composer.press("Enter");

    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("Plain reply.");
    await expect(composer).toHaveValue("");
    expect(await userMessages(window)).toContain(typed);
    const asking = model.requests.filter((request) =>
      request.messages.some((message) => message.content === typed),
    );
    expect(asking[0]?.toolNames).toContain("tool_search");
    expect(asking[0]?.toolNames).toContain("request_mcp_server");
    const messages = asking[0]?.messages ?? [];
    const typedAt = messages.findIndex((message) => message.content === typed);
    const noteAt = messages.findIndex((message) =>
      message.content.includes("oauth (needs sign-in): OAuth test server."),
    );
    expect(noteAt).toBeGreaterThan(typedAt);
    expect(messages[noteAt]?.content).toContain("down (failed to connect)");
    expect(messages[noteAt]?.content).toContain("request_mcp_server");
    const searchResult = asking[1]?.messages.at(-1)?.content ?? "";
    expect(asking[1]?.messages.at(-1)?.role).toBe("tool");
    expect(searchResult).not.toContain("needs sign-in");
    expect(asking[1]?.toolNames).toContain("request_mcp_server");
    await expect(transcript).not.toContainText("request_mcp_server");

    await expect(card(window)).toHaveAttribute("data-holding", "false");
    await expect(card(window).getByTestId("mcp-card-status")).toHaveText("Not needed yet");
    await expect(cardRow(window, "oauth").getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(cardRow(window, "oauth").getByRole("button", { name: "Skip" })).toBeVisible();
    await expect(
      cardRow(window, "down").getByRole("button", { name: "Check again" }),
    ).toBeVisible();
    await expect(cardRow(window, "down").getByRole("button", { name: "Skip" })).toBeVisible();
    await expect(card(window).getByTestId("mcp-card-row-holding")).toHaveCount(0);
    await expect(window.getByTestId("mcp-attention-badge")).toHaveText(
      "2 MCP servers need attention",
    );
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("an open card stays after the last transcript item", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const seeded = await seedNamedTextSessionFixture(fixture.agentDir, fixture.workspacePath, {
    title: "Bottom thread",
    userText: "Earlier question",
    assistantText: "Earlier answer",
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await selectSession(window, "Bottom thread");
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    const sessionFilePath = await sessionFilePathFromCatalog(fixture.userDataDir, {
      workspaceId: (await getDesktopState(window)).selectedWorkspaceId,
      sessionId: seeded.sessionId,
    });
    await appendMessagesToSessionFile(sessionFilePath, [{ role: "user", text: "Newest message" }]);
    await triggerWindowActivation(harness);
    await expect(window.getByTestId("transcript")).toContainText("Newest message");
    await expect
      .poll(() => describeTranscript(window))
      .toEqual([
        "Earlier question",
        "Earlier answer",
        "Newest message",
        { card: ["oauth:needs-auth"] },
      ]);
    await expectCardInView(window);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("a resolved card stays where it was resolved", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const seeded = await seedNamedTextSessionFixture(fixture.agentDir, fixture.workspacePath, {
    title: "Resolved thread",
    userText: "Earlier question",
    assistantText: "Earlier answer",
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await selectSession(window, "Resolved thread");
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    await clickCardButton(window, cardRow(window, "oauth").getByRole("button", { name: "Skip" }));
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "skipped");
    const sessionFilePath = await sessionFilePathFromCatalog(fixture.userDataDir, {
      workspaceId: (await getDesktopState(window)).selectedWorkspaceId,
      sessionId: seeded.sessionId,
    });
    await appendMessagesToSessionFile(sessionFilePath, [{ role: "user", text: "Newest message" }]);
    await triggerWindowActivation(harness);
    await expect(window.getByTestId("transcript")).toContainText("Newest message");
    await expect
      .poll(() => describeTranscript(window))
      .toEqual([
        "Earlier question",
        "Earlier answer",
        { card: ["oauth:skipped"] },
        "Newest message",
      ]);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("signing in from the card connects the server and the next turn uses it", async () => {
  test.setTimeout(120_000);
  const oauth = await startOAuthMcpServer();
  const model = await startEchoModel("srv");
  const fixture = await setUp({ srv: { url: oauth.url, exposure: "deferred" } }, { model });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Sign in thread");
    await expect(card(window)).toHaveAttribute("data-resolved", "false");

    await clickCardButton(window, cardRow(window, "srv").getByRole("button", { name: "Sign in" }));
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "connected");
    await expect(card(window)).toHaveAttribute("data-resolved", "true");
    await expect(cardRow(window, "srv").getByRole("button")).toHaveCount(0);
    expect(oauth.toolCalls).toHaveLength(0);
    expect(oauth.tokensIssued()).toBe(1);

    await expectNextTurnUsesServer(window, oauth);
    await expect(card(window)).toHaveCount(1);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("a denied sign-in from the card keeps the row open", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  oauth.setAuthorizeMode("deny");
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Denied thread");
    const oauthRow = cardRow(window, "oauth");
    await clickCardButton(window, oauthRow.getByRole("button", { name: "Sign in" }));
    await expect(oauthRow.getByTestId("mcp-card-row-error")).toContainText(
      'Sign-in to MCP server "oauth" failed: The user denied access',
    );
    await expect(oauthRow).toHaveAttribute("data-state", "needs-auth");
    await expect(oauthRow.getByTestId("mcp-card-sign-in-waiting")).toHaveCount(0);
    await expect(oauthRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(oauthRow.getByRole("button", { name: "Skip" })).toBeVisible();
    await expect(card(window)).toHaveAttribute("data-resolved", "false");
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("cancelling a sign-in from the card keeps the row open", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } }, { browser: "never" });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Cancel thread");
    const oauthRow = cardRow(window, "oauth");
    await clickCardButton(window, oauthRow.getByRole("button", { name: "Sign in" }));
    await expect(oauthRow.getByTestId("mcp-card-sign-in-waiting")).toBeVisible();
    await expect.poll(() => fixture.stub.openedUrls()).toHaveLength(1);
    const [authorizeUrl] = await fixture.stub.openedUrls();
    await expect(oauthRow.getByTestId("mcp-card-sign-in-link")).toHaveText(authorizeUrl!);

    await clickCardButton(window, oauthRow.getByRole("button", { name: "Cancel" }));
    await expect(oauthRow.getByTestId("mcp-card-sign-in-waiting")).toHaveCount(0);
    await expect(oauthRow).toHaveAttribute("data-state", "needs-auth");
    await expect(oauthRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(oauthRow.getByRole("button", { name: "Skip" })).toBeVisible();
    await expect(oauthRow.getByTestId("mcp-card-row-error")).toHaveCount(0);
    await expect(card(window)).toHaveAttribute("data-resolved", "false");
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("check again reconnects a server that came up and the next turn uses it", async () => {
  test.setTimeout(120_000);
  const port = await reserveFreePort();
  const model = await startEchoModel("late");
  const fixture = await setUp(
    { late: { url: `http://127.0.0.1:${port}/mcp`, exposure: "deferred" } },
    { model },
  );
  const harness = await fixture.launch();
  let late: OAuthMcpServer | undefined;
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Late server thread");
    await expect(cardRow(window, "late")).toHaveAttribute("data-state", "failed");
    await expect(card(window)).toHaveAttribute("data-resolved", "false");

    late = await startOAuthMcpServer({ port, requireSignIn: false });
    await clickCardButton(
      window,
      cardRow(window, "late").getByRole("button", { name: "Check again" }),
    );
    await expect(cardRow(window, "late")).toHaveAttribute("data-state", "connected");
    await expect(card(window)).toHaveAttribute("data-resolved", "true");

    await expectNextTurnUsesServer(window, late);
  } finally {
    await harness.close();
    await Promise.all([late?.close(), model.close()]);
  }
});

test("check again on a server that is still down keeps the row failed", async () => {
  test.setTimeout(90_000);
  const port = await reserveFreePort();
  const fixture = await setUp({ down: { url: `http://127.0.0.1:${port}/mcp` } });
  const harness = await fixture.launch();
  let holding: Awaited<ReturnType<typeof startHoldingListener>> | undefined;
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Still down thread");
    const downRow = cardRow(window, "down");
    await expect(downRow).toHaveAttribute("data-state", "failed");
    const firstError = await downRow.getByTestId("mcp-card-row-error").innerText();
    expect(firstError).toBeTruthy();

    // The URL takes the connection and says nothing, so the check is still running while the
    // test looks at the row, and fails when the listener lets go.
    holding = await startHoldingListener(port);
    await clickCardButton(window, downRow.getByRole("button", { name: "Check again" }));
    await expect(downRow).toHaveAttribute("data-state", "checking");
    await expect.poll(() => holding!.held()).toBeGreaterThan(0);
    await expect(card(window)).toHaveAttribute("data-resolved", "false");

    holding.release();
    await expect(downRow).toHaveAttribute("data-state", "failed");
    // pi's own failure for this reconnect, which only reaches the row when the app attributed
    // pi's error notify to it: not the 5 s fallback, and not the warning's error left unchanged.
    const piFailure = await runPiMcp(["list", "--json"], {
      agentDir: fixture.agentDir,
      cwd: fixture.workspacePath,
    });
    const piError = (
      JSON.parse(piFailure.stdout) as { servers: { name: string; error?: string }[] }
    ).servers.find((server) => server.name === "down")?.error;
    expect(piError).toBeTruthy();
    const rowError = downRow.getByTestId("mcp-card-row-error");
    await expect(rowError).not.toHaveText("pi did not say whether it reconnected.");
    await expect(rowError).toContainText(piError!.split("\n")[0]!);
    await expect(window.getByTestId("extension-notice")).toHaveCount(0);
    expect(await noticesOf(window)).toEqual([]);
    await expect(downRow.getByRole("button", { name: "Check again" })).toBeEnabled();
    await expect(downRow.getByRole("button", { name: "Skip" })).toBeVisible();
    await expect(card(window)).toHaveAttribute("data-resolved", "false");
  } finally {
    await harness.close();
    await holding?.close();
  }
});

/** Two threads in one folder; the second is open, and both have shown their card. */
async function twoThreads(fixture: Fixture) {
  const harness = await fixture.launch();
  const window = await harness.firstWindow();
  await createNamedThread(window, "First thread");
  await expect(card(window)).toBeVisible();
  await createNamedThread(window, "Second thread");
  await expect(card(window)).toBeVisible();
  return { harness, window };
}

test("sign in from one thread resolves the same server in another thread", async () => {
  test.setTimeout(120_000);
  const oauth = await startOAuthMcpServer();
  const model = await startEchoModel("srv");
  const fixture = await setUp({ srv: { url: oauth.url, exposure: "deferred" } }, { model });
  const { harness, window } = await twoThreads(fixture);
  try {
    await selectSession(window, "First thread");
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "needs-auth");
    await clickCardButton(window, cardRow(window, "srv").getByRole("button", { name: "Sign in" }));
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "connected");

    await selectSession(window, "Second thread");
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "connected");
    await expect(card(window)).toHaveAttribute("data-resolved", "true");
    expect(oauth.tokensIssued()).toBe(1);

    await expectNextTurnUsesServer(window, oauth);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("check again in one thread reconnects the same server in another thread", async () => {
  test.setTimeout(120_000);
  const port = await reserveFreePort();
  const model = await startEchoModel("late");
  const fixture = await setUp(
    { late: { url: `http://127.0.0.1:${port}/mcp`, exposure: "deferred" } },
    { model },
  );
  const { harness, window } = await twoThreads(fixture);
  let late: OAuthMcpServer | undefined;
  try {
    await selectSession(window, "First thread");
    await expect(cardRow(window, "late")).toHaveAttribute("data-state", "failed");

    late = await startOAuthMcpServer({ port, requireSignIn: false });
    await clickCardButton(
      window,
      cardRow(window, "late").getByRole("button", { name: "Check again" }),
    );
    await expect(cardRow(window, "late")).toHaveAttribute("data-state", "connected");

    await selectSession(window, "Second thread");
    await expect(cardRow(window, "late")).toHaveAttribute("data-state", "connected");
    await expect(card(window)).toHaveAttribute("data-resolved", "true");

    await expectNextTurnUsesServer(window, late);
  } finally {
    await harness.close();
    await Promise.all([late?.close(), model.close()]);
  }
});

test("skip resolves the server only in the thread where it was clicked", async () => {
  test.setTimeout(120_000);
  const oauth = await startOAuthMcpServer();
  const model = await startEchoModel("srv");
  const fixture = await setUp({ srv: { url: oauth.url, exposure: "deferred" } }, { model });
  const { harness, window } = await twoThreads(fixture);
  try {
    await selectSession(window, "First thread");
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "needs-auth");
    await clickCardButton(window, cardRow(window, "srv").getByRole("button", { name: "Skip" }));
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "skipped");
    await expect(card(window)).toHaveAttribute("data-resolved", "true");
    await send(window, "Hello from the first thread");
    await expect(window.getByTestId("transcript")).toContainText("Plain reply.");

    await selectSession(window, "Second thread");
    const secondRow = cardRow(window, "srv");
    await expect(secondRow).toHaveAttribute("data-state", "needs-auth");
    await expect(secondRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(secondRow.getByRole("button", { name: "Skip" })).toBeVisible();
    await expect(card(window)).toHaveAttribute("data-resolved", "false");
    expect(oauth.tokensIssued()).toBe(0);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});
