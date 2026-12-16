import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type {
  AgentSessionRuntime,
  ExtensionAPI,
  ExtensionUIContext,
  ExtensionUIDialogOptions,
} from "@earendil-works/pi-coding-agent";
import { questionOf, sessionKey } from "@pi-gui/session-driver";
import type {
  HostUiRequest,
  HostUiResponse,
  SessionDriverEvent,
  SessionTranscriptItem,
  SessionTranscriptQuestion,
} from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { transcriptFromSession } from "../dist/session-supervisor-utils.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

function reply(model: Parameters<StreamFunction>[0], text: string) {
  const stream = createAssistantMessageEventStream();
  const message: AssistantMessage = {
    role: "assistant",
    content: [{ type: "text", text }],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 1,
      output: 1,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 2,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason: "stop",
    timestamp: Date.now(),
  };
  stream.push({ type: "start", partial: { ...message, content: [] } });
  stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
  stream.push({ type: "done", reason: "stop", message });
  return stream;
}

/** Real installed Pi and a real extension; only the provider is scripted. */
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-question-records-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(cwd);
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  // Run from inside the app, the process inherits its runtime role, which forbids catalog writes.
  const inherited = ["PI_GUI_PROCESS_ROLE", "PI_GUI_RUNTIME_CONFIG"].map(
    (key) => [key, process.env[key]] as const,
  );
  for (const [key] of inherited) delete process.env[key];
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], compaction: { enabled: false }, cacheWarming: "off" }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "question-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );

  let ui!: ExtensionUIContext;
  const contexts: unknown[][] = [];
  const events: SessionDriverEvent[] = [];
  const streamFunction: StreamFunction = (model, context) => {
    contexts.push([...context.messages]);
    return reply(model, `reply ${contexts.length}`);
  };
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...runtimeOptions,
        resourceLoaderOptions: {
          ...runtimeOptions.resourceLoaderOptions,
          extensionFactories: [
            ...(runtimeOptions.resourceLoaderOptions?.extensionFactories ?? []),
            (api: ExtensionAPI) => {
              api.on("session_start", (_event, ctx) => {
                ui = ctx.ui;
              });
            },
          ],
        },
      });
      runtime.session.agent.streamFunction = streamFunction;
      return runtime;
    },
  });
  const { ref } = await driver.createSession(
    { workspaceId: "question-workspace", path: cwd },
    { initialModel: { provider: "question-test", modelId: "scripted" } },
  );
  const unsubscribe = driver.subscribe(ref, (event) => {
    events.push(event);
  });
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  t.after(() => {
    for (const [key, value] of inherited) if (value !== undefined) process.env[key] = value;
  });

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (what: string, condition: () => boolean) => {
    for (let attempt = 0; attempt < 500; attempt += 1) {
      if (condition()) return;
      await sleep(10);
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  const requests = () =>
    events.flatMap((event) => (event.type === "hostUiRequest" ? [event.request] : []));
  const run = async (text: string) => {
    const before = events.filter((event) => event.type === "runCompleted").length;
    await driver.sendUserMessage(ref, { text });
    await until(
      "the run",
      () => events.filter((event) => event.type === "runCompleted").length > before,
    );
  };
  /** Waits for the next confirm or select request after `seen`, so a caller can answer it. */
  const nextQuestion = async (seen: number): Promise<HostUiRequest> => {
    let found: HostUiRequest | undefined;
    await until("a question request", () => {
      found = requests().filter((r) => r.kind === "confirm" || r.kind === "select")[seen];
      return found !== undefined;
    });
    return found!;
  };
  let asked = 0;
  const answer = async <T,>(
    start: () => Promise<T>,
    response: Omit<HostUiResponse, "requestId">,
  ) => {
    const pending = start();
    const request = await nextQuestion(asked);
    asked += 1;
    await driver.respondToHostUiRequest(ref, {
      requestId: request.requestId,
      ...response,
    } as HostUiResponse);
    return { request, value: await pending };
  };
  const transcript = () => driver.getTranscript(ref);
  const marks = async (): Promise<string[]> => {
    try {
      const parsed = JSON.parse(await readFile(join(root, "catalogs.json"), "utf8")) as {
        openQuestions?: Record<string, { requestIds?: string[] }>;
      };
      return parsed.openQuestions?.[sessionKey(ref)]?.requestIds ?? [];
    } catch {
      return [];
    }
  };
  const untilMarks = async (what: string, condition: (ids: string[]) => boolean) => {
    for (let attempt = 0; attempt < 500; attempt += 1) {
      if (condition(await marks())) return;
      await sleep(10);
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  return {
    marks,
    untilMarks,
    driver,
    ref,
    events,
    contexts,
    ui: () => ui,
    run,
    answer,
    until,
    sleep,
    requests,
    transcript,
    nextQuestion,
  };
}

const questions = (items: readonly SessionTranscriptItem[]) =>
  items.filter((item): item is SessionTranscriptQuestion => item.kind === "question");

await test("a question is recorded where it was asked and kept on reopen", async (t) => {
  const h = await fixture(t);
  await h.run("first");
  const title = "Pick a color\n\n## Why\n\nThe **theme** needs one.";
  const tabs = [
    { label: "Proposal", markdown: "Proposal text" },
    { label: "Design", markdown: "Design text" },
  ];
  const select = await h.answer(() => h.ui().select(title, ["Red", "Blue"]), { value: "Blue" });
  const confirm = await h.answer(
    () =>
      h
        .ui()
        .confirm("Approve design: Records", "The summary", { tabs } as ExtensionUIDialogOptions),
    { confirmed: true },
  );
  await h.run("second");

  const file = (await h.driver.getSessionFilePath(h.ref))!;
  const entries = (await readFile(file, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          type?: string;
          customType?: string;
          data?: { requestId?: string; question?: unknown };
        },
    )
    .filter(
      (entry) =>
        entry.type === "custom" &&
        entry.customType === "pi-gui.question" &&
        entry.data?.requestId === confirm.request.requestId,
    );
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0]?.data?.question, {
    kind: "confirm",
    title: "Approve design: Records",
    message: "The summary",
    tabs,
  });

  const items = await h.transcript();
  assert.deepEqual(
    items.map((item) => item.kind),
    ["message", "message", "question", "question", "message", "message"],
  );
  const [first, second] = questions(items);
  assert.equal(first!.id, `question:${select.request.requestId}`);
  assert.deepEqual(first!.question, { kind: "select", title, options: ["Red", "Blue"] });
  assert.deepEqual(first!.outcome, { type: "picked", option: "Blue" });
  assert.equal(second!.id, `question:${confirm.request.requestId}`);
  assert.deepEqual(second!.question, {
    kind: "confirm",
    title: "Approve design: Records",
    message: "The summary",
    tabs,
  });
  assert.deepEqual(second!.outcome, { type: "picked", option: "Confirm" });

  const secondCall = h.contexts[1]!;
  assert.ok(secondCall.length > 0);
  assert.ok(!secondCall.some((m) => (m as { role?: string }).role === "custom"));
  const sent = JSON.stringify(secondCall);
  for (const text of [
    "Pick a color",
    "theme needs one",
    "Approve design: Records",
    "The summary",
    "Proposal text",
    "Design text",
  ]) {
    assert.ok(!sent.includes(text), `the model context leaks "${text}"`);
  }

  await h.driver.closeSession(h.ref);
  await h.driver.openSession(h.ref);
  const reopened = await h.transcript();
  assert.deepEqual(
    reopened.map((item) => [item.kind, item.id]),
    items.map((item) => [item.kind, item.id]),
  );
  assert.deepEqual(questions(reopened), questions(items));
});

await test("a question recorded for another thread is kept on reopen and marks nothing open", async (t) => {
  const h = await fixture(t);
  await h.run("first");
  const tabs = [
    { label: "Proposal", markdown: "Proposal text" },
    { label: "Design", markdown: "Design text" },
  ];
  const question = {
    kind: "confirm" as const,
    title: "Approve design: A",
    message: "Design A is ready.",
    tabs,
  };
  const subtask = { taskId: "TASK-1.2", title: "Second" };
  await h.driver.appendQuestionRecord(h.ref, { requestId: "q1", question, subtask });
  await h.sleep(200);
  assert.deepEqual(await h.marks(), []);
  await h.driver.appendQuestionRecord(h.ref, {
    requestId: "q1",
    outcome: { type: "picked", option: "Confirm" },
  });
  const check = async () => {
    const found = questions(await h.transcript());
    assert.equal(found.length, 1);
    assert.equal(found[0]!.requestId, "q1");
    assert.deepEqual(found[0]!.question, question);
    assert.deepEqual(found[0]!.subtask, subtask);
    assert.deepEqual(found[0]!.outcome, { type: "picked", option: "Confirm" });
  };
  await check();
  await h.sleep(200);
  assert.deepEqual(await h.marks(), []);
  await h.driver.closeSession(h.ref);
  await h.driver.openSession(h.ref);
  await check();
  await h.sleep(200);
  assert.deepEqual(await h.marks(), []);
  await h.run("second");
  const sent = JSON.stringify(h.contexts[h.contexts.length - 1]);
  for (const text of ["Approve design: A", "Design A is ready.", "Proposal text", "Design text"]) {
    assert.ok(!sent.includes(text), `the model context leaks "${text}"`);
  }
});

await test("each way a question ends has its outcome", async (t) => {
  const h = await fixture(t);
  const ui = () => h.ui();
  const options = ["A", "B"];
  await h.answer(() => ui().select("q1", options), { value: "B" });
  await h.answer(() => ui().confirm("q2", "m"), { confirmed: true });
  const cancelled = await h.answer(() => ui().confirm("q3", "m"), { confirmed: false });
  assert.equal(cancelled.value, false);
  await h.answer(() => ui().select("q4", options), { cancelled: true });

  const controller = new AbortController();
  const aborted = ui().select("q5", options, { signal: controller.signal });
  await h.nextQuestion(4);
  controller.abort();
  await aborted;

  const timed = ui().select("q6", options, { timeout: 50 });
  await h.nextQuestion(5);
  await timed;
  await h.sleep(100);

  const records = questions(await h.transcript());
  assert.deepEqual(
    records.map((record) => record.outcome),
    [
      { type: "picked", option: "B" },
      { type: "picked", option: "Confirm" },
      { type: "picked", option: "Cancel" },
      { type: "closed" },
      { type: "closed" },
      { type: "closed" },
    ],
  );
  await h.until("the last live item", () =>
    records.every((record) =>
      h.events.some(
        (e) =>
          e.type === "transcriptItemAppended" && e.item.id === record.id && "outcome" in e.item,
      ),
    ),
  );
  for (const record of records) {
    const live = h.events.filter(
      (e) => e.type === "transcriptItemAppended" && e.item.id === record.id,
    );
    assert.deepEqual(live.at(-1)!.type === "transcriptItemAppended" && live.at(-1)!.item, record);
  }
});

await test("only confirmations and choices are recorded", async (t) => {
  const h = await fixture(t);
  const ui = () => h.ui();
  const starts = [
    () => ui().confirm("C", "m"),
    () => ui().select("S", ["x", "y"]),
    () => ui().input("I"),
    () => ui().editor("E"),
  ];
  for (const [index, start] of starts.entries()) {
    const pending = start();
    await h.until(
      "the request",
      () =>
        h.requests().filter((r) => ["confirm", "select", "input", "editor"].includes(r.kind))
          .length > index,
    );
    const request = h
      .requests()
      .filter((r) => ["confirm", "select", "input", "editor"].includes(r.kind))[index]!;
    await h.driver.respondToHostUiRequest(h.ref, { requestId: request.requestId, cancelled: true });
    await pending;
  }
  await h.sleep(50);
  const recorded = new Set(questions(await h.transcript()).map((q) => q.requestId));
  const accepted = h.requests().filter((r) => questionOf(r) !== undefined);
  assert.deepEqual(recorded, new Set(accepted.map((r) => r.requestId)));
  assert.deepEqual(accepted.map((r) => r.kind).sort(), ["confirm", "select"]);
});

await test("a question left open when the session closes reads not answered", async (t) => {
  const h = await fixture(t);
  await h.run("first");
  const left = h.ui().select("Left open", ["A", "B"]);
  left.catch(() => {});
  const request = await h.nextQuestion(0);
  const open = questions(await h.transcript()).find((q) => q.requestId === request.requestId);
  assert.ok(open);
  assert.ok(!("outcome" in open));

  await h.driver.closeSession(h.ref);
  await h.driver.openSession(h.ref);
  const reopened = questions(await h.transcript()).find((q) => q.requestId === request.requestId);
  assert.deepEqual(reopened?.outcome, { type: "closed" });

  const file = await h.driver.getSessionFilePath(h.ref);
  const lines = (await readFile(file!, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map(
      (l) =>
        JSON.parse(l) as { customType?: string; data?: { requestId?: string; question?: unknown } },
    );
  const entries = lines.filter(
    (l) => l.customType === "pi-gui.question" && l.data?.requestId === request.requestId,
  );
  assert.equal(entries.length, 1);
  assert.ok(entries[0]?.data?.question);
});

await test("a saved question keeps only its known fields", () => {
  const manager = SessionManager.inMemory();
  manager.appendCustomEntry("pi-gui.question", {
    requestId: "c1",
    question: { kind: "confirm", title: "T1", message: "M1", tabs: [null] },
    outcome: { type: "closed" },
  });
  manager.appendCustomEntry("pi-gui.question", {
    requestId: "c2",
    question: {
      kind: "confirm",
      title: "T2",
      message: "M2",
      tabs: [{ label: "Proposal", markdown: "x" }],
    },
    outcome: { type: "closed" },
  });
  manager.appendCustomEntry("pi-gui.question", {
    requestId: "s1",
    question: { kind: "select", title: "T3", options: ["A", "B"], extra: 1 },
  });
  manager.appendCustomEntry("pi-gui.question", {
    requestId: "s1",
    outcome: { type: "picked", option: "A", extra: 2 },
  });
  manager.appendCustomEntry("pi-gui.question", {
    requestId: "s2",
    question: { kind: "select", title: "T4", options: ["A"] },
    outcome: { type: "dismissed" },
  });
  const [c1, c2, s1, s2] = questions(transcriptFromSession(manager));
  assert.deepEqual(c1?.question, { kind: "confirm", title: "T1", message: "M1" });
  assert.deepEqual(c2?.question, {
    kind: "confirm",
    title: "T2",
    message: "M2",
    tabs: [{ label: "Proposal", markdown: "x" }],
  });
  assert.ok(c1 && !("tabs" in c1.question));
  assert.deepEqual(s1?.question, { kind: "select", title: "T3", options: ["A", "B"] });
  assert.deepEqual(s1?.outcome, { type: "picked", option: "A" });
  assert.deepEqual(s2?.outcome, { type: "closed" });
});

await test("a failed record write does not block the answer", async (t) => {
  const h = await fixture(t);
  await h.run("first");
  const file = (await h.driver.getSessionFilePath(h.ref))!;
  const park = async () => {
    await rename(file, `${file}.parked`);
    await mkdir(file);
  };
  const restore = async () => {
    await rm(file, { recursive: true, force: true });
    await rename(`${file}.parked`, file);
  };
  const settled = <T,>(promise: Promise<T>) =>
    Promise.race([promise, h.sleep(100).then(() => "unsettled" as const)]);

  const first = h.ui().select("Pick one", ["A", "B"]);
  const firstRequest = await h.nextQuestion(0);
  await park();
  try {
    await h.driver.respondToHostUiRequest(h.ref, { requestId: firstRequest.requestId, value: "B" });
    assert.equal(await settled(first), "B");
  } finally {
    await restore();
  }

  await park();
  try {
    const second = h.ui().select("Pick two", ["A", "B"]);
    const secondRequest = await h.nextQuestion(1);
    await h.driver.respondToHostUiRequest(h.ref, {
      requestId: secondRequest.requestId,
      value: "A",
    });
    assert.equal(await settled(second), "A");
  } finally {
    await restore();
  }
});

await test("only a question left open when its session closes stays marked", async (t) => {
  const h = await fixture(t);
  await h.run("first");
  const respond = (requestId: string, response: Omit<HostUiResponse, "requestId">) =>
    h.driver.respondToHostUiRequest(h.ref, { requestId, ...response } as HostUiResponse);
  let seen = 0;
  const cases: {
    name: string;
    start: (signal: AbortSignal) => Promise<unknown>;
    close: (requestId: string, controller: AbortController) => Promise<void>;
  }[] = [
    {
      name: "option",
      start: () => h.ui().select("S1", ["A", "B"]),
      close: (id) => respond(id, { value: "B" }),
    },
    {
      name: "confirm",
      start: () => h.ui().confirm("C1", "m"),
      close: (id) => respond(id, { confirmed: true }),
    },
    {
      name: "cancel",
      start: () => h.ui().confirm("C2", "m"),
      close: (id) => respond(id, { confirmed: false }),
    },
    {
      name: "dismiss",
      start: () => h.ui().select("S2", ["A", "B"]),
      close: (id) => respond(id, { cancelled: true }),
    },
    {
      name: "abort",
      start: (signal) => h.ui().select("S3", ["A", "B"], { signal }),
      close: async (_id, controller) => controller.abort(),
    },
    {
      name: "timeout",
      start: () => h.ui().select("S4", ["A", "B"], { timeout: 1000 }),
      close: async () => {},
    },
  ];
  for (const c of cases) {
    const controller = new AbortController();
    const pending = c.start(controller.signal);
    const request = await h.nextQuestion(seen);
    seen += 1;
    await h.untilMarks(`${c.name} marked`, (ids) => ids.includes(request.requestId));
    await c.close(request.requestId, controller);
    await pending;
    await h.untilMarks(`${c.name} unmarked`, (ids) => !ids.includes(request.requestId));
  }
  h.ui()
    .select("Left open", ["A", "B"])
    .catch(() => {});
  const open = await h.nextQuestion(seen);
  await h.untilMarks("left open marked", (ids) => ids.includes(open.requestId));
  await h.driver.closeSession(h.ref);
  await h.sleep(200);
  assert.deepEqual(await h.marks(), [open.requestId]);
});
