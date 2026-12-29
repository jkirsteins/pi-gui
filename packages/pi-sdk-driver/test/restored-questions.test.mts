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
  SessionDriverEvent,
  SessionRef,
  SessionTranscriptQuestion,
} from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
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
  const open = async (ref?: SessionRef) => {
    let ui!: ExtensionUIContext;
    const events: SessionDriverEvent[] = [];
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
        runtime.session.agent.streamFunction = (model) => {
          modelRequests += 1;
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
    return {
      driver,
      ref: subscribed,
      events,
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
  return { open, marks, untilMarks, modelRequests: () => modelRequests };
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
  });
  await third.driver.respondToHostUiRequest(third.ref, {
    requestId: design.requestId,
    confirmed: true,
  });
  await f.untilMarks(third.ref, "no marks", (ids) => ids.length === 0);
  const done = await third.questions();
  assert.deepEqual(
    done.map((q) => [q.requestId, q.outcome]),
    [
      [oldQuestion.requestId, { type: "closed" }],
      [database.requestId, { type: "closed" }],
      [design.requestId, { type: "picked", option: "Confirm" }],
    ],
  );
  assert.equal(f.modelRequests(), requestsBefore);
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
      { type: "closed" },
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
