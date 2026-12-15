import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

// An agent thread sets these; with them the catalog store refuses to write.
delete process.env.PI_GUI_PROCESS_ROLE;
delete process.env.PI_GUI_RUNTIME_CONFIG;

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

/** While set, model calls wait for it, so a test can queue messages during a running turn. */
let modelGate: Promise<void> | undefined;

const requests: { role: string; text: string }[][] = [];

const streamFunction: StreamFunction = (model, context, options) => {
  requests.push(
    context.messages.map((message) => ({
      role: message.role,
      text:
        typeof message.content === "string"
          ? message.content
          : message.content.map((part) => ("text" in part ? part.text : "")).join(""),
    })),
  );
  const stream = createAssistantMessageEventStream();
  const message: AssistantMessage = {
    role: "assistant",
    content: [{ type: "text", text: "ANSWER" }],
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
  (modelGate ?? Promise.resolve())
    .then(() =>
      setTimeout(() => {
        // Like a real provider, a reply that was stopped ends as aborted.
        if (options?.signal?.aborted) {
          const aborted = { ...message, content: [], stopReason: "aborted" as const };
          stream.push({ type: "start", partial: aborted });
          stream.push({ type: "error", reason: "aborted", error: aborted });
          return;
        }
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "done", reason: "stop", message });
      }, 10),
    )
    .catch(() => undefined);
  return stream;
};

async function setUp(t: TestContext, extensionFactories: ExtensionFactory[] = []) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-thread-messages-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(cwd);
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("This test must never use the network");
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
        "queue-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );

  let runtime!: AgentSessionRuntime;
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...runtimeOptions,
        tools: [],
        resourceLoaderOptions: {
          ...runtimeOptions.resourceLoaderOptions,
          extensionFactories: [
            ...(runtimeOptions.resourceLoaderOptions?.extensionFactories ?? []),
            ...extensionFactories,
          ],
        },
      });
      runtime.session.agent.streamFunction = streamFunction;
      return runtime;
    },
  });
  const { ref } = await driver.createSession(
    { workspaceId: "queue-workspace", path: cwd },
    { initialModel: { provider: "queue-test", modelId: "scripted" } },
  );

  // The driver awaits listeners, so holding the first run's completion holds every event after
  // it: the app still sees that run as running, as it does when its events lag behind pi.
  let holdCompletion = false;
  let releaseCompletion!: () => void;
  const completionHeld = new Promise<void>((resolve) => {
    releaseCompletion = resolve;
  });
  const events: SessionDriverEvent[] = [];
  let lastSnapshot: Extract<SessionDriverEvent, { type: "sessionUpdated" }>["snapshot"] | undefined;
  const unsubscribe = driver.subscribe(ref, async (event) => {
    events.push(event);
    if (event.type === "sessionUpdated") lastSnapshot = event.snapshot;
    if (holdCompletion && event.type === "runCompleted") await completionHeld;
  });
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  const count = (type: SessionDriverEvent["type"]) =>
    events.filter((event) => event.type === type).length;
  return {
    driver,
    ref,
    runtime: () => runtime,
    events,
    lastSnapshot: () => lastSnapshot,
    holdCompletion: () => {
      holdCompletion = true;
    },
    releaseCompletion: () => {
      holdCompletion = false;
      releaseCompletion();
    },
    queue: (...texts: string[]) => {
      const now = new Date().toISOString();
      return driver.replaceQueuedMessages(
        ref,
        texts.map((text, index) => ({
          // Stable across calls; a repeated text gets its own id.
          id: `${text}#${texts.slice(0, index).filter((other) => other === text).length}`,
          mode: "followUp" as const,
          text,
          createdAt: now,
          updatedAt: now,
        })),
      );
    },
    async waitForRuns(runs: number) {
      const deadline = Date.now() + 5_000;
      while (count("runCompleted") < runs && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await runtime.session.waitForIdle();
      // Anything still on its way would show here.
      await new Promise((resolve) => setTimeout(resolve, 100));
    },
    close: () => driver.closeSession(ref),
    root,
    turns: () =>
      runtime.session.messages.flatMap((message) =>
        message.role === "user"
          ? [
              typeof message.content === "string"
                ? message.content
                : message.content.map((part) => ("text" in part ? part.text : "")).join(""),
            ]
          : message.role === "assistant"
            ? ["-"]
            : [],
      ),
    started: () =>
      events.flatMap((event) =>
        event.type === "queuedMessageStarted" ? [event.message.text] : [],
      ),
    count,
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
  };
}

