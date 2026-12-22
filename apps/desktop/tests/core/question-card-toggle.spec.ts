import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  createNamedThread,
  getDesktopState,
  type DesktopHarness,
  type PiAppWindow,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcCalls,
  releaseMainIpc,
  seedAgentDir,
  selectSession,
  dropFilesOnComposer,
  slowMainIpc,
  waitForMainIpcCalls,
  waitForMainIpcReplies,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";
import { dragSelect } from "../helpers/annotations";
import { answerCard } from "../helpers/question-cards";

const extensionSource = (logDir: string) => String.raw`
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

const LOG = ${JSON.stringify(logDir)};

let idleAsk = false;

function logIdle(choice) {
  let requestsBefore = 0;
  try {
    requestsBefore = readFileSync(LOG + "/requests.jsonl", "utf8").split("\n").filter(Boolean).length;
  } catch {}
  appendFileSync(LOG + "/idle.jsonl", JSON.stringify({ choice: choice ?? null, requestsBefore }) + "\n");
}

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
      if (words === "start idle ask") {
        idleAsk = true;
        content = [{ type: "text", text: "Asking about the database." }];
      } else if (words.startsWith("start ask")) {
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
  pi.on("agent_settled", (_event, ctx) => {
    if (!idleAsk) return;
    idleAsk = false;
    void ctx.ui.select("Which database?", ["Postgres", "SQLite"]).then(logIdle);
  });
  pi.registerCommand("wait-ask", {
    description: "Ask a question and wait for it",
    handler: async (_args, ctx) => {
      logIdle(await ctx.ui.select("Waiting command question", ["One", "Two"]));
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
    idle: () => read<{ choice: string | null; requestsBefore: number }>("idle.jsonl"),
    workspacePath,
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
    const send = window.getByTestId("send");
    await row(window, "Postgres").click();
    await expect(row(window, "Postgres")).toHaveAttribute("aria-checked", "true");
    await expect(row(window, "SQLite")).toHaveAttribute("aria-checked", "false");
    await expect(row(window, "Files")).toHaveAttribute("aria-checked", "false");
    await row(window, "SQLite").click();
    await expect(row(window, "Postgres")).toHaveAttribute("aria-checked", "false");
    await expect(row(window, "SQLite")).toHaveAttribute("aria-checked", "true");
    await row(window, "SQLite").click();
    for (const name of ["Postgres", "SQLite", "Files"]) {
      await expect(row(window, name)).toHaveAttribute("aria-checked", "false");
    }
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
    await expect(card(window).getByTestId("extension-dialog-cancel")).toBeFocused();
    await window.keyboard.press("Tab");
    await expect(window.getByTestId("composer")).toBeFocused();
    await window.keyboard.type("small data");
    await window.keyboard.press("Enter");
    await expect(card(window)).toHaveCount(0);
    await expect(window.getByTestId("composer")).toHaveValue("");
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
    await answerCard(window, "SQLite", "keep it small");
    await expect(card(window).getByRole("checkbox", { name: "Confirm" })).toBeVisible();
    await expect(composer).toHaveValue("");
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
    await expect(composer).toHaveValue("");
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
    await expect(window.getByTestId("composer")).toHaveValue("");
    await expect
      .poll(async () => (await requests()).at(-1)?.slice(-2))
      .toEqual([
        { role: "toolResult", text: "The user closed the question without an answer." },
        { role: "user", text: "neither, use files" },
      ]);
    await expect(card(window)).toBeVisible();
    await expect(card(window)).toContainText("Approve design: Kept");
    await answerCard(window, undefined, "not like this");
    await expect(window.getByTestId("composer")).toHaveValue("");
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

const sendButton = (window: Page): Locator => window.getByTestId("send");

async function startIdleAsk(window: Page, name: string): Promise<void> {
  await createNamedThread(window, name);
  await sendComposer(window, "start idle ask");
  await expect(card(window)).toBeVisible();
  await expect(card(window)).toContainText("Which database?");
  await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
}

async function dropNotes(window: Page, workspacePath: string): Promise<void> {
  const file = join(workspacePath, "notes.txt");
  await writeFile(file, "some notes");
  await dropFilesOnComposer(window, [file], "composer-surface");
  await expect(window.locator(".composer-attachment--file")).toHaveCount(1);
}

async function annotate(window: Page, phrase: string, comment: string): Promise<void> {
  await dragSelect(window, phrase);
  await window.getByTestId("add-to-chat").click();
  const editor = window.getByTestId("annotation-editor").getByRole("textbox");
  await editor.fill(comment);
  await editor.press("Enter");
  await expect(window.getByTestId("annotation-chip")).toBeVisible();
}

async function expectAnsweredBefore(
  idle: () => Promise<{ choice: string | null; requestsBefore: number }[]>,
  requests: () => Promise<RequestMessage[][]>,
  includes: string,
): Promise<void> {
  const first = (await idle())[0];
  const all = await requests();
  const index = all.findIndex((request) => {
    const last = request.at(-1);
    return last?.role === "user" && last.text.includes(includes);
  });
  expect(index).toBeGreaterThanOrEqual(first!.requestsBefore);
}

const lastRequest = async (requests: () => Promise<RequestMessage[][]>) =>
  (await requests()).at(-1) ?? [];

test("the card and the message box share one border, one text field and one send button", async () => {
  test.setTimeout(180_000);
  const { harness, window } = await setup();
  try {
    await createNamedThread(window, "Toggle border");
    await sendComposer(window, "start ask two");
    const surface = window.getByTestId("composer-surface");
    await expect(surface.locator("[data-question-card]")).toBeVisible();
    await expect(surface.getByTestId("composer")).toBeVisible();
    await expect(surface.getByTestId("send")).toBeVisible();
    const inCard = card(window);
    await expect(inCard.locator("textarea")).toHaveCount(0);
    await expect(inCard.locator("input")).toHaveCount(0);
    await expect(inCard.getByTestId("question-card-send")).toHaveCount(0);
    await expect(inCard.getByRole("button", { name: "Send" })).toHaveCount(0);
    const cardBorders = await inCard.evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.borderTopWidth, style.borderLeftWidth, style.borderRightWidth];
    });
    expect(cardBorders).toEqual(["0px", "0px", "0px"]);
    const surfaceBorder = await surface.evaluate(
      (element) => getComputedStyle(element).borderTopWidth,
    );
    expect(surfaceBorder).not.toBe("0px");
    await expect(window.locator("footer.composer textarea")).toHaveCount(1);
  } finally {
    await harness.close();
  }
});

test("without a card the message box sends as before", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests } = await setup();
  try {
    await createNamedThread(window, "Toggle plain");
    await sendComposer(window, "start ask two");
    await answerCard(window, "Postgres");
    await expect(card(window)).toHaveCount(0);
    await expect(
      window.getByTestId("composer-surface").locator("[data-question-card]"),
    ).toHaveCount(0);
    await expect(window.getByTestId("composer-surface")).not.toHaveClass(
      /composer__surface--question/,
    );
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await expect(sendButton(window)).toBeDisabled();
    const composer = window.getByTestId("composer");
    await composer.fill("hello");
    await composer.press("Enter");
    await expect(composer).toHaveValue("");
    await expect
      .poll(async () => (await lastRequest(requests)).at(-1))
      .toEqual({ role: "user", text: "hello" });
  } finally {
    await harness.close();
  }
});

test("a ticked option alone sends instead of stopping a running thread", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests } = await setup();
  try {
    await createNamedThread(window, "Toggle tick");
    await sendComposer(window, "start ask two");
    await expect(card(window)).toBeVisible();
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");
    await row(window, "SQLite").click();
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await expect(sendButton(window)).toBeEnabled();
    await row(window, "SQLite").click();
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");
    await row(window, "SQLite").click();
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await expect(sendButton(window)).toBeEnabled();
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect
      .poll(async () => (await lastRequest(requests)).at(-1))
      .toEqual({ role: "toolResult", text: "picked SQLite" });
  } finally {
    await harness.close();
  }
});

test("in an idle thread send delivers the ticked option and then the typed text", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, idle } = await setup();
  try {
    await startIdleAsk(window, "Idle both");
    await expect(sendButton(window)).toBeDisabled();
    await row(window, "SQLite").click();
    await expect(sendButton(window)).toBeEnabled();
    await window.getByTestId("composer").fill("use the small one");
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect(window.getByTestId("composer")).toHaveValue("");
    await expect.poll(async () => (await idle()).map((entry) => entry.choice)).toEqual(["SQLite"]);
    await expect
      .poll(async () => (await lastRequest(requests)).at(-1))
      .toEqual({ role: "user", text: "use the small one" });
    await expectAnsweredBefore(idle, requests, "use the small one");
  } finally {
    await harness.close();
  }
});

test("in an idle thread text alone closes the card unanswered and is sent as a new message", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, idle } = await setup();
  try {
    await startIdleAsk(window, "Idle text");
    const composer = window.getByTestId("composer");
    await composer.fill("neither, ask me later");
    await composer.press("Enter");
    await expect(card(window)).toHaveCount(0);
    await expect(composer).toHaveValue("");
    await expect.poll(async () => (await idle()).map((entry) => entry.choice)).toEqual([null]);
    await expect
      .poll(async () => (await lastRequest(requests)).at(-1))
      .toEqual({ role: "user", text: "neither, ask me later" });
    await expectAnsweredBefore(idle, requests, "neither, ask me later");
  } finally {
    await harness.close();
  }
});

test("in a running thread a ticked option, text and a file reach the model in one request", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, workspacePath } = await setup();
  try {
    await createNamedThread(window, "Run file");
    await sendComposer(window, "start ask two");
    await expect(card(window)).toBeVisible();
    await dropNotes(window, workspacePath);
    await answerCard(window, "SQLite", "see the notes");
    await expect(card(window)).toHaveCount(0);
    await expect(window.getByTestId("composer")).toHaveValue("");
    await expect(window.locator(".composer-attachment")).toHaveCount(0);
    await expect
      .poll(async () => (await lastRequest(requests)).slice(-2).map((entry) => entry.role))
      .toEqual(["toolResult", "user"]);
    const last = await lastRequest(requests);
    expect(last.at(-2)?.text).toBe("picked SQLite");
    expect(last.at(-1)?.text).toContain("notes.txt");
    expect(last.at(-1)?.text).toContain("see the notes");
  } finally {
    await harness.close();
  }
});

test("in an idle thread a ticked option and a file are sent after the answer", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, idle, workspacePath } = await setup();
  try {
    await startIdleAsk(window, "Idle file");
    await dropNotes(window, workspacePath);
    await answerCard(window, "SQLite");
    await expect(card(window)).toHaveCount(0);
    await expect(window.locator(".composer-attachment")).toHaveCount(0);
    await expect.poll(async () => (await idle()).map((entry) => entry.choice)).toEqual(["SQLite"]);
    await expect
      .poll(async () => {
        const last = await lastRequest(requests);
        return last.at(-1)?.role === "user" && last.at(-1)?.text.includes("notes.txt");
      })
      .toBe(true);
    await expectAnsweredBefore(idle, requests, "notes.txt");
  } finally {
    await harness.close();
  }
});

test("a file alone closes the card unanswered and reaches the thread as a reply", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, workspacePath } = await setup();
  try {
    await createNamedThread(window, "Run file alone");
    await sendComposer(window, "start ask two");
    await expect(card(window)).toBeVisible();
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");
    await dropNotes(window, workspacePath);
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await expect(sendButton(window)).toBeEnabled();
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect(window.locator(".composer-attachment")).toHaveCount(0);
    await expect
      .poll(async () => (await lastRequest(requests)).slice(-2).map((entry) => entry.role))
      .toEqual(["toolResult", "user"]);
    const last = await lastRequest(requests);
    expect(last.at(-2)?.text).toBe("The user closed the question without an answer.");
    expect(last.at(-1)?.text).toContain("notes.txt");
  } finally {
    await harness.close();
  }
});

test("in an idle thread a ticked option and an annotation are sent after the answer", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, idle } = await setup();
  try {
    await startIdleAsk(window, "Idle annotation");
    await annotate(window, "the database", "only the small one");
    await answerCard(window, "Postgres");
    await expect(card(window)).toHaveCount(0);
    await expect(window.getByTestId("annotation-chip")).toHaveCount(0);
    await expect
      .poll(async () => (await idle()).map((entry) => entry.choice))
      .toEqual(["Postgres"]);
    await expect
      .poll(async () => (await lastRequest(requests)).at(-1)?.text ?? "")
      .toContain("only the small one");
    await expectAnsweredBefore(idle, requests, "only the small one");
    const text = (await lastRequest(requests)).at(-1)?.text ?? "";
    expect(text.startsWith("<annotation>")).toBe(true);
    expect(text).toContain("the database");
  } finally {
    await harness.close();
  }
});

test("in an idle thread an annotation alone closes the card unanswered and is sent as a reply", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests, idle } = await setup();
  try {
    await startIdleAsk(window, "Idle annotation alone");
    await expect(sendButton(window)).toBeDisabled();
    await annotate(window, "the database", "ask me later");
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await expect(sendButton(window)).toBeEnabled();
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect(window.getByTestId("annotation-chip")).toHaveCount(0);
    await expect.poll(async () => (await idle()).map((entry) => entry.choice)).toEqual([null]);
    await expect
      .poll(async () => (await lastRequest(requests)).at(-1)?.text ?? "")
      .toContain("ask me later");
    await expectAnsweredBefore(idle, requests, "ask me later");
    const text = (await lastRequest(requests)).at(-1)?.text ?? "";
    expect(text.startsWith("<annotation>")).toBe(true);
    expect(text).toContain("the database");
  } finally {
    await harness.close();
  }
});

const heldReplies = (harness: Awaited<ReturnType<typeof setup>>["harness"], channel: string) =>
  harness.electronApp.evaluate((_electron, name) => {
    const store = globalThis as typeof globalThis & {
      __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, { heldResolvers: unknown[] }>;
    };
    return store.__PI_TEST_IPC_INVOKE_CONTROL__?.[name]?.heldResolvers.length ?? 0;
  }, channel);

test("a reply to a question closed meanwhile stays in the message box", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests } = await setup();
  try {
    await startIdleAsk(window, "Idle stale send");
    const composer = window.getByTestId("composer");
    const state = await getDesktopState(window);
    const workspaceId = state.selectedWorkspaceId!;
    const sessionId = state.selectedSessionId!;
    const requestId =
      state.sessionExtensionUiBySession[`${workspaceId}:${sessionId}`]!.pendingDialogs[0]!
        .requestId;
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], hold: true });
    await composer.fill("never delivered");
    await sendButton(window).click();
    await waitForMainIpcCalls(harness, desktopIpc.answerQuestionCard, 1);
    await window.evaluate(
      ({ workspaceId, sessionId, requestId }) =>
        (window as PiAppWindow).piApp!.respondToHostUiRequest(workspaceId, sessionId, {
          requestId,
          cancelled: true,
        }),
      { workspaceId, sessionId, requestId },
    );
    await expect(card(window)).toHaveCount(0);
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await waitForMainIpcReplies(harness, desktopIpc.answerQuestionCard, 1);
    await expect(composer).toHaveValue("never delivered");
    expect((await requests()).at(-1)?.at(-1)?.text).toBe("start idle ask");
    await expect(window.getByTestId("composer-action-errors")).toContainText(
      "closed before your answer reached it",
    );
  } finally {
    await harness.close();
  }
});

test("a reply cannot be sent twice while its answer is pending", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests } = await setup();
  try {
    await startIdleAsk(window, "Double reply");
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    const composer = window.getByTestId("composer");
    await composer.fill("only one copy");
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await expect(sendButton(window)).toBeDisabled();
    await composer.press("Enter");
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await expect(composer).toHaveValue("");
    await expect
      .poll(async () => (await requests()).filter((r) => r.at(-1)?.text === "only one copy").length)
      .toBe(1);
    await window.waitForTimeout(500);
    expect((await requests()).filter((r) => r.at(-1)?.text === "only one copy").length).toBe(1);
  } finally {
    await harness.close();
  }
});

test("Enter does not stop a running thread while an annotation-only answer is pending", async () => {
  test.setTimeout(180_000);
  const { harness, window } = await setup();
  try {
    await startIdleAsk(window, "Running annotation send");
    await card(window).getByTestId("extension-dialog-cancel").click();
    await expect(card(window)).toHaveCount(0);
    await sendComposer(window, "start ask two");
    await expect(card(window)).toContainText("Which database?");
    await annotate(window, "the database", "annotation-only reply");
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], hold: true });
    await sendButton(window).click();
    await waitForMainIpcCalls(harness, desktopIpc.answerQuestionCard, 1);
    await expect(window.getByTestId("annotation-chip")).toHaveCount(0);
    await expect(sendButton(window)).toBeDisabled();
    await slowMainIpc(harness, { channels: [desktopIpc.cancelCurrentRun], hold: true });
    await window.getByTestId("composer").press("Enter");
    await getDesktopState(window);
    const stops = await readMainIpcCalls(harness, desktopIpc.cancelCurrentRun);
    await releaseMainIpc(harness, desktopIpc.cancelCurrentRun);
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    expect(stops).toBe(0);
  } finally {
    await harness.close();
  }
});

test("a second off-screen answer on a thread is cleared while the first clear is pending", async () => {
  test.setTimeout(180_000);
  const { harness, window } = await setup();
  try {
    await createNamedThread(window, "Other workspace thread");
    await startIdleAsk(window, "Two answers thread");
    const composer = window.getByTestId("composer");
    await slowMainIpc(harness, {
      channels: [desktopIpc.clearAnsweredComposerDraft],
      holdReply: true,
    });
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    await composer.fill("first reply");
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await selectSession(window, "Other workspace thread");
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await expect.poll(() => heldReplies(harness, desktopIpc.clearAnsweredComposerDraft)).toBe(1);

    await selectSession(window, "Two answers thread");
    await sendComposer(window, "start idle ask");
    await expect(card(window)).toBeVisible();
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    await composer.fill("second reply");
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await selectSession(window, "Other workspace thread");
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);

    await expect.poll(() => heldReplies(harness, desktopIpc.clearAnsweredComposerDraft)).toBe(2);
    await releaseMainIpc(harness, desktopIpc.clearAnsweredComposerDraft);
    await selectSession(window, "Two answers thread");
    await expect(composer).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("an answer clears only the draft of the thread it was sent from", async () => {
  test.setTimeout(180_000);
  const { harness, window, idle } = await setup();
  try {
    await createNamedThread(window, "Other with draft");
    const composer = window.getByTestId("composer");
    await composer.fill("same draft");
    await startIdleAsk(window, "Answer pending");
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    await composer.fill("same draft");
    await sendButton(window).click();
    await expect.poll(async () => (await idle()).map((entry) => entry.choice)).toEqual([null]);
    await expect(card(window)).toHaveCount(0);
    await selectSession(window, "Other with draft");
    await expect(composer).toHaveValue("same draft");
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await waitForMainIpcReplies(harness, desktopIpc.answerQuestionCard, 1);
    await expect(composer).toHaveValue("same draft");
    await selectSession(window, "Answer pending");
    await expect(composer).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("Enter answers a card opened by a slash command that waits for it", async () => {
  test.setTimeout(180_000);
  const { harness, window, idle } = await setup();
  try {
    await createNamedThread(window, "Waiting slash command");
    const composer = window.getByTestId("composer");
    await sendComposer(window, "setup model");
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await composer.fill("/wait-ask");
    await sendButton(window).click();
    await expect(card(window)).toContainText("Waiting command question");
    await row(window, "Two").click();
    await composer.fill("note for the question");
    await expect(sendButton(window)).toBeEnabled();
    await composer.press("Enter");
    await expect(card(window)).toHaveCount(0);
    await expect(composer).toHaveValue("");
    await expect.poll(async () => (await idle()).map((entry) => entry.choice)).toEqual(["Two"]);
  } finally {
    await harness.close();
  }
});

const platformModifier = process.platform === "darwin" ? "meta" : "control";

async function waitForPiApp(window: Page): Promise<void> {
  await window.waitForLoadState("domcontentloaded");
  await window.waitForFunction(() => Boolean(globalThis.window.piApp), undefined, {
    timeout: 15_000,
  });
}

async function waitForWindowCount(harness: DesktopHarness, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        try {
          return await harness.electronApp.evaluate(
            ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
          );
        } catch (error) {
          const message = String(error);
          if (
            message.includes("context was destroyed") ||
            message.includes("Target page, context or browser has been closed")
          ) {
            return -1;
          }
          throw error;
        }
      },
      { timeout: 15_000 },
    )
    .toBe(count);
  await expect.poll(() => harness.electronApp.windows().length, { timeout: 15_000 }).toBe(count);
}

async function browserWindowIndexForPage(harness: DesktopHarness, source: Page): Promise<number> {
  const marker = `pi-gui-window-${Date.now()}-${Math.random()}`;
  await source.evaluate((value) => {
    Object.assign(window, { __piGuiTestWindowMarker: value });
  }, marker);
  const index = await harness.electronApp.evaluate(async ({ BrowserWindow }, value) => {
    const windows = BrowserWindow.getAllWindows();
    for (const [candidateIndex, candidateWindow] of windows.entries()) {
      const candidateMarker: unknown = await candidateWindow.webContents
        .executeJavaScript("window.__piGuiTestWindowMarker", true)
        .catch(() => undefined);
      if (candidateMarker === value) {
        return candidateIndex;
      }
    }
    return -1;
  }, marker);
  if (index === -1) {
    throw new Error("Expected source page to belong to the Electron app.");
  }
  return index;
}

async function openWindowViaShortcut(harness: DesktopHarness, source: Page): Promise<Page> {
  const existing = new Set(harness.electronApp.windows());
  const sourceIndex = await browserWindowIndexForPage(harness, source);
  await harness.electronApp.evaluate(
    ({ BrowserWindow }, payload) => {
      BrowserWindow.getAllWindows()[payload.sourceIndex]?.webContents.sendInputEvent({
        type: "keyDown",
        keyCode: "n",
        modifiers: [payload.modifier, "shift"],
      });
    },
    { sourceIndex, modifier: platformModifier },
  );
  await waitForWindowCount(harness, existing.size + 1);
  const opened = harness.electronApp.windows().find((candidate) => !existing.has(candidate));
  if (!opened) {
    throw new Error("Expected Shift+Cmd+N to create another Electron window.");
  }
  await waitForPiApp(opened);
  return opened;
}

test("a pending answer in another thread does not unlock this thread's reply", async () => {
  test.setTimeout(180_000);
  const { harness, window, requests } = await setup();
  try {
    await startIdleAsk(window, "Pending A");
    await startIdleAsk(window, "Pending B");
    const composer = window.getByTestId("composer");
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    await selectSession(window, "Pending A");
    await expect(card(window)).toBeVisible();
    await composer.fill("only A once");
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await expect(sendButton(window)).toBeDisabled();
    await selectSession(window, "Pending B");
    await expect(card(window)).toBeVisible();
    await composer.fill("only B once");
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(2);
    await selectSession(window, "Pending A");
    await expect(composer).toHaveValue("only A once");
    await expect(sendButton(window)).toBeDisabled();
    await composer.press("Enter");
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await expect(composer).toHaveValue("");
    await expect
      .poll(async () => (await requests()).filter((r) => r.at(-1)?.text === "only A once").length)
      .toBe(1);
    await window.waitForTimeout(500);
    expect((await requests()).filter((r) => r.at(-1)?.text === "only A once").length).toBe(1);
  } finally {
    await harness.close();
  }
});

test("an answer does not erase a newer draft saved by another window", async () => {
  test.setTimeout(180_000);
  const { harness, window } = await setup();
  try {
    await createNamedThread(window, "Other workspace thread");
    await startIdleAsk(window, "Shared answer thread");
    const second = await openWindowViaShortcut(harness, window);
    await selectSession(second, "Shared answer thread");
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    await window.getByTestId("composer").fill("first answer");
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await selectSession(window, "Other workspace thread");
    await second.getByTestId("composer").fill("new reply in the other window");
    await expect
      .poll(async () => (await getDesktopState(second)).composerDraft)
      .toBe("new reply in the other window");
    await slowMainIpc(harness, { channels: [desktopIpc.clearAnsweredComposerDraft] });
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await waitForMainIpcReplies(harness, desktopIpc.answerQuestionCard, 1);
    await waitForMainIpcCalls(harness, desktopIpc.clearAnsweredComposerDraft, 1);
    await waitForMainIpcReplies(harness, desktopIpc.clearAnsweredComposerDraft, 1);
    await selectSession(window, "Shared answer thread");
    await expect(window.getByTestId("composer")).toHaveValue("new reply in the other window");
  } finally {
    await harness.close();
  }
});

test("an off-screen answered draft with spaces around it is cleared", async () => {
  const { harness, window, requests } = await setup();
  try {
    await createNamedThread(window, "Other workspace thread");
    await startIdleAsk(window, "Padded draft thread");
    const composer = window.getByTestId("composer");
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    await composer.fill("  padded reply  ");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("  padded reply  ");
    await sendButton(window).click();
    await expect.poll(async () => (await requests()).at(-1)?.at(-1)?.text).toBe("padded reply");
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await selectSession(window, "Other workspace thread");
    await slowMainIpc(harness, { channels: [desktopIpc.clearAnsweredComposerDraft] });
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await waitForMainIpcReplies(harness, desktopIpc.clearAnsweredComposerDraft, 1);
    await selectSession(window, "Padded draft thread");
    await expect(composer).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("a newer draft that differs from the answer only in spaces is kept", async () => {
  const { harness, window } = await setup();
  try {
    await createNamedThread(window, "Other workspace thread");
    await startIdleAsk(window, "Shared answer thread");
    const second = await openWindowViaShortcut(harness, window);
    await selectSession(second, "Shared answer thread");
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    await window.getByTestId("composer").fill("  edited reply  ");
    await sendButton(window).click();
    await expect(card(window)).toHaveCount(0);
    await expect.poll(() => heldReplies(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await selectSession(window, "Other workspace thread");
    await second.getByTestId("composer").fill("edited reply");
    await expect
      .poll(async () => (await getDesktopState(second)).composerDraft)
      .toBe("edited reply");
    await slowMainIpc(harness, { channels: [desktopIpc.clearAnsweredComposerDraft] });
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await waitForMainIpcReplies(harness, desktopIpc.clearAnsweredComposerDraft, 1);
    await selectSession(window, "Shared answer thread");
    await expect(window.getByTestId("composer")).toHaveValue("edited reply");
  } finally {
    await harness.close();
  }
});

test("the conditional clear refuses malformed input", async () => {
  const { harness, window } = await setup();
  try {
    await startIdleAsk(window, "Validation draft");
    const state = await getDesktopState(window);
    const target = { workspaceId: state.selectedWorkspaceId!, sessionId: state.selectedSessionId! };
    await window.getByTestId("composer").fill("keep this text");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("keep this text");
    const errors = await window.evaluate(async (valid) => {
      const clear = (globalThis.window as PiAppWindow).piApp!.clearAnsweredComposerDraft as (
        target: unknown,
        sent: unknown,
      ) => Promise<unknown>;
      return await Promise.all(
        [
          [null, "keep this text"],
          [{ ...valid, sessionId: 7 }, "keep this text"],
          [valid, []],
        ].map(async ([target, sent]) =>
          clear(target, sent).then(
            () => "accepted",
            (error: unknown) => String(error),
          ),
        ),
      );
    }, target);
    expect(errors[0]).toContain("target must be an object");
    expect(errors[1]).toContain("target.sessionId must be a string");
    expect(errors[2]).toContain("sentDraft must be a string");
    expect((await getDesktopState(window)).composerDraft).toBe("keep this text");
  } finally {
    await harness.close();
  }
});
