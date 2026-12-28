import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent, SessionRef, SessionTranscriptItem } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

// An agent thread sets these; with them the catalog store refuses to write.
delete process.env.PI_GUI_PROCESS_ROLE;
delete process.env.PI_GUI_RUNTIME_CONFIG;

type Session = AgentSessionRuntime["session"];
type StreamFunction = Session["agent"]["streamFunction"];

const EXTENSION = `export default function (pi) {
  pi.on("agent_settled", () => globalThis.__holdIdsSettle?.());
  pi.on("turn_start", () => globalThis.__holdIdsTurn?.());
  pi.on("input", (event) =>
    event.text === "hook me" ? { action: "transform", text: "hooked text" } : undefined,
  );
  pi.on("message_end", (event) => {
    const message = event.message;
    if (message.role !== "user" || !JSON.stringify(message.content).includes("replace me")) return;
    return {
      message: {
        role: "user",
        content: [{ type: "text", text: "replaced" }],
        timestamp: message.timestamp,
      },
    };
  });
  pi.registerCommand("ext-steer", {
    description: "Queue the extension's own message",
    handler: async () => {
      pi.sendUserMessage("same", { deliverAs: "steer" });
    },
  });
}
`;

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

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-message-ids-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(cwd);
  await mkdir(join(agentDir, "extensions"));
  await mkdir(join(agentDir, "prompts"));
  await writeFile(join(agentDir, "extensions", "ids.ts"), EXTENSION);
  await writeFile(join(agentDir, "prompts", "tpl.md"), "expanded template\n");
  await writeFile(join(cwd, "note.txt"), "a note\n");
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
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
        "ids-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );
  const sessions: Session[] = [];
  const makeDriver = (streamFunction: StreamFunction) =>
    new PiSdkDriver({
      agentDir,
      catalogFilePath: join(root, "catalogs.json"),
      createAgentSessionRuntimeImpl: async (runtimeOptions) => {
        const runtime = await createAgentSessionRuntimeWithNpmFallback(runtimeOptions);
        runtime.session.agent.streamFunction = streamFunction;
        sessions.push(runtime.session);
        return runtime;
      },
    });
  const workspace = { workspaceId: "ids-workspace", path: cwd };
  return { cwd, workspace, sessions, makeDriver };
}

const create = async (driver: PiSdkDriver, workspace: { workspaceId: string; path: string }) =>
  (
    await driver.createSession(workspace, {
      initialModel: { provider: "ids-test", modelId: "scripted" },
    })
  ).ref;

function completed(driver: PiSdkDriver, ref: SessionRef): Promise<void> {
  return new Promise((resolve) => {
    const off = driver.subscribe(ref, (event) => {
      if (event.type === "runCompleted") {
        off();
        resolve();
      }
    });
  });
}

const userMessages = (items: readonly SessionTranscriptItem[]) =>
  items.flatMap((item) => (item.kind === "message" && item.role === "user" ? [item] : []));

