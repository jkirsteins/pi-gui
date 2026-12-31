import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type {
  AgentSessionEvent,
  AgentSessionRuntime,
  ExtensionFactory,
} from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent, SessionQueuedMessage } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import type { QueuedStartGate } from "../dist/session-supervisor.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];
type Model = Parameters<StreamFunction>[0];
type Content = AssistantMessage["content"];

const RESUMED_NOTE = { customType: "pi-gui:pause-resumed", text: "Resumed after a pause." };
const CUT_NOTE = {
  customType: "pi-gui:pause-cut",
  text: "Paused: the current step was stopped before it finished.",
};

function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function toolCalls(...numbers: number[]): Content {
  return numbers.map((n) => ({
    type: "toolCall" as const,
    id: `call_${n}`,
    name: "slow",
    arguments: { n },
  }));
}

function textReply(text: string): Content {
  return [{ type: "text", text }];
}

/** A scripted reply; it completes once `hold` settles. */
function reply(model: Model, content: Content, hold?: Promise<void>) {
  const stream = createAssistantMessageEventStream();
  const stopReason = content.some((part) => part.type === "toolCall") ? "toolUse" : "stop";
  const message: AssistantMessage = {
    role: "assistant",
    content,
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
    stopReason,
    timestamp: Date.now(),
  };
  stream.push({ type: "start", partial: { ...message, content: [] } });
  (async () => {
    await hold;
    stream.push({ type: "done", reason: stopReason, message });
  })().catch(() => undefined);
  return stream;
}

interface RequestMessage {
  readonly role: string;
  readonly text: string;
  readonly toolCallId?: string;
}

function summarize(messages: readonly unknown[]): RequestMessage[] {
  return messages.map((raw) => {
    const message = raw as { role: string; content: unknown; toolCallId?: string };
    const text =
      typeof message.content === "string"
        ? message.content
        : Array.isArray(message.content)
          ? message.content
              .map((part: { type: string; text?: string; name?: string }) =>
                part.type === "text" ? (part.text ?? "") : `[${part.type}]`,
              )
              .join("")
          : "";
    return {
      role: message.role,
      text,
      ...(message.toolCallId ? { toolCallId: message.toolCallId } : {}),
    };
  });
}

type Script = (model: Model, requestNumber: number) => ReturnType<StreamFunction>;

