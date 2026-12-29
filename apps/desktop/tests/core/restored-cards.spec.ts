import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  selectSession,
  waitForWorkspaceByPath,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";

const PROVIDER_ID = "restored-test";
const MODEL_ID = "scripted";

const extensionSource = (logDir: string) => String.raw`
import { appendFileSync } from "node:fs";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

const LOG = ${JSON.stringify(logDir)};

const textOf = (message) =>
  typeof message.content === "string"
    ? message.content
    : message.content.filter((part) => part.type === "text").map((part) => part.text).join("");

export default function restored(pi) {
  pi.registerProvider("restored-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "restored-test",
    models: [{
      id: "scripted",
      name: "Scripted restored",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, context) {
      const messages = context.messages.map((message) => ({ role: message.role, text: textOf(message) }));
      const first = messages.find((message) => message.role === "user");
      const last = messages[messages.length - 1];
      appendFileSync(LOG + "/requests.jsonl", JSON.stringify({ thread: first ? first.text : "", messages }) + "\n");
      const message = (content, stopReason) => ({
        role: "assistant",
        content,
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason,
        timestamp: Date.now(),
      });
      const call = (name) => [{ type: "toolCall", id: "call_" + Date.now(), name, arguments: {} }];
      const text = last.text;
      let content;
      if (last.role === "toolResult") content = [{ type: "text", text: "Done: " + text }];
      else if (text.startsWith("start pick")) content = call("pick_db");
      else if (text.startsWith("start approve") || text.includes("Approve design: Kept")) content = call("approve_design");
      else if (text.startsWith("say ")) content = [{ type: "text", text: "said: " + text.slice(4) }];
      else content = [{ type: "text", text: "Done." }];
      const toolUse = content[0].type === "toolCall";
      const reason = toolUse ? "toolUse" : "stop";
      const stream = createAssistantMessageEventStream();
      void (async () => {
        stream.push({ type: "start", partial: message([], reason) });
        const done = message(content, reason);
        if (!toolUse) {
          stream.push({ type: "text_delta", contentIndex: 0, delta: content[0].text, partial: done });
        }
        stream.push({ type: "done", reason, message: done });
      })();
      return stream;
    },
  });
  pi.registerTool({
    name: "pick_db",
    label: "Pick database",
    description: "Ask which database to use",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const choice = await ctx.ui.select("Which database?", ["Postgres", "SQLite"], { signal });
      return { content: [{ type: "text", text: choice ? "picked " + choice : "closed" }], details: {} };
    },
  });
  pi.registerTool({
    name: "approve_design",
    label: "Approve design",
    description: "Ask the user to approve the design",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const approved = await ctx.ui.confirm("Approve design: Kept", "Summary", {
        signal,
        tabs: [{ label: "Proposal", markdown: "Proposal text" }, { label: "Design", markdown: "Design text" }],
      });
      appendFileSync(LOG + "/approvals.jsonl", JSON.stringify({ approved }) + "\n");
      return { content: [{ type: "text", text: approved ? "approved" : "not approved" }], details: {} };
    },
  });
}
`;

interface LoggedRequest {
  thread: string;
  messages: { role: string; text: string }[];
}

async function sendComposer(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.click();
  await composer.fill(text);
  await expect(composer).toHaveValue(text);
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
}

async function setup() {
  const userDataDir = await makeUserDataDir();
  const logDir = await makeUserDataDir("restored-log-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("restored-cards");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: PROVIDER_ID,
      defaultModel: MODEL_ID,
      enabledModels: [`${PROVIDER_ID}/${MODEL_ID}`],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  await writeProjectExtension(workspacePath, "restored.ts", extensionSource(logDir));
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
    });
  const lines = async (name: string): Promise<Record<string, unknown>[]> => {
    try {
      return (await readFile(join(logDir, name), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
    } catch {
      return [];
    }
  };
  const requests = async () => (await lines("requests.jsonl")) as unknown as LoggedRequest[];
  const openMarks = async (): Promise<number> => {
    try {
      const parsed = JSON.parse(await readFile(join(userDataDir, "catalogs.json"), "utf8")) as {
        openQuestions?: Record<string, unknown>;
      };
      return Object.keys(parsed.openQuestions ?? {}).length;
    } catch {
      return 0;
    }
  };
  return { launch, workspacePath, lines, requests, openMarks, userDataDir, logDir };
}

async function killApp(harness: DesktopHarness): Promise<void> {
  const pid = harness.electronApp.process().pid;
  if (!pid) throw new Error("the app has no process id");
  process.kill(-pid, "SIGKILL");
  await expect
    .poll(() => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    })
    .toBe(false);
}

const forThread = (all: readonly LoggedRequest[], thread: string) =>
  all.filter((request) => request.thread === thread);

