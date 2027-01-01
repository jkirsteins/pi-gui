import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type {
  AgentSessionRuntime,
  ExtensionAPI,
  ExtensionUIContext,
  ExtensionUIDialogOptions,
} from "@earendil-works/pi-coding-agent";
import { sessionKey } from "@pi-gui/session-driver";
import type {
  HostUiRequest,
  SessionQueuedMessage,
  SessionDriverEvent,
  SessionRef,
  SessionTranscriptQuestion,
} from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import type { QueuedStartGate } from "../dist/session-supervisor.js";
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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const tabs = [
  { label: "Proposal", markdown: "Proposal text" },
  { label: "Design", markdown: "Design text" },
];

/** Real installed Pi and a real extension; only the provider is scripted. */
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-restored-questions-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(cwd);
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  const inherited = ["PI_GUI_PROCESS_ROLE", "PI_GUI_RUNTIME_CONFIG"].map(
    (key) => [key, process.env[key]] as const,
  );
  for (const [key] of inherited) delete process.env[key];
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    for (const [key, value] of inherited) if (value !== undefined) process.env[key] = value;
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

  let modelRequests = 0;
  /** The text of each message of each model request, in order. */
  const requestTexts: string[][] = [];
  const open = async (ref?: SessionRef, options: { queuedStartGate?: QueuedStartGate } = {}) => {
    let ui!: ExtensionUIContext;
    const events: SessionDriverEvent[] = [];
    const driver = new PiSdkDriver({
      agentDir,
      catalogFilePath: join(root, "catalogs.json"),
      ...(options.queuedStartGate ? { queuedStartGate: options.queuedStartGate } : {}),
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
        runtime.session.agent.streamFunction = (model, context) => {
          modelRequests += 1;
          requestTexts.push(
            context.messages.map((message) => {
              const content = (message as { content?: unknown }).content;
              return typeof content === "string"
                ? content
                : Array.isArray(content)
                  ? content
                      .map((part: { type?: string; text?: string }) =>
                        part.type === "text" ? (part.text ?? "") : "",
                      )
                      .join("")
                  : "";
            }),
          );
          return reply(model, `reply ${modelRequests}`);
        };
        return runtime;
      },
    });
    let sessionRef = ref;
    if (sessionRef) {
      await driver.openSession(sessionRef);
    } else {
      sessionRef = (
        await driver.createSession(
          { workspaceId: "restored-workspace", path: cwd },
          { initialModel: { provider: "question-test", modelId: "scripted" } },
        )
      ).ref;
    }
    const subscribed = sessionRef;
    const unsubscribe = driver.subscribe(subscribed, (event) => {
      events.push(event);
    });
    t.after(async () => {
      unsubscribe();
      await driver.closeSession(subscribed);
    });
    const requests = () =>
      events.flatMap((event) =>
        event.type === "hostUiRequest" &&
        (event.request.kind === "confirm" || event.request.kind === "select")
          ? [event.request]
          : [],
      );
    const until = async (what: string, condition: () => boolean) => {
      for (let attempt = 0; attempt < 500; attempt += 1) {
        if (condition()) return;
        await sleep(10);
      }
      throw new Error(`timed out waiting for ${what}`);
    };
    const runs = () => events.filter((event) => event.type === "runCompleted").length;
    /** The driver's queue as its newest snapshot reports it. */
    const queue = () => {
      for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index]!;
        if (event.type === "sessionUpdated") return event.snapshot.queuedMessages ?? [];
      }
      return [];
    };
    return {
      driver,
      ref: subscribed,
      events,
      runs,
      queue,
      ui: () => ui,
      requests,
      until,
      run: async (text: string) => {
        const before = events.filter((event) => event.type === "runCompleted").length;
        await driver.sendUserMessage(subscribed, { text });
        await until(
          "the run",
          () => events.filter((event) => event.type === "runCompleted").length > before,
        );
      },
      questions: async () =>
        (await driver.getTranscript(subscribed)).filter(
          (item): item is SessionTranscriptQuestion => item.kind === "question",
        ),
    };
  };
  const marks = async (ref: SessionRef): Promise<string[]> => {
    try {
      const parsed = JSON.parse(await readFile(join(root, "catalogs.json"), "utf8")) as {
        openQuestions?: Record<string, { requestIds?: string[] }>;
      };
      return parsed.openQuestions?.[sessionKey(ref)]?.requestIds ?? [];
    } catch {
      return [];
    }
  };
  const untilMarks = async (ref: SessionRef, what: string, ok: (ids: string[]) => boolean) => {
    for (let attempt = 0; attempt < 500; attempt += 1) {
      if (ok(await marks(ref))) return;
      await sleep(10);
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  return { open, marks, untilMarks, modelRequests: () => modelRequests, requestTexts };
}

const stripped = (request: HostUiRequest) => {
  const { requestId: _id, ...rest } = request as HostUiRequest & { requestId: string };
  return rest;
};

await test("a card shown again comes from its record and keeps its mark until it closes", async (t) => {
  const f = await fixture(t);
  const first = await f.open();
  await first.run("first");
  void first
    .ui()
    .select("Old?", ["A", "B"])
    .catch(() => {});
  await first.until("Old?", () => first.requests().length === 1);
  await first.run("go on");
  void first
    .ui()
    .select("Which database?", ["Postgres", "SQLite"], {
      askUser: true,
      decisionType: "question",
    } as ExtensionUIDialogOptions)
    .catch(() => {});
  void first
    .ui()
    .confirm("Approve design: R", "Summary", {
      tabs,
      decisionType: "design",
    } as ExtensionUIDialogOptions)
    .catch(() => {});
  await first.until("both cards", () => first.requests().length === 3);
  const [oldQuestion, database, design] = first.requests() as [
    HostUiRequest,
    HostUiRequest,
    HostUiRequest,
  ];
  await f.untilMarks(first.ref, "three marks", (ids) => ids.length === 3);
  await first.driver.closeSession(first.ref);
  const marked = await f.marks(first.ref);
  assert.equal(marked.length, 3);

  const second = await f.open(first.ref);
  const requestsBefore = f.modelRequests();
  const restored = await second.driver.restoreQuestions(second.ref, marked);
  assert.deepEqual(restored, [database.requestId, design.requestId]);
  await second.until("two cards", () => second.requests().length === 2);
  const shown = second.requests();
  assert.equal(shown[0]!.requestId, database.requestId);
  assert.equal(shown[1]!.requestId, design.requestId);
  assert.deepEqual(shown.map(stripped), [
    {
      kind: "select",
      title: "Which database?",
      options: ["Postgres", "SQLite"],
      askUser: true,
      decisionType: "question",
      restored: true,
    },
    {
      kind: "confirm",
      title: "Approve design: R",
      message: "Summary",
      tabs,
      decisionType: "design",
      restored: true,
    },
  ]);
  await f.untilMarks(second.ref, "two marks", (ids) => ids.length === 2);
  assert.deepEqual(
    [...(await f.marks(second.ref))].sort(),
    [database.requestId, design.requestId].sort(),
  );
  const open = await second.questions();
  assert.deepEqual(
    open.map((q) => [q.requestId, q.outcome]),
    [
      [oldQuestion.requestId, { type: "closed" }],
      [database.requestId, undefined],
      [design.requestId, undefined],
    ],
  );

  await second.driver.closeSession(second.ref);
  const third = await f.open(second.ref);
  assert.deepEqual(await third.driver.restoreQuestions(third.ref, await f.marks(third.ref)), [
    database.requestId,
    design.requestId,
  ]);
  await third.until("two cards again", () => third.requests().length === 2);
  assert.deepEqual(third.requests().map(stripped), shown.map(stripped));

  await third.driver.respondToHostUiRequest(third.ref, {
    requestId: database.requestId,
    cancelled: true,
    byUser: true,
  });
  await third.driver.respondToHostUiRequest(third.ref, {
    requestId: design.requestId,
    confirmed: true,
  });
  // The answer starts exactly one run, whose last message carries the card and the answer.
  await third.until("the answer's run", () => third.runs() >= 1);
  assert.equal(f.modelRequests(), requestsBefore + 1);
  const last = f.requestTexts.at(-1)!.at(-1)!;
  assert.ok(last.includes("Approve design: R"), last);
  assert.ok(last.includes("Confirm"), last);
  await f.untilMarks(third.ref, "no marks", (ids) => ids.length === 0);
  const done = await third.questions();
  assert.deepEqual(
    done.map((q) => [q.requestId, q.outcome]),
    [
      [oldQuestion.requestId, { type: "closed" }],
      [database.requestId, { type: "closed", byUser: true }],
      [design.requestId, { type: "picked", option: "Confirm" }],
    ],
  );
});

await test("the same card asked again takes the answer given to the card shown again once", async (t) => {
  const f = await fixture(t);
  const first = await f.open();
  await first.run("first");
  void first
    .ui()
    .select("Which database?", ["Postgres", "SQLite"], {
      askUser: true,
    } as ExtensionUIDialogOptions)
    .catch(() => {});
  void first
    .ui()
    .confirm("Approve design: R", "Summary", { tabs } as ExtensionUIDialogOptions)
    .catch(() => {});
  await first.until("both cards", () => first.requests().length === 2);
  const [database, design] = first.requests() as [HostUiRequest, HostUiRequest];
  await f.untilMarks(first.ref, "marks", (ids) => ids.length === 2);
  await first.driver.closeSession(first.ref);

  const second = await f.open(first.ref);
  await second.driver.restoreQuestions(second.ref, await f.marks(second.ref));
  await second.until("two cards", () => second.requests().length === 2);
  await second.driver.respondToHostUiRequest(second.ref, {
    requestId: database.requestId,
    cancelled: true,
    byUser: true,
  });
  await second.driver.respondToHostUiRequest(second.ref, {
    requestId: design.requestId,
    confirmed: true,
  });
  await f.untilMarks(second.ref, "no marks", (ids) => ids.length === 0);
  const seen = second.requests().length;
  const ui = second.ui();
  const changedTabs = [tabs[0]!, { label: "Design", markdown: "Design text, changed" }];
  const dialog = { tabs } as ExtensionUIDialogOptions;

  const dismiss = async (count: number) => {
    await second.until("a host request", () => second.requests().length === count);
    const request = second.requests()[count - 1]!;
    await second.driver.respondToHostUiRequest(second.ref, {
      requestId: request.requestId,
      cancelled: true,
      byUser: true,
    });
  };

  const again = ui.select("Which database?", ["Postgres", "SQLite"], {
    askUser: true,
  } as ExtensionUIDialogOptions);
  await dismiss(seen + 1);
  assert.equal(await again, undefined);

  const changed = ui.confirm("Approve design: R", "Summary", {
    tabs: changedTabs,
  } as ExtensionUIDialogOptions);
  await dismiss(seen + 2);
  assert.equal(await changed, false);

  assert.equal(await ui.confirm("Approve design: R", "Summary", dialog), true);
  assert.equal(second.requests().length, seen + 2);
  await f.untilMarks(second.ref, "no marks", (ids) => ids.length === 0);
  const taken = (await second.questions()).filter((q) => q.question.title === "Approve design: R");
  assert.deepEqual(
    taken.map((q) => q.outcome),
    [
      { type: "picked", option: "Confirm" },
      { type: "closed", byUser: true },
      { type: "picked", option: "Confirm" },
    ],
  );

  const secondAsk = ui.confirm("Approve design: R", "Summary", dialog);
  await second.until("a host request", () => second.requests().length === seen + 3);
  await second.driver.respondToHostUiRequest(second.ref, {
    requestId: second.requests()[seen + 2]!.requestId,
    cancelled: true,
  });
  assert.equal(await secondAsk, false);
});

/** A start gate that never grants, as main's turn gate does for a paused tree. */
const holdingGate: QueuedStartGate = {
  acquire: (_request, signal) =>
    new Promise<void>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("withdrawn")));
    }),
  release: () => undefined,
};