/** The installed pi runtime and the driver's public API; only model streaming is replaced. */
async function fixture(
  t: TestContext,
  script: Script,
  options: {
    extension?: ExtensionFactory;
    queuedStartGate?: QueuedStartGate;
    /** Use Anthropic with its key in auth.json, so the thread needs a credential to send. */
    signedIn?: boolean;
  } = {},
) {
  const provider = options.signedIn ? "anthropic" : "pause-test";
  const root = await mkdtemp(join(tmpdir(), "pi-gui-thread-pause-"));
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
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Thread pause tests must never use the network");
  });
  t.after(() => assert.equal(fetch.mock.callCount(), 0, "no network request is permitted"));
  const authPath = join(agentDir, "auth.json");
  const signIn = () =>
    writeFile(
      authPath,
      JSON.stringify(options.signedIn ? { anthropic: { type: "api_key", key: "k1" } } : {}),
    );
  await signIn();
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      packages: [],
      compaction: { enabled: false },
      cacheWarming: "off",
      retry: { enabled: false },
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        [provider]: {
          baseUrl: "http://127.0.0.1:9/never-contact",
          ...(options.signedIn ? {} : { apiKey: "LOCAL_TEST_CANARY" }),
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );

  const requests: RequestMessage[][] = [];
  let sessionFile: string | undefined;
  const rawEvents: AgentSessionEvent[] = [];
  const events: SessionDriverEvent[] = [];
  const changed = new Set<() => void>();
  const notify = () => {
    for (const listener of changed) listener();
  };
  let toolGate = gate();
  toolGate.release();
  let toolsStarted = 0;
  const slowTool: ExtensionFactory = (pi) => {
    pi.registerTool({
      name: "slow",
      label: "slow",
      description: "Waits for the test",
      parameters: { type: "object", properties: { n: { type: "number" } } } as never,
      execute: async (_id, params, signal) => {
        toolsStarted += 1;
        notify();
        await new Promise<void>((resolve, reject) => {
          toolGate.promise.then(resolve, reject);
          signal?.addEventListener("abort", () => reject(new Error("aborted by stop")));
        });
        return {
          content: [{ type: "text", text: `slow ${String((params as { n: number }).n)} done` }],
          details: undefined,
        };
      },
    });
  };
  const stream: StreamFunction = (model, context) => {
    requests.push(summarize(context.messages));
    notify();
    return script(model, requests.length);
  };
  const catalogFilePath = join(root, "catalogs.json");
  const makeDriver = (restarted: boolean) =>
    new PiSdkDriver({
      agentDir,
      catalogFilePath,
      ...(options.queuedStartGate && !restarted
        ? { queuedStartGate: options.queuedStartGate }
        : {}),
      createAgentSessionRuntimeImpl: async (runtimeOptions) => {
        const runtime = await createAgentSessionRuntimeWithNpmFallback({
          ...runtimeOptions,
          resourceLoaderOptions: {
            ...runtimeOptions?.resourceLoaderOptions,
            extensionFactories: [
              ...(runtimeOptions?.resourceLoaderOptions?.extensionFactories ?? []),
              slowTool,
              ...(options.extension && !restarted ? [options.extension] : []),
            ],
          },
        });
        runtime.session.agent.streamFunction = stream;
        if (!restarted) {
          sessionFile = runtime.session.sessionFile;
          runtime.session.subscribe((event) => {
            rawEvents.push(event);
            notify();
          });
        }
        return runtime;
      },
    });
  const driver = makeDriver(false);
  const { workspace } = await driver.syncWorkspace(cwd, "Pause");
  const snapshot = await driver.createSession(workspace, {
    initialModel: { provider, modelId: "scripted" },
  });
  const ref = snapshot.ref;
  const unsubscribe = driver.subscribe(ref, (event) => {
    events.push(event);
    notify();
  });
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  function until(predicate: () => boolean) {
    if (predicate()) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const check = () => {
        if (!predicate()) return;
        changed.delete(check);
        resolve();
      };
      changed.add(check);
    });
  }

  return {
    driver,
    ref,
    requests,
    events,
    until,
    signIn,
    signOut: () => writeFile(authPath, "{}"),
    holdTools: () => {
      toolGate = gate();
    },
    releaseTools: () => toolGate.release(),
    toolsStarted: () => toolsStarted,
    completions: () =>
      events.filter(
        (event): event is Extract<SessionDriverEvent, { type: "runCompleted" }> =>
          event.type === "runCompleted",
      ),
    /** A second driver on the same files, as after an app restart. */
    restartedDriver: () => {
      const restarted = makeDriver(true);
      t.after(() => restarted.closeSession(ref));
      return restarted;
    },
    /** Every message of the session file, in order, without pi's own system entries. */
    savedMessages: async (sessionFile: string) => {
      const lines = (await readFile(sessionFile, "utf8")).trim().split("\n");
      return lines
        .map((line) => JSON.parse(line) as { type: string; message?: Record<string, unknown> })
        .filter((entry) => entry.type === "message" || entry.type === "custom_message")
        .map((entry) => entry.message ?? { role: "custom", ...entry })
        .filter((message) => message.role !== "system");
    },
    sessionFile: () => sessionFile,
    workspacePath: cwd,
  };
}

function queued(text: string): SessionQueuedMessage {
  const now = new Date().toISOString();
  return { id: `q-${text}`, mode: "followUp", text, createdAt: now, updatedAt: now };
}

/** A start gate that never grants, as main's turn gate does for a paused tree. */
const holdingGate: QueuedStartGate = {
  acquire: (_request, signal) =>
    new Promise<void>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("withdrawn")));
    }),
  release: () => undefined,
};