const waitFor = async (check: () => boolean) => {
  for (let attempt = 0; attempt < 500 && !check(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.ok(check(), "timed out");
};

await test("queued messages leave the queue by id when pi changes their text", async (t) => {
  const { cwd, workspace, sessions, makeDriver } = await setup(t);
  let calls = 0;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let modelStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    modelStarted = resolve;
  });
  let pumping: Promise<void> | undefined;
  const driver = makeDriver((model) => {
    calls += 1;
    const text = `reply ${calls}`;
    if (calls !== 1) return reply(model, text);
    const out = createAssistantMessageEventStream();
    modelStarted();
    pumping = held.then(async () => {
      for await (const event of reply(model, text)) out.push(event);
    });
    return out;
  });
  const ref = await create(driver, workspace);
  const events: SessionDriverEvent[] = [];
  driver.subscribe(ref, (event) => events.push(event));
  const finished = completed(driver, ref);
  const hold = driver.sendUserMessage(ref, { text: "hold" });
  await started;

  const file = {
    kind: "file" as const,
    name: "note.txt",
    mimeType: "text/plain",
    fsPath: join(cwd, "note.txt"),
  };
  await driver.sendUserMessage(ref, { text: "/tpl", deliverAs: "steer", messageId: "id-template" });
  await driver.sendUserMessage(ref, { text: "hook me", deliverAs: "steer", messageId: "id-hook" });
  await driver.sendUserMessage(ref, {
    text: "see file",
    attachments: [file],
    deliverAs: "followUp",
    messageId: "id-file",
  });
  await driver.sendUserMessage(ref, {
    text: "same",
    deliverAs: "followUp",
    messageId: "id-same-1",
  });
  await driver.sendUserMessage(ref, {
    text: "same",
    deliverAs: "followUp",
    messageId: "id-same-2",
  });
  await driver.sendUserMessage(ref, { text: "/ext-steer" });
  await waitFor(() => sessions[0]!.getSteeringMessages().length === 3);

  release();
  await hold;
  await finished;
  await pumping;

  const ids = ["id-template", "id-hook", "id-file", "id-same-1", "id-same-2"];
  assert.deepEqual(
    events.flatMap((event) => (event.type === "queuedMessageStarted" ? [event.message.id] : [])),
    ids,
  );
  const gone = new Set<string>();
  for (const event of events) {
    if (event.type === "queuedMessageStarted") gone.add(event.message.id);
    else if (event.type === "sessionUpdated" || event.type === "runCompleted") {
      for (const message of event.snapshot.queuedMessages ?? []) {
        assert.ok(!gone.has(message.id), `${message.id} came back to the queue`);
      }
    }
  }
  const users = userMessages(await driver.getTranscript(ref));
  assert.deepEqual(
    users.map((item) => item.messageId),
    [undefined, "id-template", "id-hook", undefined, "id-file", "id-same-1", "id-same-2"],
  );
  assert.equal(users[3]!.text, "same");
  await driver.closeSession(ref);
});

await test("a send that pi defers during agent_settled keeps its id", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  const stream: StreamFunction = (model) => reply(model, "ok");
  const driver = makeDriver(stream);
  const ref = await create(driver, workspace);
  let entered!: () => void;
  const atSettle = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  Reflect.set(globalThis, "__holdIdsSettle", () => {
    Reflect.deleteProperty(globalThis, "__holdIdsSettle");
    entered();
    return hold;
  });
  t.after(() => Reflect.deleteProperty(globalThis, "__holdIdsSettle"));
  let runs = 0;
  driver.subscribe(ref, (event) => {
    if (event.type === "runCompleted") runs += 1;
  });
  const first = driver.sendUserMessage(ref, { text: "first", messageId: "id-first" });
  try {
    await atSettle;
    await driver.sendUserMessage(ref, { text: "second", messageId: "id-second" });
  } finally {
    release();
  }
  await first;
  await waitFor(() => runs === 2);

  const marks = async (target: PiSdkDriver) =>
    userMessages(await target.getTranscript(ref)).map((item) => [item.text, item.messageId]);
  const expected = [
    ["first", "id-first"],
    ["second", "id-second"],
  ];
  assert.deepEqual(await marks(driver), expected);
  await driver.closeSession(ref);
  const reopened = makeDriver(stream);
  assert.deepEqual(await marks(reopened), expected);
  await reopened.closeSession(ref);
});

