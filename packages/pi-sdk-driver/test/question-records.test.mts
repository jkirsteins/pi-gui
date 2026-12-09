import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readdir, readFile } from "node:fs/promises";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type {
  AgentSessionRuntime,
  ExtensionAPI,
  ExtensionUIContext,
  ExtensionUIDialogOptions,
} from "@earendil-works/pi-coding-agent";
import { questionOf } from "@pi-gui/session-driver";
import type {
  HostUiRequest,
  HostUiResponse,
  SessionDriverEvent,
  SessionTranscriptItem,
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
    await pending;
    return request;
  };
  const transcript = () => driver.getTranscript(ref);
  return {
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

  const items = await h.transcript();
  assert.deepEqual(
    items.map((item) => item.kind),
    ["message", "message", "question", "question", "message", "message"],
  );
  const [first, second] = questions(items);
  assert.equal(first!.id, `question:${select.requestId}`);
  assert.deepEqual(first!.question, { kind: "select", title, options: ["Red", "Blue"] });
  assert.deepEqual(first!.outcome, { type: "picked", option: "Blue" });
  assert.equal(second!.id, `question:${confirm.requestId}`);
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
  assert.ok(!JSON.stringify(secondCall).includes("Pick a color"));

  await h.driver.closeSession(h.ref);
  await h.driver.openSession(h.ref);
  assert.deepEqual(questions(await h.transcript()), questions(items));
});

await test("each way a question ends has its outcome", async (t) => {
  const h = await fixture(t);
  const ui = () => h.ui();
  const options = ["A", "B"];
  await h.answer(() => ui().select("q1", options), { value: "B" });
  await h.answer(() => ui().confirm("q2", "m"), { confirmed: true });
  await h.answer(() => ui().confirm("q3", "m"), { cancelled: true, reason: "dismissed" });
  await h.answer(() => ui().select("q4", options), { cancelled: true, reason: "dismissed" });
  await h.answer(() => ui().select("q5", options), { cancelled: true, reason: "reply" });
  await h.answer(() => ui().select("q6", options), { cancelled: true, reason: "stopped" });
  await h.answer(() => ui().select("q7", options), { cancelled: true });

  const controller = new AbortController();
  const aborted = ui().select("q8", options, { signal: controller.signal });
  await h.nextQuestion(7);
  controller.abort();
  await aborted;

  const timed = ui().select("q9", options, { timeout: 50 });
  await h.nextQuestion(8);
  await timed;
  await h.sleep(100);

  const records = questions(await h.transcript());
  assert.deepEqual(
    records.map((record) => record.outcome),
    [
      { type: "picked", option: "B" },
      { type: "picked", option: "Confirm" },
      { type: "picked", option: "Cancel" },
      { type: "dismissed" },
      { type: "reply" },
      { type: "stopped" },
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

await test("no question card can skip its record", async (t) => {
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

  const srcDir = fileURLToPath(new URL("../src", import.meta.url));
  const files = (await readdir(srcDir, { recursive: true })).filter((f) => f.endsWith(".ts"));
  const hits: string[] = [];
  for (const file of files) {
    const text = await readFile(join(srcDir, file), "utf8");
    for (
      let i = text.indexOf("pendingHostUiRequests.set(");
      i !== -1;
      i = text.indexOf("pendingHostUiRequests.set(", i + 1)
    ) {
      hits.push(file);
    }
  }
  assert.deepEqual(hits, ["session-supervisor.ts"]);
});

await test("a question left open when the session closes reads closed without an answer", async (t) => {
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

await test("an unclassified request kind fails the typecheck", async () => {
  const configPath = fileURLToPath(new URL("../../session-driver/tsconfig.json", import.meta.url));
  const parsed = ts.getParsedCommandLineOfConfigFile(
    configPath,
    { noEmit: true },
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(String(d.messageText));
      },
    },
  )!;
  const options = { ...parsed.options, noEmit: true };
  const clean = ts.createProgram(parsed.fileNames, options, ts.createCompilerHost(options));
  assert.deepEqual(
    ts
      .getPreEmitDiagnostics(clean)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
    [],
  );

  const host = ts.createCompilerHost(options);
  const readFileOriginal = host.readFile.bind(host);
  host.readFile = (name) => {
    const text = readFileOriginal(name);
    if (text !== undefined && name.endsWith("session-driver/src/types.ts")) {
      return text.replace(
        "export type HostUiRequest =",
        'export type HostUiRequest =\n  | { readonly kind: "unclassified-probe"; readonly requestId: string }',
      );
    }
    return text;
  };
  const probed = ts.getPreEmitDiagnostics(ts.createProgram(parsed.fileNames, options, host));
  assert.ok(probed.length > 0);
  const definingFile = (
    await readdir(join(fileURLToPath(new URL("../../session-driver/src", import.meta.url))))
  ).find((f) => f === "transcript.ts")!;
  assert.ok(probed.some((d) => d.file?.fileName.endsWith(definingFile)));
});
