import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  selectSession,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";

const extensionSource = (logDir: string) => String.raw`
import { appendFileSync, existsSync } from "node:fs";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

const LOG = ${JSON.stringify(logDir)};

const textOf = (message) =>
  typeof message.content === "string"
    ? message.content
    : message.content.filter((part) => part.type === "text").map((part) => part.text).join("");

export default function toggle(pi) {
  pi.registerProvider("toggle-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "toggle-test",
    models: [{
      id: "scripted",
      name: "Scripted toggle",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, context) {
      const messages = context.messages.map((message) => ({ role: message.role, text: textOf(message) }));
      appendFileSync(LOG + "/requests.jsonl", JSON.stringify(messages) + "\n");
      const last = messages[messages.length - 1];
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
      const call = (name, args) => [{ type: "toolCall", id: "call_" + Date.now(), name, arguments: args }];
      let content;
      const words = last.text;
      if (words.startsWith("start ask")) {
        content = call("ask_user", { options: ["Postgres", "SQLite", "Files"].slice(0, words.includes("two") ? 2 : 3) });
      } else if (words.startsWith("start approve")) {
        content = call("approve_design", { tabs: words.includes("tabs") });
      } else if (words === "keep it small" || words === "neither, use files") {
        content = call("approve_design", { tabs: words === "keep it small" });
      } else {
        content = [{ type: "text", text: "Done." }];
      }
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
    name: "ask_user",
    label: "Ask user",
    description: "Ask the user to pick an option",
    parameters: { type: "object", properties: { options: { type: "array", items: { type: "string" } } } },
    async execute(_id, params, signal, _onUpdate, ctx) {
      // A test that needs a steer queued before the card opens creates hold-card first.
      if (existsSync(LOG + "/hold-card")) {
        appendFileSync(LOG + "/ask-started", "ready");
        for (let i = 0; i < 2000 && !existsSync(LOG + "/open-card"); i++)
          await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const choice = await ctx.ui.select("Which database?", params.options, { signal });
      return {
        content: [{
          type: "text",
          text: choice ? "picked " + choice : "The user closed the question without an answer.",
        }],
        details: {},
      };
    },
  });
  pi.registerTool({
    name: "approve_design",
    label: "Approve design",
    description: "Ask the user to approve the design",
    parameters: { type: "object", properties: { tabs: { type: "boolean" } } },
    async execute(_id, params, signal, _onUpdate, ctx) {
      const tabs = params.tabs
        ? [{ label: "Proposal", markdown: "The proposal." }, { label: "Design", markdown: "The design." }]
        : undefined;
      const approved = await ctx.ui.confirm("Approve design: Kept", "Summary", { signal, tabs });
      appendFileSync(LOG + "/approvals.jsonl", JSON.stringify({ approved }) + "\n");
      return { content: [{ type: "text", text: approved ? "approved" : "not approved" }], details: {} };
    },
  });
}
`;

type RequestMessage = { role: string; text: string };

async function setup() {
  const userDataDir = await makeUserDataDir();
  const logDir = await makeUserDataDir("toggle-log-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("question-card-toggle");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "toggle-test",
      defaultModel: "scripted",
      enabledModels: ["toggle-test/scripted"],
      packages: [],
      cacheWarming: "off",
      steeringMode: "one-at-a-time",
      compaction: { enabled: false },
    }),
  );
  await writeProjectExtension(workspacePath, "toggle.ts", extensionSource(logDir));
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  const read = async <T>(name: string): Promise<T[]> => {
    try {
      return (await readFile(join(logDir, name), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as T);
    } catch {
      return [];
    }
  };
  return {
    harness,
    window,
    logDir,
    requests: () => read<RequestMessage[]>("requests.jsonl"),
    approvals: () => read<{ approved: boolean }>("approvals.jsonl"),
  };
}

async function sendComposer(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.click();
  await composer.fill(text);
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
}

const card = (window: Page): Locator => window.locator("[data-question-card]");
const row = (window: Page, name: string): Locator =>
  card(window).getByRole("checkbox", { name, exact: true });

