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
  type PiAppWindow,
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

function blockedReason(window: Page): Locator {
  return window.getByTestId("composer-mcp-blocked");
}

async function send(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
}

async function expectComposerBlocked(window: Page): Promise<void> {
  await expect(blockedReason(window)).toBeVisible();
  await expect(window.getByTestId("send")).toBeDisabled();
}

async function expectComposerFree(window: Page): Promise<void> {
  await expect(blockedReason(window)).toHaveCount(0);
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

async function expectCardOutOfView(window: Page): Promise<void> {
  const pane = window.getByTestId("timeline-pane");
  expect(await pane.evaluate((node) => node.scrollTop)).toBe(0);
  await expect(card(window)).toHaveCount(0);
}

async function userMessages(window: Page): Promise<string[]> {
  const record = await getSelectedTranscript(window);
  return (record?.transcript ?? []).flatMap((item) =>
    item.kind === "message" && item.role === "user" ? [item.text] : [],
  );
}

async function scrollTimelineToTop(window: Page): Promise<void> {
  const pane = window.getByTestId("timeline-pane");
  await pane.hover();
  for (let i = 0; i < 40; i += 1) await window.mouse.wheel(0, -5000);
  await expect.poll(() => pane.evaluate((node) => node.scrollTop)).toBe(0);
}

/** Adds enough history that the open card is out of view when scrolled to the top. */
async function appendLongHistory(
  harness: DesktopHarness,
  window: Page,
  fixture: Fixture,
  sessionId: string,
): Promise<void> {
  const sessionFilePath = await sessionFilePathFromCatalog(fixture.userDataDir, {
    workspaceId: (await getDesktopState(window)).selectedWorkspaceId,
    sessionId,
  });
  await appendMessagesToSessionFile(
    sessionFilePath,
    Array.from({ length: 30 }, (_, index) => ({
      role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
      text: `History line ${index} ${"filler text ".repeat(20)}`,
    })),
  );
  await triggerWindowActivation(harness);
  await expect(window.getByTestId("transcript")).toContainText("History line");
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
    await expectComposerFree(window);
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

test("composer cannot send while the card has an open row", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const model = await startEchoModel("oauth");
  const fixture = await setUp({ oauth: { url: oauth.url } }, { model });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Blocked thread");
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");

    const typed = "Please do something";
    const composer = window.getByTestId("composer");
    await composer.fill(typed);
    await composer.press("Enter");
    await expectComposerBlocked(window);
    await window.getByTestId("send").click({ force: true });

    // The send button is off, but main refuses a send that reaches it anyway.
    const refused = await window.evaluate(
      (text) => (globalThis.window as PiAppWindow).piApp?.submitComposer(text),
      "Sent straight to main",
    );
    expect(refused?.lastError).toMatch(/MCP servers/);
    expect(refused?.lastError).not.toContain("above");

    await expect(composer).toHaveValue(typed);
    await expect(blockedReason(window)).toContainText("MCP servers");
    await expect(blockedReason(window)).toContainText("skipped");
    await expect(blockedReason(window)).toContainText("oauth");
    const transcript = window.getByTestId("transcript");
    await expect(transcript).not.toContainText(typed);
    await expect(transcript).not.toContainText("Sent straight to main");
    expect(model.requests).toHaveLength(0);
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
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

test("the blocked notice names each open server and what it needs", async () => {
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
    await createNamedThread(window, "Notice thread");
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    await expect(cardRow(window, "down")).toHaveAttribute("data-state", "failed");
    const notice = blockedReason(window);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(/oauth\s*-\s*needs sign-in/);
    await expect(notice).toContainText(/down\s*-\s*failed to connect/);
    await expect(notice.getByRole("button", { name: "Show card" })).toBeVisible();
    await expect(notice).not.toContainText("above");

    await clickCardButton(window, cardRow(window, "oauth").getByRole("button", { name: "Skip" }));
    await expect(notice.locator('[data-server-name="oauth"]')).toHaveCount(0);
    await clickCardButton(window, cardRow(window, "down").getByRole("button", { name: "Skip" }));
    await expect(notice).toHaveCount(0);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("show card scrolls the card into view", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const seeded = await seedNamedTextSessionFixture(fixture.agentDir, fixture.workspacePath, {
    title: "Show thread",
    userText: "Earlier question",
    assistantText: "Earlier answer",
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await selectSession(window, "Show thread");
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    await appendLongHistory(harness, window, fixture, seeded.sessionId);
    await scrollTimelineToTop(window);
    await expectCardOutOfView(window);
    await blockedReason(window).getByRole("button", { name: "Show card" }).click();
    await expectCardInView(window);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("the disabled send button explains why in its tooltip", async () => {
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
    await createNamedThread(window, "Tooltip thread");
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    await expect(cardRow(window, "down")).toHaveAttribute("data-state", "failed");
    await window.getByTestId("composer").fill("Something to send");
    const sendButton = window.getByTestId("send");
    await expect(sendButton).toBeDisabled();
    await expect(sendButton).toHaveAttribute(
      "title",
      /oauth must be signed in or skipped before sending/,
    );
    await expect(sendButton).toHaveAttribute(
      "title",
      /down must be reconnected \(Check again\) or skipped before sending/,
    );

    await clickCardButton(window, cardRow(window, "oauth").getByRole("button", { name: "Skip" }));
    await expect(sendButton).toHaveAttribute("title", /down must be reconnected/);
    await expect(sendButton).not.toHaveAttribute("title", /oauth|signed in/);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("enter while blocked scrolls the card into view", async () => {
  test.setTimeout(90_000);
  const oauth = await startOAuthMcpServer();
  const fixture = await setUp({ oauth: { url: oauth.url } });
  const seeded = await seedNamedTextSessionFixture(fixture.agentDir, fixture.workspacePath, {
    title: "Enter thread",
    userText: "Earlier question",
    assistantText: "Earlier answer",
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await selectSession(window, "Enter thread");
    await expect(cardRow(window, "oauth")).toHaveAttribute("data-state", "needs-auth");
    await appendLongHistory(harness, window, fixture, seeded.sessionId);
    await scrollTimelineToTop(window);
    const typed = "Please do something";
    const composer = window.getByTestId("composer");
    await composer.fill(typed);
    await expectCardOutOfView(window);
    const userMessagesBefore = await userMessages(window);
    await composer.press("Enter");
    await expectCardInView(window);
    await expect(composer).toHaveValue(typed);
    expect(await userMessages(window)).toEqual(userMessagesBefore);
    expect(userMessagesBefore).not.toContain(typed);
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("signing in from the card unblocks the thread and the next turn uses the server", async () => {
  test.setTimeout(120_000);
  const oauth = await startOAuthMcpServer();
  const model = await startEchoModel("srv");
  const fixture = await setUp({ srv: { url: oauth.url, exposure: "deferred" } }, { model });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Sign in thread");
    await expectComposerBlocked(window);

    await clickCardButton(window, cardRow(window, "srv").getByRole("button", { name: "Sign in" }));
    await expect(cardRow(window, "srv")).toHaveAttribute("data-state", "connected");
    await expect(card(window)).toHaveAttribute("data-resolved", "true");
    await expect(cardRow(window, "srv").getByRole("button")).toHaveCount(0);
    await expectComposerFree(window);
    expect(oauth.toolCalls).toHaveLength(0);
    expect(oauth.tokensIssued()).toBe(1);

    await expectNextTurnUsesServer(window, oauth);
    await expect(card(window)).toHaveCount(1);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});

test("a denied sign-in from the card keeps the thread blocked", async () => {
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
    await expectComposerBlocked(window);
    await expect(card(window)).toHaveAttribute("data-resolved", "false");
  } finally {
    await harness.close();
    await oauth.close();
  }
});

test("cancelling a sign-in from the card keeps the thread blocked", async () => {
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
    await expectComposerBlocked(window);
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
    await expectComposerBlocked(window);

    late = await startOAuthMcpServer({ port, requireSignIn: false });
    await clickCardButton(
      window,
      cardRow(window, "late").getByRole("button", { name: "Check again" }),
    );
    await expect(cardRow(window, "late")).toHaveAttribute("data-state", "connected");
    await expect(card(window)).toHaveAttribute("data-resolved", "true");
    await expectComposerFree(window);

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
    await expectComposerBlocked(window);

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
    await expectComposerBlocked(window);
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
    await expectComposerFree(window);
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
    await expectComposerFree(window);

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
    await expectComposerFree(window);
    await send(window, "Hello from the first thread");
    await expect(window.getByTestId("transcript")).toContainText("Plain reply.");

    await selectSession(window, "Second thread");
    const secondRow = cardRow(window, "srv");
    await expect(secondRow).toHaveAttribute("data-state", "needs-auth");
    await expect(secondRow.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(secondRow.getByRole("button", { name: "Skip" })).toBeVisible();
    await expectComposerBlocked(window);
    expect(oauth.tokensIssued()).toBe(0);
  } finally {
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});
