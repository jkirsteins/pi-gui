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
  seedAgentDir,
  selectSession,
  waitForWorkspaceByPath,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";

const PROVIDER_ID = "reask-test";
const MODEL_ID = "scripted";

const extensionSource = (logDir: string) => String.raw`
import { appendFileSync } from "node:fs";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

const LOG = ${JSON.stringify(logDir)};

export default function reask(pi) {
  pi.registerProvider("reask-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "reask-test",
    models: [{
      id: "scripted",
      name: "Scripted reask",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, context) {
      const last = context.messages[context.messages.length - 1];
      const text = typeof last.content === "string"
        ? last.content
        : last.content.filter((part) => part.type === "text").map((part) => part.text).join("");
      appendFileSync(LOG + "/requests.jsonl", JSON.stringify({ role: last.role, text }) + "\n");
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
      let content;
      if (last.role === "toolResult") content = [{ type: "text", text: "Done: " + text }];
      else if (text.startsWith("start pick") || text.includes("Which database?")) content = call("pick_db");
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
      const approved = await ctx.ui.confirm("Approve design: Kept", "Summary", { signal });
      appendFileSync(LOG + "/approvals.jsonl", JSON.stringify({ approved }) + "\n");
      return { content: [{ type: "text", text: approved ? "approved" : "not approved" }], details: {} };
    },
  });
}
`;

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
  const logDir = await makeUserDataDir("reask-log-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("reask-after-restart");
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
  await writeProjectExtension(workspacePath, "reask.ts", extensionSource(logDir));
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
  const requests = async () => (await lines("requests.jsonl")) as { role: string; text: string }[];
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
  return { launch, workspacePath, lines, requests, openMarks, userDataDir };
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

test("a choice open when the app is killed is asked again after launch", async () => {
  test.setTimeout(240_000);
  const { launch, workspacePath, requests, openMarks } = await setup();

  const first = await launch();
  let noted = 0;
  try {
    const window = await first.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Reask kill");
    await sendComposer(window, "start pick");
    await expect(window.getByRole("region", { name: "Which database?" })).toBeVisible();
    await expect.poll(openMarks).toBe(1);
    // A tick and typed text that were not sent are not kept.
    const cut = window.getByRole("region", { name: "Which database?" });
    await cut.getByRole("checkbox", { name: "SQLite", exact: true }).click();
    await cut.getByTestId("question-card-text").fill("half done");
    noted = (await requests()).length;
    await killApp(first);
  } catch (error) {
    await first.close().catch(() => {});
    throw error;
  }

  const second = await launch();
  try {
    const window = await second.firstWindow();
    await selectSession(window, "Reask kill");
    await expect(window.getByRole("region", { name: "Which database?" })).toBeVisible();
    await expect
      .poll(async () => {
        const after = (await requests()).slice(noted);
        return after.filter((entry) => entry.role === "user");
      })
      .toHaveLength(1);
    const after = (await requests()).slice(noted);
    const text = after.find((entry) => entry.role === "user")!.text;
    for (const part of ["Which database?", "Postgres", "did not answer", "set_stage"]) {
      expect(text).toContain(part);
    }
    const transcript = window.getByTestId("transcript");
    const noticeRow = transcript.getByTestId("thread-message-row");
    await expect(noticeRow).toHaveCount(1);
    await expect(noticeRow.getByTestId("message-project-origin")).toHaveText("From pi-gui");
    await noticeRow.getByTestId("thread-message-toggle").click();
    await expect(noticeRow.getByTestId("thread-message-open")).toHaveCount(0);
    await expect(
      transcript.locator(".timeline-item__bubble", { hasText: "did not answer" }),
    ).toHaveCount(0);
    const clicked = (await requests()).length;
    const reasked = window.getByRole("region", { name: "Which database?" });
    await expect(reasked.getByRole("checkbox", { checked: true })).toHaveCount(0);
    await expect(reasked.getByTestId("question-card-text")).toHaveValue("");
    await answerCard(window, "Postgres", undefined, reasked);
    await expect.poll(async () => (await requests()).length).toBeGreaterThan(clicked);
    expect((await requests())[clicked]).toEqual({ role: "toolResult", text: "picked Postgres" });
  } finally {
    await second.close();
  }
});

test("an approval open when the app quits is asked again once and only a new card approves", async () => {
  test.setTimeout(300_000);
  const { launch, workspacePath, requests, lines, openMarks } = await setup();

  const first = await launch();
  let noted = 0;
  try {
    const window = await first.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Reask quit");
    await sendComposer(window, "start approve");
    await expect(window.getByRole("region", { name: "Approve design: Kept" })).toBeVisible();
    await expect.poll(openMarks).toBe(1);
    noted = (await requests()).length;
  } finally {
    await first.close();
  }

  const second = await launch();
  let before = 0;
  try {
    const window = await second.firstWindow();
    await selectSession(window, "Reask quit");
    await expect(window.getByRole("region", { name: "Approve design: Kept" })).toBeVisible();
    await expect
      .poll(async () => (await requests()).slice(noted).filter((e) => e.role === "user"))
      .toHaveLength(1);
    const text = (await requests()).slice(noted).find((e) => e.role === "user")!.text;
    expect(text).toContain("Approve design: Kept");
    expect(text).toContain("Nothing was approved");
    await answerCard(window, "Confirm");
    await expect.poll(async () => (await lines("approvals.jsonl")).length).toBe(2);
    expect(await lines("approvals.jsonl")).toEqual([{ approved: false }, { approved: true }]);
    await expect(window.getByText("Done: approved")).toBeVisible();
    before = (await requests()).length;
  } finally {
    await second.close();
  }

  const third = await launch();
  try {
    const window = await third.firstWindow();
    await selectSession(window, "Reask quit");
    await expect(window.getByTestId("runtime-status")).toHaveCount(0);
    await sendComposer(window, "say barrier");
    await expect(window.getByText("said: barrier")).toBeVisible();
    const after = (await requests()).slice(before);
    expect(after).toEqual([{ role: "user", text: "say barrier" }]);
    expect(await lines("approvals.jsonl")).toHaveLength(2);
  } finally {
    await third.close();
  }
});

test("startup goes on when the open question marks cannot be taken", async () => {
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