const details = (id: string) => ({
  id,
  kind: "message" as const,
  senderWorkspaceId: "w-1",
  senderSessionId: "s-1",
  project: "proj",
  title: "Sender",
});
const header = '[Message from project "proj" in thread "w-1:s-1" titled "Sender"]\n\n';
const textOf = (body: string) => `${header}${body}`;

const messagesOf = (transcript: readonly { kind: string }[]) =>
  transcript.flatMap((item) =>
    item.kind === "custom"
      ? [item as unknown as { customType: string; text: string; threadMessage?: unknown }]
      : [],
  );

const lastRequest = () => requests.at(-1) ?? [];

await test("a thread message to an idle thread starts a turn and keeps its sender after reopening", async (t) => {
  requests.length = 0;
  const app = await setUp(t);
  const t1 = textOf("Body 1A");
  const d1 = details("m1");
  await app.driver.sendUserMessage(app.ref, { text: t1, threadMessage: d1 });
  await app.waitForRuns(1);
  assert.deepEqual(lastRequest().at(-1), { role: "user", text: t1 });
  let transcript = await app.driver.getTranscript(app.ref);
  let custom = messagesOf(transcript);
  assert.equal(custom.length, 1);
  assert.equal(custom[0]!.customType, "pi-gui.thread-message");
  assert.equal(custom[0]!.text, t1);
  assert.deepEqual(custom[0]!.threadMessage, d1);
  assert.equal(
    transcript.some((item) => item.kind === "message" && item.role === "user"),
    false,
    "no user message item",
  );

  app.holdCompletion();
  await app.driver.sendUserMessage(app.ref, { text: "first" });
  assert.equal(app.runtime().session.isStreaming, false, "pi has settled");
  const t2 = textOf("Body 2B");
  const now = new Date().toISOString();
  await app.driver.replaceQueuedMessages(app.ref, [
    {
      id: "q2",
      mode: "followUp",
      text: t2,
      threadMessage: { ...d1, id: "q2" },
      createdAt: now,
      updatedAt: now,
    },
  ]);
  setTimeout(app.releaseCompletion, 50);
  await app.waitForRuns(3);
  const startedIds = app.events.flatMap((event) =>
    event.type === "queuedMessageStarted" ? [event.message.id] : [],
  );
  assert.deepEqual(startedIds, ["q2"]);
  assert.deepEqual(lastRequest().at(-1), { role: "user", text: t2 });
  transcript = await app.driver.getTranscript(app.ref);
  const expected = [
    { customType: "pi-gui.thread-message", text: t1, threadMessage: d1 },
    { customType: "pi-gui.thread-message", text: t2, threadMessage: { ...d1, id: "q2" } },
  ];
  const projected = (items: ReturnType<typeof messagesOf>) =>
    items.map(({ customType, text, threadMessage }) => ({ customType, text, threadMessage }));
  custom = messagesOf(transcript);
  assert.deepEqual(projected(custom), expected);
  assert.equal(
    transcript.some((item) => item.kind === "message" && item.role === "user" && item.text === t2),
    false,
  );

  await app.close();
  const reopened = new PiSdkDriver({
    agentDir: app.agentDir,
    catalogFilePath: app.catalogFilePath,
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...runtimeOptions,
        tools: [],
      });
      runtime.session.agent.streamFunction = streamFunction;
      return runtime;
    },
  });
  t.after(() => reopened.closeSession(app.ref));
  await reopened.openSession(app.ref);
  const reloaded = messagesOf(await reopened.getTranscript(app.ref));
  assert.deepEqual(projected(reloaded), expected);
});