const heldNote = (): SessionQueuedMessage => {
  const now = new Date().toISOString();
  return {
    id: "q-held-2h",
    mode: "steer",
    text: "Held 2H",
    threadMessage: {
      id: "tm-held-2h",
      kind: "message",
      senderWorkspaceId: "restored-workspace",
      senderSessionId: "other",
      project: "project",
    },
    createdAt: now,
    updatedAt: now,
  };
};

await test("the answer to a card shown again goes first and is queued again until it is in the thread", async (t) => {
  const f = await fixture(t);
  const first = await f.open();
  await first.run("first");
  void first
    .ui()
    .confirm("Approve design: R", "Summary", { tabs } as ExtensionUIDialogOptions)
    .catch(() => {});
  await first.until("the card", () => first.requests().length === 1);
  const [design] = first.requests() as [HostUiRequest];
  await f.untilMarks(first.ref, "a mark", (ids) => ids.length === 1);
  await first.driver.closeSession(first.ref);

  // A driver whose gate holds every queued start.
  const second = await f.open(first.ref, { queuedStartGate: holdingGate });
  await second.driver.restoreQuestions(second.ref, await f.marks(second.ref));
  await second.until("the card again", () => second.requests().length === 1);
  await second.driver.replaceQueuedMessages(second.ref, [heldNote()]);
  await second.driver.respondToHostUiRequest(second.ref, {
    requestId: design.requestId,
    confirmed: true,
  });
  const answerOf = (message: SessionQueuedMessage) =>
    message.threadMessage?.restoredAnswer?.requestId === design.requestId;
  await second.until("the answer queued", () => second.queue().some(answerOf));
  const queued = second.queue();
  assert.equal(queued.length, 2);
  assert.ok(answerOf(queued[0]!), "the answer goes first");
  assert.equal(queued[1]!.text, "Held 2H");
  assert.deepEqual(await f.marks(second.ref), [design.requestId]);
  const before = f.modelRequests();
  await second.driver.closeSession(second.ref);

  // A new driver whose gate lets starts through.
  const third = await f.open(first.ref);
  const restored = await third.driver.restoreQuestions(third.ref, await f.marks(third.ref));
  assert.deepEqual(restored, [design.requestId]);
  assert.equal(third.requests().length, 0, "no card is shown again");
  await third.driver.replaceQueuedMessages(third.ref, [heldNote()]);
  await third.until("both delivered", () =>
    f.requestTexts.slice(before).some((texts) => texts.some((text) => text.includes("Held 2H"))),
  );
  const fresh = f.requestTexts.slice(before);
  const answers = fresh[0]!.filter((text) => text.includes("The user answered a card"));
  assert.equal(answers.length, 1);
  assert.ok(fresh[0]!.at(-1)!.includes("The user answered a card"));
  assert.ok(!fresh[0]!.some((text) => text.includes("Held 2H")));
  const later = fresh.find((texts) => texts.some((text) => text.includes("Held 2H")))!;
  assert.equal(later.filter((text) => text.includes("Held 2H")).length, 1);
  await f.untilMarks(third.ref, "no marks", (ids) => ids.length === 0);
  await third.until("runs settle", () => third.runs() >= 1);
  await third.driver.closeSession(third.ref);

  const fourth = await f.open(first.ref);
  const again = await fourth.driver.restoreQuestions(fourth.ref, [design.requestId]);
  assert.deepEqual(again, []);
  assert.equal(fourth.requests().length, 0);
  await sleep(100);
  assert.equal(fourth.queue().filter((message) => message.threadMessage?.restoredAnswer).length, 0);
});