async function selectedRef(window: Page) {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

/** Sends "say barrier" in Other and waits for its reply: every earlier start has been decided. */
async function barrier(window: Page, count: number): Promise<void> {
  await selectSession(window, "Other");
  await sendComposer(window, "say barrier");
  await expect(window.getByText("said: barrier")).toHaveCount(count);
}

test("a card open at a kill comes back on each launch with no run, and its answer reaches the thread", async () => {
  test.setTimeout(300_000);
  const { launch, workspacePath, requests, lines, openMarks, logDir } = await setup();

  const first = await launch();
  let noted = 0;
  try {
    const window = await first.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Other");
    await sendComposer(window, "say other");
    await expect(window.getByText("said: other")).toBeVisible();
    await createNamedThread(window, "Approve");
    await sendComposer(window, "start approve");
    await expect(window.getByRole("region", { name: "Approve design: Kept" })).toBeVisible();
    await expect.poll(openMarks).toBe(1);
    noted = (await requests()).length;
    await killApp(first);
  } catch (error) {
    await first.close().catch(() => {});
    throw error;
  }

  const second = await launch();
  try {
    const window = await second.firstWindow();
    await selectSession(window, "Approve");
    const card = window.getByRole("region", { name: "Approve design: Kept" });
    await expect(card).toBeVisible();
    await expect(
      window.locator('[data-sidebar-indicator="waiting"]', { hasText: "Approve" }),
    ).toHaveCount(1);
    const records = window.getByTestId("question-record");
    await expect(records).toHaveCount(1);
    await expect(records).toContainText("Waiting for your answer");
    await expect(window.getByTestId("transcript").getByTestId("thread-message-row")).toHaveCount(0);

    await barrier(window, 1);
    expect(forThread((await requests()).slice(noted), "start approve")).toHaveLength(0);

    // Only a thread waiting on a card: a quit shows no prompt.
    const exitCode = new Promise<number | null>((resolve) =>
      second.electronApp.process().once("exit", (code) => resolve(code)),
    );
    const promptLog = join(logDir, "quit-prompts.log");
    await second.electronApp.evaluate(({ app, dialog }, file) => {
      (globalThis as { __piQuitPromptAnswered?: boolean }).__piQuitPromptAnswered = true;
      dialog.showMessageBox = (async () => {
        process.getBuiltinModule("node:fs").appendFileSync(file, "prompt\n");
        return { response: 1, checkboxChecked: false };
      }) as never;
      setTimeout(() => app.quit(), 0);
    }, promptLog);
    expect(await exitCode).toBe(0);
    expect(await readFile(promptLog, "utf8").catch(() => "")).toBe("");
  } finally {
    await second.close().catch(() => {});
  }

  const third = await launch();
  try {
    const window = await third.firstWindow();
    await selectSession(window, "Approve");
    const card = window.getByRole("region", { name: "Approve design: Kept" });
    await expect(card).toHaveCount(1);
    await expect(window.getByTestId("question-record")).toHaveCount(1);
    await barrier(window, 2);
    expect(forThread((await requests()).slice(noted), "start approve")).toHaveLength(0);

    const other = await selectedRef(window);
    await selectSession(window, "Approve");
    const approve = await selectedRef(window);
    const sent = await runOrchestrationRuntimeTool(third, {
      toolName: "send_message_to_thread",
      toolCallId: "restored-cards-held-1",
      sessionRef: other,
      params: { thread_id: `${approve.workspaceId}:${approve.sessionId}`, message: "Held note 5N" },
    });
    expect(sent.details?.status).toBe("queued");

    await answerCard(window, "Confirm", undefined, card);
    await expect
      .poll(async () => forThread((await requests()).slice(noted), "start approve").length)
      .toBeGreaterThan(0);
    const answerRequest = forThread((await requests()).slice(noted), "start approve")[0]!;
    const lastMessage = answerRequest.messages[answerRequest.messages.length - 1]!;
    expect(lastMessage.text).toContain("Approve design: Kept");
    expect(lastMessage.text).toContain("Confirm");
    const row = window.getByTestId("transcript").getByTestId("thread-message-row");
    await expect(row.first()).toBeVisible();
    await expect(row.first().getByTestId("message-project-origin")).toHaveText("From the app");

    await expect.poll(async () => (await lines("approvals.jsonl")).length).toBe(1);
    expect(await lines("approvals.jsonl")).toEqual([{ approved: true }]);
    await expect(window.getByRole("region", { name: "Approve design: Kept" })).toHaveCount(0);
    await expect
      .poll(async () =>
        forThread((await requests()).slice(noted), "start approve").some((r) =>
          r.messages.some((m) => m.role === "toolResult" && m.text === "approved"),
        ),
      )
      .toBe(true);
    await expect
      .poll(async () =>
        forThread((await requests()).slice(noted), "start approve").some((r) =>
          r.messages.some((m) => m.text.includes("Held note 5N")),
        ),
      )
      .toBe(true);
    const last = forThread(await requests(), "start approve").at(-1)!;
    const texts = last.messages.map((m) => m.text);
    expect(texts.filter((text) => text.includes("Held note 5N"))).toHaveLength(1);
    const answerIndex = texts.findIndex((text) => text.includes("The user answered a card"));
    const heldIndex = texts.findIndex((text) => text.includes("Held note 5N"));
    expect(answerIndex).toBeGreaterThanOrEqual(0);
    expect(heldIndex).toBeGreaterThan(answerIndex);
  } finally {
    await third.close();
  }
});

test("startup goes on when the catalog cannot be written", async () => {
  test.skip(
    process.platform !== "darwin",
    "Only macOS can make the catalog file refuse a rename without root.",
  );
  test.setTimeout(240_000);
  const { launch, workspacePath, openMarks, userDataDir } = await setup();

  const first = await launch();
  try {
    const window = await first.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Reask take fails");
    await sendComposer(window, "start pick");
    await expect(window.getByRole("region", { name: "Which database?" })).toBeVisible();
    await expect.poll(openMarks).toBe(1);
  } finally {
    await first.close();
  }

  const path = join(userDataDir, "catalogs.json");
  execFileSync("/usr/bin/chflags", ["uchg", path]);
  try {
    const second = await launch();
    try {
      const window = await second.firstWindow();
      const state = await getDesktopState(window);
      expect(state.startupDiagnostics ?? []).toEqual([]);
      expect(state.workspaces.map((entry) => entry.path)).toContain(workspacePath);
    } finally {
      await second.close();
    }
  } finally {
    execFileSync("/usr/bin/chflags", ["nouchg", path]);
  }
});