await test("a running thread takes thread messages as steer and follow-up, each once", async (t) => {
  requests.length = 0;
  const app = await setUp(t);
  let open!: () => void;
  modelGate = new Promise<void>((resolve) => {
    open = resolve;
  });
  t.after(() => {
    modelGate = undefined;
  });
  const sending = app.driver.sendUserMessage(app.ref, { text: "first" });
  sending.catch(() => undefined);
  const deadline = Date.now() + 5_000;
  while (!app.runtime().session.isStreaming && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(app.runtime().session.isStreaming, true);

  const now = new Date().toISOString();
  const follow = {
    id: "f",
    mode: "followUp" as const,
    text: textOf("Follow 3F"),
    threadMessage: details("f"),
    createdAt: now,
    updatedAt: now,
  };
  const steer = {
    id: "s",
    mode: "steer" as const,
    text: textOf("Steer 4S"),
    threadMessage: details("s"),
    createdAt: now,
    updatedAt: now,
  };
  const plain = {
    id: "u",
    mode: "followUp" as const,
    text: "after",
    createdAt: now,
    updatedAt: now,
  };
  await app.driver.replaceQueuedMessages(app.ref, [follow, steer]);
  await app.driver.replaceQueuedMessages(app.ref, [follow, steer, plain]);
  open();
  await sending;
  await app.waitForRuns(1);

  const texts = lastRequest()
    .filter((message) => message.role !== "system")
    .map((message) => message.text);
  assert.deepEqual(texts, [
    "first",
    "ANSWER",
    steer.text,
    "ANSWER",
    follow.text,
    "ANSWER",
    "after",
  ]);
  assert.equal(texts.filter((text) => text === steer.text).length, 1);
  assert.equal(texts.filter((text) => text === follow.text).length, 1);
  assert.equal(app.count("runCompleted"), 1);
  assert.deepEqual(
    app.events
      .flatMap((event) => (event.type === "queuedMessageStarted" ? [event.message.id] : []))
      .sort(),
    ["f", "s", "u"],
  );
  assert.deepEqual(app.lastSnapshot()?.queuedMessages ?? [], []);
  const transcript = await app.driver.getTranscript(app.ref);
  assert.deepEqual(
    messagesOf(transcript).map((item) => (item.threadMessage as { id: string }).id),
    ["s", "f"],
  );
  assert.equal(
    transcript.some(
      (item) =>
        item.kind === "message" &&
        item.role === "user" &&
        (item.text === steer.text || item.text === follow.text),
    ),
    false,
  );
});

await test("a thread message a stopped run did not take reaches the next run", async (t) => {
  requests.length = 0;
  const app = await setUp(t);
  let open!: () => void;
  modelGate = new Promise<void>((resolve) => {
    open = resolve;
  });
  t.after(() => {
    modelGate = undefined;
  });
  const sending = app.driver.sendUserMessage(app.ref, { text: "first" });
  sending.catch(() => undefined);
  const deadline = Date.now() + 5_000;
  while (!app.runtime().session.isStreaming && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(app.runtime().session.isStreaming, true);

  const now = new Date().toISOString();
  const content = textOf("Stopped steer 5K");
  const threadMessage = details("stopped");
  await app.driver.replaceQueuedMessages(app.ref, [
    { id: "stopped", mode: "steer", text: content, threadMessage, createdAt: now, updatedAt: now },
  ]);
  const stopping = app.driver.cancelCurrentRun(app.ref);
  open();
  modelGate = undefined;
  await stopping;
  await sending.catch(() => undefined);

  const requestsAtStop = requests.length;
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(requests.length, requestsAtStop, "no new model request after the stop");
  assert.equal(app.runtime().session.isStreaming, false);
  assert.equal(app.lastSnapshot()?.status, "idle");
  assert.deepEqual(app.lastSnapshot()?.queuedMessages ?? [], []);
  assert.equal(
    (await app.driver.getTranscript(app.ref)).some(
      (item) => "text" in item && String(item.text).includes("Stopped steer 5K"),
    ),
    false,
    "the held message is not in the transcript",
  );

  await app.driver.sendUserMessage(app.ref, { text: "next" });
  await app.waitForRuns(2);
  const first = requests[requestsAtStop]!;
  assert.deepEqual(
    first.slice(-2).map((message) => message.text),
    ["next", content],
  );
  assert.equal(first.filter((message) => message.text === content).length, 1);
  const held = messagesOf(await app.driver.getTranscript(app.ref)).filter(
    (item) => item.text === content,
  );
  assert.equal(held.length, 1);
  assert.equal(held[0]!.customType, "pi-gui.thread-message");
  assert.deepEqual(held[0]!.threadMessage, threadMessage);
});

await test("two overlapping Stops hold a thread message only once", async (t) => {
  requests.length = 0;
  const app = await setUp(t);
  let open!: () => void;
  modelGate = new Promise<void>((resolve) => {
    open = resolve;
  });
  t.after(() => {
    modelGate = undefined;
  });
  const sending = app.driver.sendUserMessage(app.ref, { text: "first" });
  sending.catch(() => undefined);
  const deadline = Date.now() + 5_000;
  while (requests.length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(requests.length, 1);
  const content = textOf("Twice stopped 6T");
  const now = new Date().toISOString();
  await app.driver.replaceQueuedMessages(app.ref, [
    {
      id: "twice",
      mode: "steer",
      text: content,
      threadMessage: details("twice"),
      createdAt: now,
      updatedAt: now,
    },
  ]);
  const firstStop = app.driver.cancelCurrentRun(app.ref);
  const secondStop = app.driver.cancelCurrentRun(app.ref);
  modelGate = undefined;
  open();
  await Promise.all([firstStop, secondStop, sending.catch(() => undefined)]);
  await app.driver.sendUserMessage(app.ref, { text: "next" });
  const next = requests.find((request) => request.some((message) => message.text === "next"));
  assert.equal(next?.filter((message) => message.text === content).length, 1, JSON.stringify(next));
});

await test("a hand-over skips a thread message the session already has", async (t) => {
  requests.length = 0;
  const app = await setUp(t);
  const content = textOf("Already taken 7K");
  const threadMessage = details("taken");
  await app.driver.sendUserMessage(app.ref, { text: content, attachments: [], threadMessage });
  await app.waitForRuns(1);
  const now = new Date().toISOString();
  const queued = {
    id: "taken",
    mode: "steer" as const,
    text: content,
    threadMessage,
    createdAt: now,
    updatedAt: now,
  };
  await app.driver.holdThreadMessagesForNextRun(app.ref, [queued, queued]);
  await app.driver.sendUserMessage(app.ref, { text: "next" });
  await app.waitForRuns(2);
  const next = requests.find((request) => request.some((message) => message.text === "next"));
  assert.equal(next?.filter((message) => message.text === content).length, 1, JSON.stringify(next));
  assert.equal(app.lastSnapshot()?.heldThreadMessages, undefined);
});

await test("a thread message steers past a queued shell command, whatever the queue order", async (t) => {
  requests.length = 0;
  const app = await setUp(t);
  let open!: () => void;
  modelGate = new Promise<void>((resolve) => {
    open = resolve;
  });
  t.after(() => {
    modelGate = undefined;
  });
  const sending = app.driver.sendUserMessage(app.ref, { text: "first" });
  sending.catch(() => undefined);
  const deadline = Date.now() + 5_000;
  while (requests.length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(requests.length, 1);
  const now = new Date().toISOString();
  const thread = {
    id: "behind-shell",
    mode: "steer" as const,
    text: textOf("Behind a shell 8B"),
    threadMessage: details("behind-shell"),
    createdAt: now,
    updatedAt: now,
  };
  await app.driver.replaceQueuedMessages(app.ref, [
    {
      id: "user-shell",
      text: "!printf queued_shell",
      mode: "followUp",
      createdAt: now,
      updatedAt: now,
    },
    thread,
  ]);
  modelGate = undefined;
  open();
  await sending;
  await app.waitForRuns(2);
  const labels = app.events.flatMap((event) =>
    event.type === "runCompleted"
      ? ["runCompleted"]
      : event.type === "queuedMessageStarted"
        ? [event.message.id]
        : [],
  );
  assert.ok(labels.includes(thread.id), JSON.stringify(labels));
  assert.ok(labels.indexOf(thread.id) < labels.indexOf("runCompleted"), JSON.stringify(labels));
});

await test("a held thread message stays reported until pi saves it", async (t) => {
  requests.length = 0;
  let entered = false;
  let continueHook!: () => void;
  const hookGate = new Promise<void>((resolve) => {
    continueHook = resolve;
  });
  const factory: ExtensionFactory = (pi) => {
    pi.on("message_end", async (event) => {
      const message = event.message as { customType?: string; content?: unknown };
      if (
        message.customType !== "pi-gui.thread-message" ||
        !String(message.content).includes("Saved late 9L")
      ) {
        return;
      }
      entered = true;
      await hookGate;
    });
  };
  const app = await setUp(t, [factory]);
  t.after(continueHook);
  let open!: () => void;
  modelGate = new Promise<void>((resolve) => {
    open = resolve;
  });
  t.after(() => {
    modelGate = undefined;
  });
  const sending = app.driver.sendUserMessage(app.ref, { text: "first" });
  sending.catch(() => undefined);
  const deadline = Date.now() + 5_000;
  while (requests.length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  const now = new Date().toISOString();
  await app.driver.replaceQueuedMessages(app.ref, [
    {
      id: "late",
      mode: "steer",
      text: textOf("Saved late 9L"),
      threadMessage: details("late"),
      createdAt: now,
      updatedAt: now,
    },
  ]);
  const stopping = app.driver.cancelCurrentRun(app.ref);
  modelGate = undefined;
  open();
  await stopping;
  await sending.catch(() => undefined);

  const next = app.driver.sendUserMessage(app.ref, { text: "next" });
  next.catch(() => undefined);
  const hookDeadline = Date.now() + 5_000;
  while (!entered && Date.now() < hookDeadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(entered, true, "the message_end hook was entered");
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(
    app.lastSnapshot()?.heldThreadMessages?.map((message) => message.threadMessage?.id),
    ["late"],
  );
  continueHook();
  await next;
  await app.waitForRuns(2);
  assert.equal(app.lastSnapshot()?.heldThreadMessages, undefined);
});