await test("a queue written with a message before the answer still starts the answer first", async (t) => {
  const f = await fixture(t);
  const first = await f.open();
  await first.run("first");
  void first
    .ui()
    .confirm("Approve design: R", "Summary", { tabs } as ExtensionUIDialogOptions)
    .catch(() => {});
  await first.until("the card", () => first.requests().length === 1);
  const [design] = first.requests() as [HostUiRequest];
  await f.untilMarks(first.ref, "a mark", (ids) => ids.length === 1);
  await first.driver.closeSession(first.ref);

  const second = await f.open(first.ref, { queuedStartGate: holdingGate });
  await second.driver.restoreQuestions(second.ref, await f.marks(second.ref));
  await second.until("the card again", () => second.requests().length === 1);
  await second.driver.respondToHostUiRequest(second.ref, {
    requestId: design.requestId,
    confirmed: true,
  });
  await second.until("the answer queued", () =>
    second.queue().some((message) => message.threadMessage?.restoredAnswer),
  );
  const answer = second.queue().find((message) => message.threadMessage?.restoredAnswer)!;
  const now = new Date().toISOString();
  const text: SessionQueuedMessage = {
    id: "q-rename",
    mode: "steer",
    text: "rename the flag",
    literal: true,
    createdAt: now,
    updatedAt: now,
  };
  await second.driver.replaceQueuedMessages(second.ref, [text, answer]);
  await second.until("the queue rewritten", () => second.queue().some((m) => m.id === text.id));
  assert.deepEqual(
    second.queue().map((message) => message.id),
    [answer.id, text.id],
  );
  const before = f.modelRequests();
  await second.driver.closeSession(second.ref);

  const third = await f.open(first.ref);
  await third.driver.replaceQueuedMessages(third.ref, [text, answer]);
  await third.driver.restoreQuestions(third.ref, await f.marks(third.ref));
  await third.until("the first request", () => f.modelRequests() > before);
  const fresh = f.requestTexts[before]!;
  assert.ok(fresh.at(-1)!.includes("The user answered a card"), fresh.at(-1));
  assert.ok(!fresh.some((entry) => entry.includes("rename the flag")));
});