await test(
  "a pause waits for the step and makes no next request",
  { timeout: 60000 },
  async (t) => {
    // One tool call, the reply held; a pause and a queued message arrive meanwhile.
    const heldReply = gate();
    const first = await fixture(
      t,
      (model, n) =>
        n === 1 ? reply(model, toolCalls(1), heldReply.promise) : reply(model, textReply("next")),
      { queuedStartGate: holdingGate },
    );
    const sending = first.driver.sendUserMessage(first.ref, { text: "go" });
    await first.until(() => first.requests.length === 1);
    await first.driver.requestPause(first.ref);
    await first.driver.replaceQueuedMessages(first.ref, [queued("first")]);
    await first.driver.replaceQueuedMessages(first.ref, [queued("first"), queued("second")]);
    heldReply.release();
    await sending;
    await first.until(() => first.completions().length === 1);
    assert.equal(first.requests.length, 1, "the model got one request");
    assert.equal(first.completions()[0]?.endedByPause, true);
    const firstFile = first.sessionFile();
    assert.ok(firstFile);
    const firstSaved = await first.savedMessages(firstFile);
    assert.deepEqual(
      firstSaved.map((message) => message.role),
      ["user", "assistant", "toolResult"],
    );
    assert.ok(firstSaved.every((message) => message.stopReason !== "aborted"));
    const afterFirst = await first.driver.openSession(first.ref);
    assert.deepEqual(
      afterFirst.queuedMessages?.map((message) => message.text),
      ["first", "second"],
      "the queued messages stay queued",
    );
    await first.driver.replaceQueuedMessages(first.ref, [
      queued("first"),
      queued("second"),
      queued("third"),
    ]);
    assert.deepEqual(
      (await first.driver.openSession(first.ref)).queuedMessages?.map((message) => message.text),
      ["first", "second", "third"],
    );

    // A batch of two tool calls running when the pause arrives.
    const second = await fixture(t, (model, n) =>
      n === 1 ? reply(model, toolCalls(1, 2)) : reply(model, textReply("next")),
    );
    second.holdTools();
    const secondSending = second.driver.sendUserMessage(second.ref, { text: "go" });
    await second.until(() => second.toolsStarted() === 2);
    await second.driver.requestPause(second.ref);
    second.releaseTools();
    await secondSending;
    await second.until(() => second.completions().length === 1);
    assert.equal(second.requests.length, 1);
    assert.equal(second.completions()[0]?.endedByPause, true);
    const secondFile = second.sessionFile();
    assert.ok(secondFile);
    const secondSaved = await second.savedMessages(secondFile);
    assert.deepEqual(
      secondSaved.map((message) => message.role),
      ["user", "assistant", "toolResult", "toolResult"],
    );
    assert.ok(secondSaved.every((message) => message.stopReason !== "aborted"));

    // A final text reply is not a step that a pause ended.
    const heldFinal = gate();
    const third = await fixture(t, (model) =>
      reply(model, textReply("all done"), heldFinal.promise),
    );
    const thirdSending = third.driver.sendUserMessage(third.ref, { text: "go" });
    await third.until(() => third.requests.length === 1);
    await third.driver.requestPause(third.ref);
    heldFinal.release();
    await thirdSending;
    await third.until(() => third.completions().length === 1);
    assert.equal(third.requests.length, 1);
    assert.equal(third.completions()[0]?.endedByPause, undefined);

    // An extension's continue at the end of the run makes one more step, which ends the same way.
    let continued = false;
    const heldFourth = gate();
    const fourth = await fixture(
      t,
      (model, n) =>
        n === 1 ? reply(model, toolCalls(1), heldFourth.promise) : reply(model, toolCalls(2)),
      {
        extension: (pi) => {
          pi.on("agent_before_settle", () => {
            if (continued) return undefined;
            continued = true;
            return { continue: true };
          });
        },
      },
    );
    const fourthSending = fourth.driver.sendUserMessage(fourth.ref, { text: "go" });
    await fourth.until(() => fourth.requests.length === 1);
    await fourth.driver.requestPause(fourth.ref);
    heldFourth.release();
    await fourthSending;
    await fourth.until(() => fourth.completions().length === 1);
    assert.equal(fourth.requests.length, 2, "the continue made exactly one more request");
    assert.equal(fourth.toolsStarted(), 2, "the second reply's tool ran");
    assert.equal(fourth.completions()[0]?.endedByPause, true);
  },
);