await test("the id is saved with the message and never reaches the model", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  const contexts: string[] = [];
  const stream: StreamFunction = (model, context) => {
    contexts.push(JSON.stringify(context));
    return reply(model, "ok");
  };
  const driver = makeDriver(stream);
  const ref = await create(driver, workspace);
  const send = async (target: PiSdkDriver, to: SessionRef, text: string, extra: object) => {
    const done = completed(target, to);
    await target.sendUserMessage(to, { text, ...extra });
    await done;
  };
  await send(driver, ref, "first", { messageId: "id-a", sentFrom: "phone" });
  await send(driver, ref, "replace me", { messageId: "id-b" });

  const marks = async (target: PiSdkDriver, of: SessionRef) =>
    userMessages(await target.getTranscript(of))
      .slice(0, 2)
      .map((item) => [item.text, item.messageId, item.sentFrom]);
  const expected = [
    ["first", "id-a", "phone"],
    ["replaced", "id-b", undefined],
  ];
  assert.deepEqual(await marks(driver, ref), expected);
  await driver.closeSession(ref);

  const reopened = makeDriver(stream);
  assert.deepEqual(await marks(reopened, ref), expected);
  assert.equal(await reopened.hasUserMessage(ref, "id-a"), true);
  assert.equal(await reopened.hasUserMessage(ref, "id-b"), true);
  assert.equal(await reopened.hasUserMessage(ref, "id-other"), false);

  const second = userMessages(await reopened.getTranscript(ref))[1]!;
  const fork = await reopened.forkSession(ref, {
    targetWorkspace: workspace,
    sourceMessageId: second.sourceMessageId!,
    position: "at",
  });
  assert.deepEqual(await marks(reopened, fork.snapshot.ref), expected);
  await send(reopened, ref, "after reopen", { messageId: "id-c" });

  assert.ok(contexts.length >= 3);
  for (const context of contexts) {
    assert.ok(!context.includes("clientMessageId"), "the id reached the model");
  }
  await reopened.closeSession(ref);
});

await test("a queue change after pi took the message does not send it again", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  t.after(() => Reflect.deleteProperty(globalThis, "__holdIdsTurn"));
  const run = async (options: { editedMessageId?: string }, added: readonly string[]) => {
    const contexts: string[] = [];
    const lastUser: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let modelStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      modelStarted = resolve;
    });
    let pumping: Promise<void> | undefined;
    const driver = makeDriver((model, context) => {
      contexts.push(JSON.stringify(context));
      const last = context.messages.filter((message) => message.role === "user").at(-1);
      lastUser.push(JSON.stringify(last?.content));
      if (contexts.length !== 1) return reply(model, "ok");
      const out = createAssistantMessageEventStream();
      modelStarted();
      pumping = held.then(async () => {
        for await (const event of reply(model, "held")) out.push(event);
      });
      return out;
    });
    const ref = await create(driver, workspace);
    const events: SessionDriverEvent[] = [];
    driver.subscribe(ref, (event) => events.push(event));
    const finished = completed(driver, ref);
    const hold = driver.sendUserMessage(ref, { text: "hold" });
    await started;
    await driver.sendUserMessage(ref, {
      text: "original",
      deliverAs: "followUp",
      messageId: "id-queued",
    });
    let change: Promise<unknown> | undefined;
    Reflect.set(globalThis, "__holdIdsTurn", () => {
      Reflect.deleteProperty(globalThis, "__holdIdsTurn");
      const at = new Date().toISOString();
      const queued = (id: string, text: string) => ({
        id,
        text,
        mode: "followUp" as const,
        createdAt: at,
        updatedAt: at,
      });
      change = driver
        .replaceQueuedMessages(
          ref,
          [queued("id-queued", "EDITED"), ...added.map((text) => queued(`id-${text}`, text))],
          options,
        )
        .then(
          () => undefined,
          (error: unknown) => error,
        );
      return change;
    });
    release();
    await hold;
    await finished;
    await pumping;
    const error = await change;
    await driver.closeSession(ref);
    return { contexts, lastUser, events, error };
  };

  const startsOf = (events: readonly SessionDriverEvent[]) =>
    events.filter(
      (event) => event.type === "queuedMessageStarted" && event.message.id === "id-queued",
    ).length;

  const unnamed = await run({}, []);
  assert.equal(unnamed.error, undefined);
  assert.equal(unnamed.contexts.length, 2);
  assert.ok(unnamed.lastUser[1]!.includes("original"));
  assert.ok(!unnamed.contexts.some((context) => context.includes("EDITED")));
  assert.equal(startsOf(unnamed.events), 1);

  const named = await run({ editedMessageId: "id-queued" }, ["extra"]);
  assert.equal((named.error as Error | undefined)?.message, "The queued message is gone.");
  assert.equal(named.contexts.length, 2);
  assert.ok(named.lastUser[1]!.includes("original"));
  assert.ok(!named.contexts.some((context) => context.includes("extra")));
});