await test("a card that passes its pick on is shown again with its link, and its pick sends its thread no message", async (t) => {
  const f = await fixture(t);
  const first = await f.open();
  await first.run("first");
  const link = {
    aboutThread: ["ws", "lead"],
    passOn: { card: "q1", answers: ["Postgres", "SQLite"] },
  };
  void first
    .ui()
    .select("Which database do we keep?", ["Keep Postgres", "Move to SQLite"], {
      askUser: true,
      decisionType: "question",
      ...link,
    } as ExtensionUIDialogOptions)
    .catch(() => {});
  await first.until("the card", () => first.requests().length === 1);
  const [card] = first.requests() as [HostUiRequest];
  assert.deepEqual(stripped(card), {
    kind: "select",
    title: "Which database do we keep?",
    options: ["Keep Postgres", "Move to SQLite"],
    askUser: true,
    decisionType: "question",
    ...link,
  });
  await f.untilMarks(first.ref, "a mark", (ids) => ids.length === 1);
  await first.driver.closeSession(first.ref);

  const second = await f.open(first.ref);
  const requestsBefore = f.modelRequests();
  await second.driver.restoreQuestions(second.ref, await f.marks(second.ref));
  await second.until("the card again", () => second.requests().length === 1);
  assert.deepEqual(stripped(second.requests()[0]!), {
    kind: "select",
    title: "Which database do we keep?",
    options: ["Keep Postgres", "Move to SQLite"],
    askUser: true,
    decisionType: "question",
    ...link,
    restored: true,
  });
  await second.driver.respondToHostUiRequest(second.ref, {
    requestId: card.requestId,
    value: "Move to SQLite",
  });
  await f.untilMarks(second.ref, "no mark", (ids) => ids.length === 0);
  const [record] = await second.questions();
  assert.deepEqual(record?.outcome, { type: "picked", option: "Move to SQLite" });
  // The app sends the pick to the card it is about. This thread gets no message and starts no run.
  await sleep(300);
  assert.deepEqual(second.queue(), []);
  assert.equal(f.modelRequests(), requestsBefore);
});