await test(
  "a resumed run sends the saved step once, also after a restart",
  { timeout: 60000 },
  async (t) => {
    const h = await fixture(t, (model, n) =>
      n === 1 ? reply(model, toolCalls(1, 2)) : reply(model, textReply("resumed")),
    );
    h.holdTools();
    const sending = h.driver.sendUserMessage(h.ref, { text: "go" });
    await h.until(() => h.toolsStarted() === 2);
    await h.driver.requestPause(h.ref);
    h.releaseTools();
    await sending;
    await h.until(() => h.completions().length === 1);
    assert.equal(h.completions()[0]?.endedByPause, true);
    await h.driver.closeSession(h.ref);

    const restarted = h.restartedDriver();
    await restarted.syncWorkspace(h.workspacePath, "Pause");
    await restarted.openSession(h.ref);
    await restarted.resumeAfterPause(h.ref, RESUMED_NOTE);
    await h.until(() => h.requests.length === 2);
    const resumed = h.requests[1]!;
    const body = resumed.filter((message) => message.role !== "system");
    assert.deepEqual(
      body.map((message) => message.role),
      ["user", "assistant", "toolResult", "toolResult", "user"],
    );
    assert.deepEqual(
      body.filter((message) => message.role === "toolResult").map((m) => m.toolCallId),
      ["call_1", "call_2"],
    );
    assert.equal(body[0]?.text, "go");
    assert.equal(body[4]?.text, RESUMED_NOTE.text);

    // A run stopped during its tool calls, resumed with the cut-off note.
    const cut = await fixture(t, (model, n) =>
      n === 1 ? reply(model, toolCalls(3, 4)) : reply(model, textReply("resumed")),
    );
    cut.holdTools();
    const cutSending = cut.driver.sendUserMessage(cut.ref, { text: "go" });
    await cut.until(() => cut.toolsStarted() === 2);
    await cut.driver.requestPause(cut.ref);
    await cut.driver.cancelCurrentRun(cut.ref, { keepQueue: true });
    await cutSending.catch(() => undefined);
    await cut.driver.closeSession(cut.ref);
    const cutRestarted = cut.restartedDriver();
    await cutRestarted.syncWorkspace(cut.workspacePath, "Pause");
    await cutRestarted.openSession(cut.ref);
    await cutRestarted.resumeAfterPause(cut.ref, CUT_NOTE);
    await cut.until(() => cut.requests.length === 2);
    const cutBody = cut.requests[1]!.filter((message) => message.role !== "system");
    const resultIds = cutBody
      .filter((message) => message.role === "toolResult")
      .map((message) => message.toolCallId)
      .sort();
    assert.deepEqual(resultIds, ["call_3", "call_4"], "one result for each tool call");
    assert.equal(cutBody.filter((message) => message.text === CUT_NOTE.text).length, 1);
    assert.equal(cutBody.at(-1)?.text, CUT_NOTE.text);
  },
);

const threadDetails = (id: string) => ({
  id,
  kind: "message" as const,
  senderWorkspaceId: "w-1",
  senderSessionId: "s-1",
  project: "proj",
  title: "Sender",
});

