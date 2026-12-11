import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import type { QueuedStartGate } from "../dist/session-supervisor.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

/** While set, model calls wait for it, so a test can queue messages during a running turn. */
let modelGate: Promise<void> | undefined;

const streamFunction: StreamFunction = (model) => {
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
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "done", reason: "stop", message });
      }, 10),
    )
    .catch(() => undefined);
  return stream;
};

async function setUp(t: TestContext, queuedStartGate: QueuedStartGate) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-queue-settle-"));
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
    queuedStartGate,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...runtimeOptions,
        tools: [],
        resourceLoaderOptions: {
          ...runtimeOptions.resourceLoaderOptions,
          extensionFactories: [...(runtimeOptions.resourceLoaderOptions?.extensionFactories ?? [])],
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
  const firstRuntime = runtime;

  // The driver awaits listeners, so holding the first run's completion holds every event after
  // it: the app still sees that run as running, as it does when its events lag behind pi.
  let holdCompletion = false;
  let releaseCompletion!: () => void;
  const completionHeld = new Promise<void>((resolve) => {
    releaseCompletion = resolve;
  });
  const events: SessionDriverEvent[] = [];
  let lastSnapshot: Extract<SessionDriverEvent, { type: "sessionUpdated" }>["snapshot"] | undefined;
  let markCompletionHeldSeen!: () => void;
  const completionHeldSeen = new Promise<void>((resolve) => {
    markCompletionHeldSeen = resolve;
  });
  const runWaiters: Array<{ runs: number; resolve: () => void }> = [];
  const unsubscribe = driver.subscribe(ref, async (event) => {
    events.push(event);
    if (event.type === "sessionUpdated") lastSnapshot = event.snapshot;
    if (holdCompletion && event.type === "runCompleted") {
      markCompletionHeldSeen();
      await completionHeld;
    }
    if (event.type === "runCompleted") {
      const seen = events.filter((entry) => entry.type === "runCompleted").length;
      for (const waiter of runWaiters.filter((entry) => entry.runs <= seen)) waiter.resolve();
    }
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
    runtime: () => firstRuntime,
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
    /** Resolves when `runCompleted` has been seen `runs` times in total, then waits for pi to idle. */
    async nextRuns(runs: number) {
      if (count("runCompleted") < runs) {
        await new Promise<void>((resolve) => runWaiters.push({ runs, resolve }));
      }
      await firstRuntime.session.waitForIdle();
    },
    completionHeldSeen,
    queuedIds: () => lastSnapshot?.queuedMessages?.map((message) => message.id) ?? [],
    async newSession() {
      const created = await driver.createSession(
        { workspaceId: "queue-workspace-2", path: cwd },
        { initialModel: { provider: "queue-test", modelId: "scripted" } },
      );
      return {
        ref: created.ref,
        queue: (...texts: string[]) => {
          const now = new Date().toISOString();
          return driver.replaceQueuedMessages(
            created.ref,
            texts.map((text) => ({
              id: `${text}#0`,
              mode: "followUp" as const,
              text,
              createdAt: now,
              updatedAt: now,
            })),
          );
        },
      };
    },
    turns: () =>
      firstRuntime.session.messages.flatMap((message) =>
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
  };
}

interface GateRequest {
  readonly sessionKey: string;
  readonly messageId: string;
  grant(): void;
  readonly aborted: Promise<void>;
}

function controlledGate() {
  const requests: GateRequest[] = [];
  const released: Array<{ sessionKey: string; messageId: string }> = [];
  const askWaiters: Array<{ n: number; resolve: () => void }> = [];
  const releaseWaiters: Array<{ n: number; resolve: () => void }> = [];
  const wake = (waiters: typeof askWaiters, count: number) => {
    for (const waiter of waiters.filter((entry) => entry.n <= count)) waiter.resolve();
  };
  const keyOf = (ref: { workspaceId: string; sessionId: string }) =>
    `${ref.workspaceId}/${ref.sessionId}`;
  const gate: QueuedStartGate = {
    acquire: (request, signal) =>
      new Promise<void>((resolve, reject) => {
        let markAborted!: () => void;
        const aborted = new Promise<void>((done) => {
          markAborted = done;
        });
        requests.push({
          sessionKey: keyOf(request.sessionRef),
          messageId: request.messageId,
          grant: resolve,
          aborted,
        });
        signal.addEventListener("abort", () => {
          markAborted();
          reject(new Error("aborted"));
        });
        wake(askWaiters, requests.length);
      }),
    release: (sessionRef, messageId) => {
      released.push({ sessionKey: keyOf(sessionRef), messageId });
      wake(releaseWaiters, released.length);
    },
  };
  return {
    gate,
    requests,
    released,
    /** Resolves when the gate has been asked `n` times in total. */
    asked: (n: number) =>
      requests.length >= n
        ? Promise.resolve()
        : new Promise<void>((resolve) => askWaiters.push({ n, resolve })),
    /** Resolves when `release` has been called `n` times in total. */
    releasedTimes: (n: number) =>
      released.length >= n
        ? Promise.resolve()
        : new Promise<void>((resolve) => releaseWaiters.push({ n, resolve })),
  };
}

const keyOf = (ref: { workspaceId: string; sessionId: string }) =>
  `${ref.workspaceId}/${ref.sessionId}`;

await test("a queued message starts only after its slot is granted", async (t) => {
  const control = controlledGate();
  const app = await setUp(t, control.gate);

  await app.queue("Hello");
  await control.asked(1);
  assert.equal(control.requests[0]?.messageId, "Hello#0");
  assert.equal(control.requests[0]?.sessionKey, keyOf(app.ref));
  // The same queue again: a message started without a grant would be gone from it.
  await app.queue("Hello");
  assert.deepEqual(app.queuedIds(), ["Hello#0"], "nothing starts before the grant");
  assert.deepEqual(app.turns(), []);

  control.requests[0]?.grant();
  await app.nextRuns(1);
  assert.deepEqual(app.turns(), ["Hello", "-"], "the message starts exactly once");

  await app.queue("Later");
  await control.asked(2);
  await app.queue();
  await control.requests[1]?.aborted;
  await app.queue("Barrier");
  await control.asked(3);
  assert.equal(control.requests[2]?.messageId, "Barrier#0", "the next ask is for the next message");
  assert.equal(app.count("runCompleted"), 1);
  assert.deepEqual(app.turns(), ["Hello", "-"], "no turn starts");
});

await test("a withdrawn queued-start request releases its grant", async (t) => {
  const control = controlledGate();
  const app = await setUp(t, control.gate);

  await app.queue("First");
  await control.asked(1);
  await app.queue();
  await control.requests[0]?.aborted;
  await control.releasedTimes(1);
  assert.deepEqual(control.released, [{ sessionKey: keyOf(app.ref), messageId: "First#0" }]);
});

await test("a queued start runs only the message it was granted for", async (t) => {
  const control = controlledGate();
  const app = await setUp(t, control.gate);

  await app.queue("First", "Replacement");
  await control.asked(1);
  assert.equal(control.requests[0]?.messageId, "First#0");
  await app.queue("Replacement");
  control.requests[0]?.grant();
  await control.asked(2);
  assert.equal(control.requests[1]?.messageId, "Replacement#0");
  assert.deepEqual(control.released, [{ sessionKey: keyOf(app.ref), messageId: "First#0" }]);
  assert.equal(app.count("runCompleted"), 0, "nothing ran on First's grant");

  control.requests[1]?.grant();
  await app.nextRuns(1);
  assert.deepEqual(app.turns(), ["Replacement", "-"]);
});

await test("an extension turn withdraws the pending queued-start request", async (t) => {
  const control = controlledGate();
  const app = await setUp(t, control.gate);

  await app.queue("Later");
  await control.asked(1);
  await app
    .runtime()
    .session.sendCustomMessage(
      { customType: "turn-gate-test", content: "An extension turn", display: true },
      { triggerTurn: true },
    );
  await control.requests[0]?.aborted;
  await control.releasedTimes(1);
  await app.nextRuns(1);
  assert.equal(app.turns().filter((turn) => turn === "Later").length, 1);
  assert.deepEqual(control.released, [{ sessionKey: keyOf(app.ref), messageId: "Later#0" }]);

  await app.queue("Barrier");
  await control.asked(2);
  assert.equal(control.requests[1]?.messageId, "Barrier#0");
});

await test("a closed session asks the gate no more", async (t) => {
  const control = controlledGate();
  const app = await setUp(t, control.gate);

  await app.queue("First");
  await control.asked(1);
  await app.queue("First", "Second");
  await app.driver.closeSession(app.ref);
  await control.requests[0]?.aborted;

  const other = await app.newSession();
  await other.queue("Barrier");
  await control.asked(2);
  assert.equal(control.requests[1]?.messageId, "Barrier#0");
  assert.equal(control.requests[1]?.sessionKey, keyOf(other.ref));
});

await test("an older event snapshot does not undo a queue write", async (t) => {
  const control = controlledGate();
  const app = await setUp(t, control.gate);

  app.holdCompletion();
  const started = app.driver.sendUserMessage(app.ref, { text: "Start" });
  await app.completionHeldSeen;
  // The sessionUpdated built with the held runCompleted waits behind it with an empty queue.
  await app.queue("one");
  app.releaseCompletion();
  await started;
  // The gate is asked only after the event queue has drained.
  await control.asked(1);
  assert.deepEqual(app.queuedIds(), ["one#0"]);
});