await test("an agent's answer to a choice is marked, live and after a restart", async (t) => {
  const f = await fixture(t);
  for (const byAgent of [true, false]) {
    const mark = byAgent ? { byAgent: true as const } : {};

    const live = await f.open();
    await live.run("first");
    let calls = 0;
    const choice = live.ui().select("Merge?", ["Yes", "No"], {
      onAgentAnswer: () => {
        calls += 1;
      },
    } as ExtensionUIDialogOptions);
    await live.until("the card", () => live.requests().length === 1);
    await live.driver.respondToHostUiRequest(live.ref, {
      requestId: (live.requests()[0] as { requestId: string }).requestId,
      value: "Yes",
      ...mark,
    });
    assert.equal(await choice, "Yes");
    assert.equal(calls, byAgent ? 1 : 0);

    const first = await f.open();
    await first.run("first");
    void first
      .ui()
      .select("Merge?", ["Yes", "No"])
      .catch(() => {});
    await first.until("the card", () => first.requests().length === 1);
    await f.untilMarks(first.ref, "a mark", (ids) => ids.length === 1);
    await first.driver.closeSession(first.ref);

    const second = await f.open(first.ref, { queuedStartGate: holdingGate });
    await second.driver.restoreQuestions(second.ref, await f.marks(second.ref));
    await second.until("the card again", () => second.requests().length === 1);
    const requestId = (second.requests()[0] as { requestId: string }).requestId;
    await second.driver.respondToHostUiRequest(second.ref, { requestId, value: "Yes", ...mark });
    const answerOf = () => second.queue().find((m) => m.threadMessage?.restoredAnswer);
    await second.until("the answer queued", () => answerOf() !== undefined);
    assert.deepEqual(answerOf()!.threadMessage!.restoredAnswer, {
      requestId,
      title: "Merge?",
      option: "Yes",
      ...mark,
    });
    await second.driver.closeSession(second.ref);

    // Queued again from the record when the app stopped before the message reached the thread.
    const third = await f.open(first.ref, { queuedStartGate: holdingGate });
    await third.driver.restoreQuestions(third.ref, await f.marks(third.ref));
    const again = () => third.queue().find((m) => m.threadMessage?.restoredAnswer);
    await third.until("the answer queued again", () => again() !== undefined);
    assert.deepEqual(again()!.threadMessage!.restoredAnswer, {
      requestId,
      title: "Merge?",
      option: "Yes",
      ...mark,
    });

    // The same card asked again takes the answer, with its mark.
    let replayed = 0;
    assert.equal(
      await third.ui().select("Merge?", ["Yes", "No"], {
        onAgentAnswer: () => {
          replayed += 1;
        },
      } as ExtensionUIDialogOptions),
      "Yes",
    );
    assert.equal(replayed, byAgent ? 1 : 0);
  }
});
