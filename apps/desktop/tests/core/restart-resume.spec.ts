import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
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
import { selectedRef } from "../helpers/stop-work-rig";
import { answerCard } from "../helpers/question-cards";

const PROVIDER_ID = "restart-test";
const MODEL_ID = "scripted";
const NOTE = "Resumed after pi-gui stopped: the current step was cut off before it finished.";

const extensionSource = (logDir: string) => String.raw`
import { appendFileSync, existsSync } from "node:fs";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

const LOG = ${JSON.stringify(logDir)};

const textOf = (message) =>
  typeof message.content === "string"
    ? message.content
    : message.content.filter((part) => part.type === "text").map((part) => part.text).join("");

export default function restart(pi) {
  pi.registerProvider("restart-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "restart-test",
    models: [{
      id: "scripted",
      name: "Scripted restart",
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
      else if (text.startsWith("start pick") || text.includes("Which database?")) content = call("pick_db");
      else if (text.startsWith("start approve") || text.includes("Approve design: Kept")) content = call("approve_design");
      else if (text.startsWith("start slow")) content = call("slow_step");
      else if (text.startsWith("say ")) content = [{ type: "text", text: "said: " + text.slice(4) }];
      else if (text.includes("Resumed after pi-gui stopped")) content = [{ type: "text", text: "Continued." }];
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
      return {
        content: [{
          type: "text",
          text: choice ? "picked " + choice : "The user closed the question without picking an option.",
        }],
        details: {},
      };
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
  pi.registerTool({
    name: "slow_step",
    label: "Slow step",
    description: "Waits until the gate file is removed",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal) {
      appendFileSync(LOG + "/slow.jsonl", JSON.stringify({ started: true }) + "\n");
      while (existsSync(LOG + "/gate") && !signal?.aborted) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return { content: [{ type: "text", text: "slow done" }], details: {} };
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
  const logDir = await makeUserDataDir("restart-log-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("restart-resume");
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
  await writeProjectExtension(workspacePath, "restart.ts", extensionSource(logDir));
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

const countOf = (text: string, part: string) => text.split(part).length - 1;

test("after a kill only the thread cut off mid-step continues and a waiting card comes back once per launch", async () => {
  test.setTimeout(300_000);
  const { launch, workspacePath, requests, lines, openMarks, logDir, userDataDir } = await setup();
  await writeFile(join(logDir, "gate"), "closed");

  const first = await launch();
  let noted = 0;
  try {
    const window = await first.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Idle");
    await sendComposer(window, "say idle");
    await expect(window.getByText("said: idle")).toBeVisible();
    await createNamedThread(window, "Waiting");
    await sendComposer(window, "start pick");
    const card = window.getByRole("region", { name: "Which database?" });
    await expect(card).toBeVisible();
    await expect.poll(openMarks).toBe(1);
    await card.getByRole("checkbox", { name: "SQLite", exact: true }).click();
    await createNamedThread(window, "Working");
    await sendComposer(window, "start slow");
    await expect.poll(async () => (await lines("slow.jsonl")).length).toBe(1);
    noted = (await requests()).length;
    await killApp(first);
  } catch (error) {
    await first.close().catch(() => {});
    throw error;
  }

  const second = await launch();
  try {
    const window = await second.firstWindow();
    await expect
      .poll(async () => forThread((await requests()).slice(noted), "start slow").length)
      .toBe(1);
    const resumed = forThread((await requests()).slice(noted), "start slow")[0]!;
    const last = resumed.messages[resumed.messages.length - 1]!;
    expect(countOf(last.text, NOTE)).toBe(1);
    await window.waitForTimeout(5_000);
    const after = (await requests()).slice(noted);
    expect(forThread(after, "say idle")).toHaveLength(0);
    expect(forThread(after, "start pick")).toHaveLength(0);
    expect(forThread(after, "start slow")).toHaveLength(1);

    await selectSession(window, "Waiting");
    const card = window.getByRole("region", { name: "Which database?" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("checkbox", { name: "Postgres", exact: true })).toBeVisible();
    await expect(card.getByRole("checkbox", { name: "SQLite", exact: true })).toBeVisible();
    await expect(card.getByRole("checkbox", { checked: true })).toHaveCount(0);
    await expect(
      window.locator('[data-sidebar-indicator="waiting"]', { hasText: "Waiting" }),
    ).toHaveCount(1);
    const records = window.getByTestId("question-record");
    await expect(records).toHaveCount(1);
    await expect(records).toContainText("Waiting for your answer");
    await expect(window.getByTestId("transcript").getByTestId("thread-message-row")).toHaveCount(0);
    expect(await openMarks()).toBe(1);

    await rm(join(logDir, "gate"), { force: true });
    await expect(window.getByTestId("runtime-status")).toHaveCount(0);
  } catch (error) {
    await second.close().catch(() => {});
    throw error;
  }
  // The continued step ends with a final reply; a quit then shows no prompt and exits cleanly.
  const secondWindow = await second.firstWindow();
  await selectSession(secondWindow, "Working");
  await expect(secondWindow.getByText("Continued.")).toBeVisible();
  await secondWindow.evaluate(() => undefined);
  const quit = await second.electronApp.evaluate(async ({ app, dialog }) => {
    let prompts = 0;
    dialog.showMessageBox = (async () => {
      prompts += 1;
      return { response: 1, checkboxChecked: false };
    }) as never;
    const exited = new Promise<number>((resolve) => app.once("will-quit", () => resolve(prompts)));
    app.quit();
    return exited;
  });
  expect(quit).toBe(0);
  await second.close().catch(() => {});

  const third = await launch();
  try {
    const window = await third.firstWindow();
    const before = (await requests()).length;
    await selectSession(window, "Waiting");
    await expect(window.getByRole("region", { name: "Which database?" })).toHaveCount(1);
    await expect(window.getByTestId("question-record")).toHaveCount(1);
    await window.waitForTimeout(5_000);
    const after = (await requests()).slice(before);
    expect(after.filter((r) => r.thread === "say idle" || r.thread === "start pick")).toHaveLength(
      0,
    );
    expect(existsSync(userDataDir)).toBe(true);
  } finally {
    await third.close();
  }
});

test("the answer to a card shown again reaches its thread as a message and the same card asked again takes it", async () => {
  test.setTimeout(300_000);
  const { launch, workspacePath, requests, lines, openMarks } = await setup();

  const first = await launch();
  let noted = 0;
  try {
    const window = await first.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Sender");
    await createNamedThread(window, "Kept");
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
    await selectSession(window, "Sender");
    const sender = await selectedRef(window);
    await selectSession(window, "Kept");
    const kept = await selectedRef(window);
    const card = window.getByRole("region", { name: "Approve design: Kept" });
    await expect(card).toBeVisible();
    const sent = await runOrchestrationRuntimeTool(second, {
      toolName: "send_message_to_thread",
      toolCallId: "restart-resume-held-1",
      sessionRef: sender,
      params: { thread_id: `${kept.workspaceId}:${kept.sessionId}`, message: "Held note 5N" },
    });
    expect(sent.details?.status).toBe("queued");
    await window.waitForTimeout(1_500);
    expect((await requests()).length).toBe(noted);

    await answerCard(window, "Confirm", undefined, card);
    await expect.poll(async () => (await requests()).slice(noted).length).toBeGreaterThan(0);
    const answerRequest = (await requests())[noted]!;
    const lastMessage = answerRequest.messages[answerRequest.messages.length - 1]!;
    expect(lastMessage.role).toBe("user");
    expect(lastMessage.text).toContain("Approve design: Kept");
    expect(lastMessage.text).toContain("Confirm");
    const row = window.getByTestId("transcript").getByTestId("thread-message-row");
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId("message-project-origin")).toHaveText("From pi-gui");

    await expect.poll(async () => (await lines("approvals.jsonl")).length).toBe(1);
    expect(await lines("approvals.jsonl")).toEqual([{ approved: true }]);
    await expect(window.getByRole("region", { name: "Approve design: Kept" })).toHaveCount(0);
    await expect
      .poll(async () =>
        (await requests())
          .slice(noted)
          .some((r) => r.messages.some((m) => m.role === "toolResult" && m.text === "approved")),
      )
      .toBe(true);
    await expect
      .poll(async () =>
        (await requests())
          .slice(noted)
          .some((r) => r.messages.some((m) => m.text.includes("Held note 5N"))),
      )
      .toBe(true);
    const final = (await requests()).filter((r) => r.thread === "start approve").at(-1)!;
    const texts = final.messages.map((m) => m.text);
    expect(texts.filter((text) => text.includes("Held note 5N"))).toHaveLength(1);
    const answerIndex = texts.findIndex((text) => text.includes("The user answered a card"));
    const heldIndex = texts.findIndex((text) => text.includes("Held note 5N"));
    expect(answerIndex).toBeGreaterThanOrEqual(0);
    expect(heldIndex).toBeGreaterThan(answerIndex);
  } finally {
    await second.close();
  }
});

test("startup goes on when the open question marks cannot be written", async () => {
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
