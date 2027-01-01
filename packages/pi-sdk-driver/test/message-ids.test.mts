import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fsPromises, { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import {
  SESSION_BUSY_ERROR_CODE,
  type SessionDriverEvent,
  type SessionRef,
  type SessionTranscriptItem,
} from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

// An agent thread sets these; with them the catalog store refuses to write.
delete process.env.PI_GUI_PROCESS_ROLE;
delete process.env.PI_GUI_RUNTIME_CONFIG;

type Session = AgentSessionRuntime["session"];
interface CatalogSessions {
  sessions: { upsertSession: (entry: unknown) => Promise<void> };
}
type StreamFunction = Session["agent"]["streamFunction"];

const EXTENSION = `export default function (pi) {
  globalThis.__idsPi = pi;
  pi.on("agent_settled", () => globalThis.__holdIdsSettle?.());
  pi.on("turn_start", () => globalThis.__holdIdsTurn?.());
  let handOvers = 0;
  pi.on("input", async (event) => {
    // Lets the hand-over to pi's queue pass, and handles the start itself.
    if (event.text === "handle me on start" && ++handOvers === 1) return undefined;
    if (event.text.startsWith("handle me")) {
      // Long enough for the queue update that started it to go out first.
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { action: "handled" };
    }
    if (event.text === "hold in hook") await globalThis.__holdIdsInput?.();
    return event.text === "hook me" ? { action: "transform", text: "hooked text" } : undefined;
  });
  pi.on("message_end", async (event) => {
    const message = event.message;
    if (message.role === "user" && JSON.stringify(message.content).includes("unsaved direct")) {
      pi.sendUserMessage("saved later", { deliverAs: "followUp" });
    }
    if (message.role === "user" && JSON.stringify(message.content).includes("hold write")) {
      await globalThis.__holdIdsWrite?.();
    }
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

await test("a message is taken once written, and queued until then", async (t) => {
  const { workspace, sessions, makeDriver } = await setup(t);
  const gates: (() => void)[] = [];
  let held = 0;
  Reflect.set(globalThis, "__holdIdsWrite", () => {
    held += 1;
    return new Promise<void>((resolve) => gates.push(resolve));
  });
  t.after(() => Reflect.deleteProperty(globalThis, "__holdIdsWrite"));
  let releaseReply!: () => void;
  const replyHeld = new Promise<void>((resolve) => {
    releaseReply = resolve;
  });
  let calls = 0;
  let pumping: Promise<void> | undefined;
  const driver = makeDriver((model) => {
    calls += 1;
    if (calls !== 2) return reply(model, "ok");
    const out = createAssistantMessageEventStream();
    pumping = replyHeld.then(async () => {
      for await (const event of reply(model, "ok")) out.push(event);
    });
    return out;
  });
  const ref = await create(driver, workspace);
  const events: SessionDriverEvent[] = [];
  driver.subscribe(ref, (event) => events.push(event));
  const queuedIds = () => {
    const last = [...events].reverse().find((event) => event.type === "sessionUpdated");
    return (last?.snapshot.queuedMessages ?? []).map((message) => message.id);
  };

  let writtenWhenTaken: boolean | undefined;
  const sent = driver.sendUserMessage(
    ref,
    { text: "hold write one", messageId: "id-direct" },
    {
      onAccepted: () => {
        writtenWhenTaken = sessions[0]!.sessionManager
          .getEntries()
          .some((entry) => entry.type === "message" && entry.message.role === "user");
      },
    },
  );
  await waitFor(() => held === 1);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(writtenWhenTaken, undefined, "taken before pi saved it");
  gates.shift()!();
  await sent;
  assert.equal(writtenWhenTaken, true);

  const second = driver.sendUserMessage(ref, { text: "second" });
  await waitFor(() => calls === 2);
  await driver.sendUserMessage(ref, {
    text: "hold write queued",
    deliverAs: "followUp",
    messageId: "id-queued",
  });
  releaseReply();
  await waitFor(() => held === 2);
  assert.deepEqual(queuedIds(), ["id-queued"], "queued until pi saved it");
  assert.ok(!events.some((event) => event.type === "queuedMessageStarted"));
  gates.shift()!();
  await second;
  await pumping;
  await waitFor(() => events.some((event) => event.type === "queuedMessageStarted"));
  await waitFor(() => queuedIds().length === 0);
  await driver.closeSession(ref);
});

await test("a starting queued message leaves the queue only when it was saved or handled", async (t) => {
  const { workspace, sessions, makeDriver } = await setup(t);
  let releaseReply!: () => void;
  const replyHeld = new Promise<void>((resolve) => {
    releaseReply = resolve;
  });
  let releaseEarlier!: () => void;
  const earlierHeld = new Promise<void>((resolve) => {
    releaseEarlier = resolve;
  });
  let calls = 0;
  let holding = false;
  const driver = makeDriver((model) => {
    if (holding) calls += 1;
    const hold = calls === 1 ? earlierHeld : calls === 2 ? replyHeld : undefined;
    if (!hold) return reply(model, "ok");
    const out = createAssistantMessageEventStream();
    void hold
      .then(async () => {
        for await (const event of reply(model, "ok")) out.push(event);
      })
      .catch((error: unknown) => console.error(error));
    return out;
  });
  const ref = await create(driver, workspace);
  const events: SessionDriverEvent[] = [];
  driver.subscribe(ref, (event) => events.push(event));
  const queuedIds = () => {
    const last = [...events].reverse().find((event) => event.type === "sessionUpdated");
    return (last?.snapshot.queuedMessages ?? []).map((message) => message.id);
  };
  await driver.sendUserMessage(ref, { text: "warm up" });
  const manager = sessions[0]!.sessionManager;
  const append = manager.appendMessage.bind(manager);
  let refused = 0;
  manager.appendMessage = (message) => {
    if (message.role === "user" && JSON.stringify(message.content).includes("unsaved")) {
      refused += 1;
      throw new Error("the disk is full");
    }
    return append(message);
  };

  let taken = 0;
  await assert.rejects(
    driver.sendUserMessage(
      ref,
      { text: "unsaved direct", messageId: "id-direct" },
      { onAccepted: () => void (taken += 1) },
    ),
    /pi could not save the message\./,
  );
  assert.equal(taken, 0);
  // The extension's message was saved in the same run, and does not count for the user's.
  assert.match(JSON.stringify(manager.getEntries()), /saved later/);
  holding = true;
  assert.deepEqual(
    events.flatMap((event) =>
      event.type === "runFailed" && event.error.code === "SEND_FAILED"
        ? [event.unsentMessageId]
        : [],
    ),
    ["id-direct"],
  );

  const earlier = driver.sendUserMessage(ref, { text: "go on" });
  await waitFor(() => calls === 1);
  await driver.sendUserMessage(ref, {
    text: "handle me while queued",
    deliverAs: "followUp",
    messageId: "id-early",
  });
  releaseEarlier();
  await earlier;
  await waitFor(() => queuedIds().length === 0);

  const turn = driver.sendUserMessage(ref, { text: "and on" });
  await waitFor(() => calls === 2);
  await driver.sendUserMessage(ref, {
    text: "unsaved queued",
    deliverAs: "followUp",
    messageId: "id-a",
  });
  releaseReply();
  await turn.catch(() => undefined);
  await waitFor(() => refused === 2);
  await waitFor(() => queuedIds().join() === "id-a");
  // Long enough for a second start to reach the failing write.
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.deepEqual(queuedIds(), ["id-a"]);
  assert.equal(refused, 2, "it started again on its own");
  const started = events.flatMap((event) =>
    event.type === "queuedMessageStarted" ? [event.message.id] : [],
  );
  assert.ok(!started.includes("id-a"));
  // It is a queued message again, so the user can delete it.
  await driver.replaceQueuedMessages(ref, []);
  await waitFor(() => queuedIds().length === 0);

  const at = new Date().toISOString();
  const queued = (id: string, text: string) => ({
    id,
    text,
    mode: "followUp" as const,
    createdAt: at,
    updatedAt: at,
  });
  await driver.replaceQueuedMessages(ref, [queued("id-b", "handle me on start")]);
  await waitFor(() => queuedIds().length === 0);
  await driver.closeSession(ref);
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

await test("a fork takes the chosen session id and leaves no other session file", async (t) => {
  const { cwd, workspace, makeDriver } = await setup(t);
  const other = join(cwd, "..", "other");
  await mkdir(other);
  const driver = makeDriver((model) => reply(model, "ok"));
  const ref = await create(driver, workspace);
  for (const text of ["first", "second"]) {
    const done = completed(driver, ref);
    await driver.sendUserMessage(ref, { text });
    await done;
  }
  const source = await driver.getTranscript(ref);
  const [first] = userMessages(source);
  const reply1 = source.find((item) => item.kind === "message" && item.role === "assistant");
  assert.ok(reply1?.kind === "message" && first);
  const agentDir = process.env.PI_CODING_AGENT_DIR!;
  const sessionFiles = async () =>
    (await readdir(join(agentDir, "sessions"), { recursive: true }))
      .filter((file) => file.endsWith(".jsonl"))
      .sort();

  const cases = [
    { name: "same folder", target: workspace, at: reply1.sourceMessageId!, position: "after" },
    {
      name: "another folder",
      target: { workspaceId: "other-workspace", path: other },
      at: reply1.sourceMessageId!,
      position: "after",
    },
    { name: "empty", target: workspace, at: first.sourceMessageId!, position: "before" },
  ] as const;
  for (const { name, target, at, position } of cases) {
    const before = await sessionFiles();
    const sessionId = randomUUID();
    const fork = await driver.forkSession(ref, {
      targetWorkspace: target,
      sourceMessageId: at,
      position,
      sessionId,
    });
    assert.equal(fork.snapshot.ref.sessionId, sessionId, name);
    await driver.closeSession(fork.snapshot.ref);
    const added = (await sessionFiles()).filter((file) => !before.includes(file));
    if (name !== "empty") assert.equal(added.length, 1, name);
    assert.ok(
      added.every((file) => file.endsWith(`_${sessionId}.jsonl`)),
      `${name}: ${added.join(", ")}`,
    );
    const reopened = makeDriver((model) => reply(model, "ok"));
    assert.deepEqual(
      userMessages(await reopened.getTranscript(fork.snapshot.ref)).map((item) => item.text),
      name === "empty" ? [] : ["first"],
      name,
    );
    await reopened.closeSession(fork.snapshot.ref);
  }
  await driver.closeSession(ref);
});

await test("a fork whose session file cannot be written leaves no session file", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  const driver = makeDriver((model) => reply(model, "ok"));
  const ref = await create(driver, workspace);
  const done = completed(driver, ref);
  await driver.sendUserMessage(ref, { text: "first" });
  await done;
  const answer = (await driver.getTranscript(ref)).find(
    (item) => item.kind === "message" && item.role === "assistant",
  );
  assert.ok(answer?.kind === "message");
  const agentDir = process.env.PI_CODING_AGENT_DIR!;
  const sessionFiles = async () =>
    (await readdir(join(agentDir, "sessions"), { recursive: true }))
      .filter((file) => file.endsWith(".jsonl"))
      .sort();

  const before = await sessionFiles();
  const sessionId = randomUUID();
  const write = fsPromises.writeFile;
  const full = t.mock.method(fsPromises, "writeFile", (async (file, data, options) => {
    if (!String(file).includes(sessionId)) return write(file, data, options);
    await write(file, String(data).slice(0, 20), options);
    throw Object.assign(new Error("file too large"), { code: "EFBIG" });
  }) as typeof write);
  syncBuiltinESMExports();
  t.after(() => {
    full.mock.restore();
    syncBuiltinESMExports();
  });
  await assert.rejects(
    driver.forkSession(ref, {
      targetWorkspace: workspace,
      sourceMessageId: answer.sourceMessageId!,
      position: "after",
      sessionId,
    }),
    /file too large/,
  );
  assert.deepEqual(await sessionFiles(), before);
  await driver.closeSession(ref);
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

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

await test("the driver reports when pi took a message", async (t) => {
  const { workspace, sessions, makeDriver } = await setup(t);
  const modelStarted = gate();
  const replyHeld = gate();
  let calls = 0;
  const driver = makeDriver((model) => {
    calls += 1;
    if (calls !== 1) return reply(model, "ok");
    const out = createAssistantMessageEventStream();
    modelStarted.open();
    void replyHeld.promise
      .then(async () => {
        for await (const event of reply(model, "ok")) out.push(event);
      })
      .catch(console.error);
    return out;
  });
  const ref = await create(driver, workspace);
  let accepted = 0;
  const options = {
    onAccepted: () => {
      accepted += 1;
    },
  };

  let open = true;
  const held = driver.sendUserMessage(ref, { text: "held reply" }, options).then(() => {
    open = false;
  });
  try {
    await modelStarted.promise;
    await waitFor(() => accepted === 1);
    assert.equal(open, true);
  } finally {
    replyHeld.open();
  }
  await held;
  assert.equal(accepted, 1);

  accepted = 0;
  const inHook = gate();
  const hookHeld = gate();
  Reflect.set(globalThis, "__holdIdsInput", () => {
    inHook.open();
    return hookHeld.promise;
  });
  t.after(() => Reflect.deleteProperty(globalThis, "__holdIdsInput"));
  const hooked = driver.sendUserMessage(ref, { text: "hold in hook" }, options);
  try {
    await inHook.promise;
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(accepted, 0);
  } finally {
    hookHeld.open();
  }
  await hooked;
  assert.equal(accepted, 1);

  accepted = 0;
  const runtime = sessions[0]!.modelRuntime;
  const { hasConfiguredAuth, checkAuth } = runtime;
  runtime.hasConfiguredAuth = () => false;
  runtime.checkAuth = async () => undefined;
  try {
    await assert.rejects(
      driver.sendUserMessage(ref, { text: "no key" }, options),
      /No API key found/,
    );
  } finally {
    runtime.hasConfiguredAuth = hasConfiguredAuth;
    runtime.checkAuth = checkAuth;
  }
  assert.equal(accepted, 0);

  const atSettle = gate();
  const settleHeld = gate();
  Reflect.set(globalThis, "__holdIdsSettle", () => {
    Reflect.deleteProperty(globalThis, "__holdIdsSettle");
    atSettle.open();
    return settleHeld.promise;
  });
  t.after(() => Reflect.deleteProperty(globalThis, "__holdIdsSettle"));
  const first = driver.sendUserMessage(ref, { text: "before settle" });
  try {
    await atSettle.promise;
    await assert.rejects(
      driver.sendUserMessage(ref, { text: "too early", messageId: "id-early" }, options),
      { code: SESSION_BUSY_ERROR_CODE },
    );
  } finally {
    settleHeld.open();
  }
  await first;
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(accepted, 0);
  assert.equal(await driver.hasUserMessage(ref, "id-early"), false);
  await driver.closeSession(ref);
});

await test("a run that starts settling just before the prompt refuses the send", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  const driver = makeDriver((model) => reply(model, "ok"));
  const ref = await create(driver, workspace);
  const announcing = gate();
  const announced = gate();
  const statuses: string[] = [];
  let holdNext = true;
  driver.subscribe(ref, async (event) => {
    if (event.type !== "sessionUpdated") return;
    statuses.push(event.snapshot.status);
    if (!holdNext || event.snapshot.preview !== "late") return;
    holdNext = false;
    announcing.open();
    await announced.promise;
  });
  const atSettle = gate();
  const settleHeld = gate();
  t.after(() => Reflect.deleteProperty(globalThis, "__holdIdsSettle"));

  let accepted = 0;
  const late = driver.sendUserMessage(
    ref,
    { text: "late", messageId: "id-late" },
    {
      onAccepted: () => {
        accepted += 1;
      },
    },
  );
  const refused = assert.rejects(late, { code: SESSION_BUSY_ERROR_CODE });
  await announcing.promise;
  Reflect.set(globalThis, "__holdIdsSettle", () => {
    Reflect.deleteProperty(globalThis, "__holdIdsSettle");
    atSettle.open();
    return settleHeld.promise;
  });
  const other = driver.sendUserMessage(ref, { text: "other" });
  try {
    await atSettle.promise;
    announced.open();
    await refused;
  } finally {
    announced.open();
    settleHeld.open();
  }
  await other;
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(accepted, 0);
  assert.equal(await driver.hasUserMessage(ref, "id-late"), false);
  assert.equal(statuses.includes("failed"), false);
  await driver.closeSession(ref);
});

await test("a queue write answers for the queue only", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  const modelStarted = gate();
  const replyHeld = gate();
  let calls = 0;
  const driver = makeDriver((model) => {
    calls += 1;
    if (calls !== 1) return reply(model, "ok");
    const out = createAssistantMessageEventStream();
    modelStarted.open();
    void replyHeld.promise
      .then(async () => {
        for await (const event of reply(model, "ok")) out.push(event);
      })
      .catch(console.error);
    return out;
  });
  const ref = await create(driver, workspace);
  let queued: readonly string[] = [];
  driver.subscribe(ref, (event) => {
    if (event.type === "sessionUpdated") {
      queued = (event.snapshot.queuedMessages ?? []).map((message) => message.text);
    }
  });
  const running = driver.sendUserMessage(ref, { text: "run" });
  await modelStarted.promise;
  const message = (id: string, text: string) => ({
    id,
    text,
    mode: "followUp" as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const kept = message("id-kept", "kept");

  // The save fails after the message is queued: it is queued all the same.
  const catalogs = (driver as unknown as { supervisor: { catalogs: CatalogSessions } }).supervisor
    .catalogs.sessions;
  const upsert = catalogs.upsertSession;
  catalogs.upsertSession = async () => {
    throw new Error("disk full");
  };
  try {
    await driver.replaceQueuedMessages(ref, [kept]);
  } finally {
    catalogs.upsertSession = upsert;
  }
  assert.deepEqual(queued, ["kept"]);

  // pi refuses to queue an extension command: the refused message must not stay.
  await assert.rejects(
    driver.replaceQueuedMessages(ref, [kept, message("id-refused", "/ext-steer")]),
    /cannot be queued/,
  );
  const held = (await driver.openSession(ref)).queuedMessages ?? [];
  assert.deepEqual(
    held.map((entry) => entry.text),
    ["kept"],
  );

  replyHeld.open();
  await running;

  // The session closes before the write's turn comes: nothing is queued, so it must not say ok.
  const skipped = assert.rejects(
    driver.replaceQueuedMessages(ref, [message("id-closed", "too late")]),
    /session closed/,
  );
  await driver.closeSession(ref);
  await skipped;
});

await test("a refused send leaves an extension's run shown as running", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  const modelStarted = gate();
  const replyHeld = gate();
  const driver = makeDriver((model) => {
    const out = createAssistantMessageEventStream();
    modelStarted.open();
    void replyHeld.promise
      .then(async () => {
        for await (const event of reply(model, "ok")) out.push(event);
      })
      .catch(console.error);
    return out;
  });
  const ref = await create(driver, workspace);
  t.after(() => Reflect.deleteProperty(globalThis, "__idsPi"));
  const announcing = gate();
  const announced = gate();
  let holdNext = true;
  let status = "";
  driver.subscribe(ref, async (event) => {
    if (event.type !== "sessionUpdated") return;
    status = event.snapshot.status;
    if (!holdNext || event.snapshot.preview !== "late") return;
    holdNext = false;
    announcing.open();
    await announced.promise;
  });
  const done = completed(driver, ref);

  const refused = assert.rejects(
    driver.sendUserMessage(ref, { text: "late" }, { onAccepted: () => {} }),
    { code: SESSION_BUSY_ERROR_CODE },
  );
  try {
    await announcing.promise;
    const pi = Reflect.get(globalThis, "__idsPi") as { sendUserMessage: (text: string) => void };
    pi.sendUserMessage("from the extension");
    await modelStarted.promise;
    announced.open();
    await refused;
    const snapshot = await driver.openSession(ref);
    assert.equal(snapshot.status, "running");
    assert.ok(snapshot.runningRunId);
    assert.notEqual(snapshot.preview, "late");
    await waitFor(() => status === "running");
  } finally {
    announced.open();
    replyHeld.open();
  }
  await done;
  await driver.closeSession(ref);
});

await test("a failed queue write is not handed back to pi during a pause", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  const modelStarted = gate();
  const replyHeld = gate();
  let calls = 0;
  const driver = makeDriver((model) => {
    calls += 1;
    if (calls !== 1) return reply(model, "ok");
    const out = createAssistantMessageEventStream();
    modelStarted.open();
    void replyHeld.promise
      .then(async () => {
        for await (const event of reply(model, "ok")) out.push(event);
      })
      .catch(console.error);
    return out;
  });
  const ref = await create(driver, workspace);
  const running = driver.sendUserMessage(ref, { text: "run" });
  await modelStarted.promise;
  const message = (id: string, text: string) => ({
    id,
    text,
    mode: "followUp" as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const kept = message("id-kept", "hold in hook");
  await driver.replaceQueuedMessages(ref, [kept]);

  const inHook = gate();
  const hookHeld = gate();
  let handed = 0;
  Reflect.set(globalThis, "__holdIdsInput", () => {
    handed += 1;
    inHook.open();
    return hookHeld.promise;
  });
  t.after(() => Reflect.deleteProperty(globalThis, "__holdIdsInput"));
  const refused = assert.rejects(
    driver.replaceQueuedMessages(ref, [kept, message("id-refused", "/ext-steer")]),
    /cannot be queued/,
  );
  let paused: Promise<void> | undefined;
  try {
    await inHook.promise;
    paused = driver.requestPause(ref);
  } finally {
    hookHeld.open();
  }
  await refused;
  await paused;
  assert.equal(handed, 1, "pi got the queue back during the pause");
  const held = (await driver.openSession(ref)).queuedMessages ?? [];
  assert.deepEqual(
    held.map((entry) => entry.text),
    ["hold in hook"],
  );
  replyHeld.open();
  await running;
  await driver.closeSession(ref);
});

await test("a message pi took but did not start is sent once", async (t) => {
  const { workspace, sessions, makeDriver } = await setup(t);
  const run = async (...changes: ("keeps" | "removes" | "refused")[]) => {
    const userTexts: string[] = [];
    const contexts: string[] = [];
    const modelStarted = gate();
    const replyHeld = gate();
    const driver = makeDriver((model, context) => {
      contexts.push(JSON.stringify(context));
      const last = context.messages.filter((message) => message.role === "user").at(-1);
      userTexts.push(JSON.stringify(last?.content));
      if (contexts.length !== 1) return reply(model, "ok");
      const out = createAssistantMessageEventStream();
      modelStarted.open();
      void replyHeld.promise
        .then(async () => {
          for await (const event of reply(model, "held")) out.push(event);
        })
        .catch(console.error);
      return out;
    });
    const ref = await create(driver, workspace);
    const events: SessionDriverEvent[] = [];
    driver.subscribe(ref, (event) => events.push(event));
    const hold = driver.sendUserMessage(ref, { text: "hold" }).catch(() => undefined);
    await modelStarted.promise;
    await driver.sendUserMessage(ref, {
      text: "waiting",
      deliverAs: "followUp",
      messageId: "id-waiting",
    });
    const agent = sessions.at(-1)!.agent;
    const prepare = agent.prepareNextTurnWithContext;
    let failed = false;
    agent.prepareNextTurnWithContext = async (...args) => {
      if (failed) return prepare?.(...args);
      failed = true;
      for (const change of changes) {
        const at = new Date().toISOString();
        const waiting = {
          id: "id-waiting",
          text: "waiting",
          mode: "followUp" as const,
          createdAt: at,
          updatedAt: at,
        };
        if (change === "refused") {
          const command = { ...waiting, id: "id-command", text: "/ext-steer" };
          await assert.rejects(driver.replaceQueuedMessages(ref, [command]), /extension command/i);
        } else {
          await driver.replaceQueuedMessages(ref, change === "keeps" ? [waiting] : []);
        }
      }
      throw new Error("preparation failed");
    };
    const started = () =>
      events.filter(
        (event) => event.type === "queuedMessageStarted" && event.message.id === "id-waiting",
      ).length;
    replyHeld.open();
    await hold;
    await waitFor(() => events.some((event) => event.type === "runFailed"));
    if (changes.at(-1) === "removes") await new Promise((resolve) => setTimeout(resolve, 500));
    else await waitFor(() => events.some((event) => event.type === "runCompleted"));
    await driver.closeSession(ref);
    return {
      failed: events.some((event) => event.type === "runFailed"),
      waiting: userTexts.filter((text) => text.includes("waiting")).length,
      sent: contexts.some((context) => context.includes("waiting")),
      started: started(),
    };
  };

  for (const changes of [[], ["keeps"], ["refused"]] as const) {
    const result = await run(...changes);
    assert.deepEqual(
      { failed: result.failed, waiting: result.waiting, started: result.started },
      { failed: true, waiting: 1, started: 1 },
      `queue changes: ${changes.join(", ") || "none"}`,
    );
  }
  for (const changes of [["removes"], ["keeps", "removes"]] as const) {
    const removed = await run(...changes);
    assert.deepEqual(
      { failed: removed.failed, sent: removed.sent },
      { failed: true, sent: false },
      `queue changes: ${changes.join(", ")}`,
    );
  }
});

await test("no snapshot leaves out a started message before the app is told", async (t) => {
  const { workspace, makeDriver } = await setup(t);
  let releaseWrite: (() => void) | undefined;
  let holdWrite = false;
  Reflect.set(globalThis, "__holdIdsWrite", () => {
    if (!holdWrite) return Promise.resolve();
    return new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
  });
  t.after(() => Reflect.deleteProperty(globalThis, "__holdIdsWrite"));
  let releaseReply!: () => void;
  const replyHeld = new Promise<void>((resolve) => {
    releaseReply = resolve;
  });
  let calls = 0;
  const driver = makeDriver((model) => {
    calls += 1;
    if (calls !== 1) return reply(model, "ok");
    const out = createAssistantMessageEventStream();
    void replyHeld
      .then(async () => {
        for await (const event of reply(model, "ok")) out.push(event);
      })
      .catch((error: unknown) => console.error(error));
    return out;
  });
  const ref = await create(driver, workspace);
  const events: SessionDriverEvent[] = [];
  let blockEvents = false;
  let unblock!: () => void;
  const unblocked = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  driver.subscribe(ref, async (event) => {
    events.push(event);
    // Earlier events stay undelivered, so the one for the started message waits behind them.
    if (blockEvents && event.type === "sessionUpdated") await unblocked;
  });

  const first = driver.sendUserMessage(ref, { text: "first" });
  await waitFor(() => calls === 1);
  await driver.sendUserMessage(ref, {
    text: "hold write queued",
    deliverAs: "followUp",
    messageId: "id-queued",
  });
  holdWrite = true;
  blockEvents = true;
  releaseReply();
  await waitFor(() => releaseWrite !== undefined);
  releaseWrite!();
  await new Promise((resolve) => setTimeout(resolve, 100));
  const snapshot = await driver.openSession(ref);
  assert.ok(!events.some((event) => event.type === "queuedMessageStarted"));
  assert.deepEqual(
    (snapshot.queuedMessages ?? []).map((message) => message.id),
    ["id-queued"],
  );

  unblock();
  await first;
  await waitFor(() => events.some((event) => event.type === "queuedMessageStarted"));
  const after = await driver.openSession(ref);
  assert.equal(after.queuedMessages, undefined);
  await driver.closeSession(ref);
});
