import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type {
  McpWaitAction,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
} from "../helpers/electron-app";
import { readOptionalLog } from "../helpers/notification-events";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";
import {
  allowAwaitingPhone,
  createRemotePairing,
  newTestPhoneIdentity,
  startInteractivePhone,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
  writeUiState,
  type InteractivePhone,
} from "../helpers/remote-bridge";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";
import { setSessionVisibilityOverride } from "../helpers/session-event-test-helpers";
import { threadContext } from "../helpers/state-push-log";
import { createStubBrowser } from "../helpers/stub-browser";

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "Phone access runs on macOS only");

const PROMPT = "Use the srv server";
const NOTICE = 'Waiting for MCP server "srv"';

/** The thread and its waits as the phone holds them after every message so far. */
function phoneView(phone: InteractivePhone, threadId: string) {
  let needsYou: boolean | undefined;
  let waits: NonNullable<Extract<Message, { type: "state_change" }>["content"]["mcp_waits"]> = [];
  for (const message of phone.received) {
    if (message.type !== "state_snapshot" && message.type !== "state_change") continue;
    const thread = message.content.threads?.find((entry) => entry.id === threadId);
    if (thread) needsYou = thread.needs_you;
    if (message.type === "state_snapshot") waits = message.content.mcp_waits ?? [];
    else waits = message.content.mcp_waits ?? waits;
  }
  return { needsYou, waits };
}

async function sessionFiles(folder: string): Promise<string> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile());
  const texts = await Promise.all(
    files.map((entry) => readFile(join(entry.parentPath, entry.name), "utf8")),
  );
  return texts.join("\n");
}

test("a sign-in on the phone continues the waiting run", async () => {
  test.setTimeout(240_000);
  const oauth = await startOAuthMcpServer();
  const model = await startScriptedOpenAiServer((request) => {
    if (!request.messages.some((message) => message.content === PROMPT)) {
      return { text: "Thread title" };
    }
    const results = request.messages.filter((message) => message.role === "tool");
    if (results.length === 0) return { tool: "request_mcp_server", args: { server: "srv" } };
    if (results.length === 1) return { tool: "tool_search", args: { query: "echo" } };
    if (results.length === 2) return { tool: "mcp__srv__echo", args: { text: "hi" } };
    return { text: `Tool answered: ${results.at(-1)!.content}` };
  });
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("phone-mcp-sign-in");
  const notificationLogPath = join(userDataDir, "notifications.jsonl");
  const agentDir = join(userDataDir, "agent");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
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
  await writeFile(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { srv: { url: oauth.url, exposure: "deferred" } } }),
  );
  const stub = await createStubBrowser("approve");
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    notificationLogPath,
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: stub.env,
  });
  let output = "";
  const collect = (chunk: Buffer) => {
    output += chunk.toString();
  };
  harness.electronApp.process().stdout?.on("data", collect);
  harness.electronApp.process().stderr?.on("data", collect);
  let phone: InteractivePhone | undefined;
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Phone thread");
    const { sessionRef } = await threadContext(window, "Phone thread");
    const threadId = `${sessionRef.workspaceId}:${sessionRef.sessionId}`;
    await expect(window.getByTestId("transcript").getByTestId("mcp-card-row")).toHaveAttribute(
      "data-state",
      "needs-auth",
      { timeout: 30_000 },
    );

    await turnOnPhoneAccess(window);
    phone = await startInteractivePhone({
      payload: await createRemotePairing(harness),
      identity: newTestPhoneIdentity(),
      pair: true,
    });
    await allowAwaitingPhone(window);
    phone.send({ type: "subscribe", content: { thread: threadId } });
    await setSessionVisibilityOverride(harness, "inactive");

    const composer = window.getByTestId("composer");
    await composer.fill(PROMPT);
    await composer.press("Enter");

    const connected = phone;
    const view = () => phoneView(connected, threadId);
    const notices = async () =>
      (await readOptionalLog(notificationLogPath))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { sessionRef: { sessionId: string }; body: string })
        .filter((entry) => entry.sessionRef.sessionId === sessionRef.sessionId)
        .map((entry) => entry.body);
    const waitState = () => view().waits.map((wait) => `${wait.server} ${wait.state}`);

    await expect.poll(waitState, { timeout: 60_000 }).toEqual(["srv needs_sign_in"]);
    await expect.poll(() => view().needsYou).toBe(true);
    await expect.poll(notices).toEqual([NOTICE]);
    const wait = view().waits[0]!.id;

    let commands = 0;
    const act = async (action: McpWaitAction) => {
      const id = `m${++commands}`;
      connected.send({
        type: "command",
        content: { id, thread: threadId, action: { type: "mcp", content: { wait, action } } },
      });
      const result = await connected.next(
        (message) => message.type === "command_result" && message.content.id === id,
      );
      expect(result).toEqual({ type: "command_result", content: { id, ok: true } });
    };
    const redirects: string[] = [];
    const signIn = async (mode: "approve" | "deny") => {
      oauth.setAuthorizeMode(mode);
      const used = redirects.length;
      await act({ type: "sign_in" });
      await expect.poll(waitState, { timeout: 60_000 }).toEqual(["srv sign_in_open"]);
      const link = view().waits[0]!.sign_in!;
      const answer = await fetch(link.url, { redirect: "manual" });
      const redirect = answer.headers.get("location")!;
      expect(redirect.startsWith(link.redirect)).toBe(true);
      expect(redirects).toHaveLength(used);
      redirects.push(redirect);
      await act({ type: "finish_sign_in", content: { redirect } });
    };

    await signIn("deny");
    await expect.poll(waitState, { timeout: 60_000 }).toEqual(["srv needs_sign_in"]);
    expect(view().waits[0]!.error).toContain("denied access");
    expect(await notices()).toEqual([NOTICE]);

    await signIn("approve");
    await expect(window.getByTestId("transcript")).toContainText(
      "Tool answered: echo-result-from-server",
      { timeout: 60_000 },
    );
    await expect.poll(waitState).toEqual([]);
    await expect.poll(() => view().needsYou).toBe(false);
    expect(oauth.toolCalls).toEqual([{ name: "echo", arguments: { text: "hi" } }]);
    // pi-gui's MCP attention note reaches the model as a user message, from the run's start on.
    const userMessages = model.requests
      .filter((request) => request.messages.some((message) => message.content === PROMPT))
      .map((request) => request.messages.filter((message) => message.role === "user"));
    expect(userMessages.at(-1)).toEqual(userMessages[0]);

    expect(await stub.openedUrls()).toEqual([]);
    const sessions = await sessionFiles(join(agentDir, "sessions"));
    expect(sessions).toContain(PROMPT);
    const code = new URL(redirects[1]!).searchParams.get("code")!;
    const written = [output, sessions, await readOptionalLog(notificationLogPath)];
    for (const secret of [...redirects, code]) {
      for (const text of written) expect(text).not.toContain(secret);
    }
  } finally {
    await phone?.close();
    await harness.close();
    await Promise.all([oauth.close(), model.close()]);
  }
});