test("a click ticks and unticks an option and never answers", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, approvals } = await setup();
  try {
    await createNamedThread(window, "Toggle ask");
    await sendComposer(window, "start ask");
    await expect(card(window)).toBeVisible();
    await expect(card(window).getByRole("checkbox")).toHaveCount(3);
    const send = card(window).getByTestId("question-card-send");
    await expect(send).toBeDisabled();
    await row(window, "Postgres").click();
    await expect(row(window, "Postgres")).toHaveAttribute("aria-checked", "true");
    await expect(row(window, "SQLite")).toHaveAttribute("aria-checked", "false");
    await expect(row(window, "Files")).toHaveAttribute("aria-checked", "false");
    await expect(send).toBeEnabled();
    await row(window, "SQLite").click();
    await expect(row(window, "Postgres")).toHaveAttribute("aria-checked", "false");
    await expect(row(window, "SQLite")).toHaveAttribute("aria-checked", "true");
    await row(window, "SQLite").click();
    for (const name of ["Postgres", "SQLite", "Files"]) {
      await expect(row(window, name)).toHaveAttribute("aria-checked", "false");
    }
    await expect(send).toBeDisabled();
    await expect(card(window)).toBeVisible();
    const askRequests = (await requests()).length;

    await createNamedThread(window, "Toggle approve");
    await sendComposer(window, "start approve");
    await expect(card(window)).toBeVisible();
    await expect(card(window).getByRole("checkbox")).toHaveCount(1);
    await row(window, "Confirm").click();
    await expect(row(window, "Confirm")).toHaveAttribute("aria-checked", "true");
    await row(window, "Confirm").click();
    await expect(row(window, "Confirm")).toHaveAttribute("aria-checked", "false");
    await expect(card(window)).toBeVisible();

    await selectSession(window, "Toggle ask");
    await expect(card(window)).toBeVisible();
    await expect(card(window)).toContainText("Which database?");
    // The model got its two starting requests and nothing after the cards opened.
    expect((await requests()).length).toBe(askRequests + 1);
    expect(await approvals()).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("options can be ticked and sent with the keyboard alone", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests } = await setup();
  try {
    await createNamedThread(window, "Toggle keys");
    await sendComposer(window, "start ask two");
    await expect(card(window).getByRole("checkbox")).toHaveCount(2);
    await row(window, "Postgres").focus();
    await window.keyboard.press("Tab");
    await window.keyboard.press("Space");
    await expect(row(window, "SQLite")).toHaveAttribute("aria-checked", "true");
    await expect(row(window, "Postgres")).toHaveAttribute("aria-checked", "false");
    await window.keyboard.press("Tab");
    await expect(card(window).getByTestId("question-card-text")).toBeFocused();
    await window.keyboard.type("small data");
    await window.keyboard.press("Enter");
    await expect(card(window)).toHaveCount(0);
    await expect
      .poll(async () => {
        const all = await requests();
        return all[all.length - 1]?.slice(-2);
      })
      .toEqual([
        { role: "toolResult", text: "picked SQLite" },
        { role: "user", text: "small data" },
      ]);
  } finally {
    await harness.close();
  }
});

test("send delivers the ticked option and the typed text together", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, approvals } = await setup();
  try {
    await createNamedThread(window, "Toggle send");
    await sendComposer(window, "start ask two");
    await expect(card(window)).toBeVisible();
    const composer = window.getByTestId("composer");
    await composer.fill("draft text");
    await answerCard(window, "SQLite", "keep it small");
    await expect(card(window).getByRole("checkbox", { name: "Confirm" })).toBeVisible();
    await expect
      .poll(async () => (await requests()).at(-1)?.slice(-2))
      .toEqual([
        { role: "toolResult", text: "picked SQLite" },
        { role: "user", text: "keep it small" },
      ]);
    await expect(window.getByTestId("question-record").last().getByRole("tab")).toHaveCount(2);
    await expect(card(window).getByRole("tab")).toHaveCount(0);
    await answerCard(window, "Confirm", "rename the flag");
    await expect(card(window)).toHaveCount(0);
    await expect
      .poll(async () => (await requests()).at(-1)?.slice(-2))
      .toEqual([
        { role: "toolResult", text: "approved" },
        { role: "user", text: "rename the flag" },
      ]);
    expect(await approvals()).toEqual([{ approved: true }]);
    await expect(composer).toHaveValue("draft text");
  } finally {
    await harness.close();
  }
});

test("text alone closes the card unanswered and reaches the thread as a reply", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, approvals } = await setup();
  try {
    await createNamedThread(window, "Toggle text");
    await sendComposer(window, "start ask two");
    await expect(card(window)).toBeVisible();
    await answerCard(window, undefined, "neither, use files");
    await expect
      .poll(async () => (await requests()).at(-1)?.slice(-2))
      .toEqual([
        { role: "toolResult", text: "The user closed the question without an answer." },
        { role: "user", text: "neither, use files" },
      ]);
    await expect(card(window)).toBeVisible();
    await expect(card(window)).toContainText("Approve design: Kept");
    await answerCard(window, undefined, "not like this");
    await expect.poll(async () => (await approvals()).length).toBe(1);
    expect(await approvals()).toEqual([{ approved: false }]);
    await expect
      .poll(async () => (await requests()).at(-1)?.at(-1))
      .toEqual({ role: "user", text: "not like this" });
    await expect(card(window)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("card option and text reach one model request even with an earlier steer", async () => {
  test.setTimeout(180_000);
  const { harness, window, logDir, requests } = await setup();
  try {
    await writeFile(join(logDir, "hold-card"), "1");
    await createNamedThread(window, "Steer ordering");
    await sendComposer(window, "start ask two");
    await expect
      .poll(() => readFile(join(logDir, "ask-started"), "utf8").catch(() => ""))
      .toBe("ready");
    const composer = window.getByTestId("composer");
    await composer.fill("prior steer");
    await composer.press("Control+Enter");
    await expect(composer).toHaveValue("");
    await writeFile(join(logDir, "open-card"), "go");
    await expect(card(window)).toBeVisible();
    await answerCard(window, "SQLite", "card note");
    await expect(card(window)).toHaveCount(0);
    await expect.poll(async () => (await requests()).length).toBeGreaterThanOrEqual(3);
    const withAnswer = (await requests()).find((request) =>
      request.some((entry) => entry.role === "toolResult" && entry.text === "picked SQLite"),
    );
    expect(
      withAnswer?.filter((entry) => entry.role === "user").map((entry) => entry.text),
    ).toContain("card note");
  } finally {
    await harness.close();
  }
});