await test(
  "resume sends waiting thread messages with the note and queued messages after them",
  { timeout: 60000 },
  async (t) => {
    // The run that the Resume note starts waits in before_agent_start until the test lets it go.
    let starts = 0;
    const reached = gate();
    const allow = gate();
    const h = await fixture(
      t,
      (model, n) => (n === 1 ? reply(model, toolCalls(1)) : reply(model, textReply(`reply ${n}`))),
      {
        queuedStartGate: holdingGate,
        extension: (pi) => {
          pi.on("before_agent_start", async () => {
            starts += 1;
            if (starts !== 2) return;
            reached.release();
            await allow.promise;
          });
        },
      },
    );
    const sending = h.driver.sendUserMessage(h.ref, { text: "go" });
    await h.until(() => h.toolsStarted() === 1);
    h.holdTools();
    await h.driver.requestPause(h.ref);
    h.releaseTools();
    await sending;
    await h.until(() => h.completions().length === 1);
    assert.equal(h.completions()[0]?.endedByPause, true);

    const now = new Date().toISOString();
    const message = (
      id: string,
      text: string,
      mode: "steer" | "followUp",
      thread?: ReturnType<typeof threadDetails>,
    ) => ({
      id,
      mode,
      text,
      createdAt: now,
      updatedAt: now,
      ...(thread ? { threadMessage: thread } : {}),
    });
    const waiting = [
      message("u1", "u1", "followUp"),
      message("T1", "T1", "steer", threadDetails("T1")),
      message("s1", "s1", "followUp"),
      message("T2", "T2", "steer", threadDetails("T2")),
    ];
    await h.driver.replaceQueuedMessages(h.ref, waiting);
    const before = h.requests.length;
    const resuming = h.driver.resumeAfterPause(h.ref, RESUMED_NOTE);
    await reached.promise;
    // A replacement built from the earlier queue arrives while Resume is held: nothing that has
    // gone to pi comes back.
    try {
      await h.driver.replaceQueuedMessages(h.ref, [...waiting, message("u2", "u2", "followUp")]);
    } finally {
      allow.release();
    }
    await resuming;
    await h.until(() => h.requests.length > before);
    const first = h.requests[before]!.filter((entry) => entry.role !== "system");
    assert.deepEqual(
      first.slice(-4).map((entry) => entry.text),
      ["slow 1 done", RESUMED_NOTE.text, "T1", "T2"],
    );
    assert.ok(!first.some((entry) => entry.text === "u1" || entry.text === "s1"));

    await h.until(
      () => h.completions().length >= 2 && h.requests.at(-1)!.some((entry) => entry.text === "u2"),
    );
    const last = h.requests.at(-1)!.map((entry) => entry.text);
    for (const text of ["u1", "T1", "T2", "s1", "u2", RESUMED_NOTE.text]) {
      assert.equal(last.filter((entry) => entry === text).length, 1, text);
    }
    assert.ok(last.indexOf("T2") < last.indexOf("u1") && last.indexOf("u1") < last.indexOf("s1"));
    assert.ok(last.indexOf("s1") < last.indexOf("u2"));
    const transcript = await h.driver.getTranscript(h.ref);
    const custom = transcript.flatMap((item) =>
      item.kind === "custom" && item.customType === "pi-gui.thread-message" ? [item] : [],
    );
    assert.deepEqual(
      custom.map((item) => [item.text, item.threadMessage]),
      [
        ["T1", threadDetails("T1")],
        ["T2", threadDetails("T2")],
      ],
    );
    assert.deepEqual((await h.driver.openSession(h.ref)).queuedMessages ?? [], []);
  },
);

await test(
  "a resume that cannot start rejects and can be tried again",
  { timeout: 60000 },
  async (t) => {
    const previousKey = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    t.after(() => {
      if (previousKey !== undefined) process.env.ANTHROPIC_API_KEY = previousKey;
    });
    for (const cause of ["no credential", "the start fails"] as const) {
      await t.test(cause, async (t) => {
        let broken = false;
        const h = await fixture(
          t,
          (model, n) => (n === 1 ? reply(model, toolCalls(1)) : reply(model, textReply("resumed"))),
          {
            signedIn: cause === "no credential",
            extension: (pi) => {
              pi.on("before_agent_start", (event) => {
                // Pi throws on this while it starts the run.
                if (broken) event.systemPromptOptions.selectedTools = undefined;
                return undefined;
              });
            },
          },
        );
        h.holdTools();
        const sending = h.driver.sendUserMessage(h.ref, { text: "go" });
        await h.until(() => h.toolsStarted() === 1);
        await h.driver.requestPause(h.ref);
        h.releaseTools();
        await sending;
        await h.until(() => h.completions().length === 1);
        const failures = () => h.events.filter((event) => event.type === "runFailed");

        if (cause === "no credential") await h.signOut();
        else broken = true;
        await assert.rejects(
          h.driver.resumeAfterPause(h.ref, RESUMED_NOTE),
          cause === "no credential" ? /Anthropic/ : /selectedTools|undefined/,
        );
        assert.equal(h.requests.length, 1, "the model got no request");
        assert.deepEqual(
          failures().map((event) => event.resumeNotStarted),
          cause === "no credential" ? [] : [true],
        );

        if (cause === "no credential") await h.signIn();
        else broken = false;
        await h.driver.resumeAfterPause(h.ref, RESUMED_NOTE);
        await h.until(() => h.completions().length === 2);
        assert.equal(h.requests.length, 2, "the model got one next request");
        assert.equal(
          h.requests[1]!.filter((message) => message.text === RESUMED_NOTE.text).length,
          1,
        );
      });
    }
  },
);
