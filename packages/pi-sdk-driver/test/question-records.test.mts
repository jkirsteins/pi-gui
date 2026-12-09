import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { SessionManager } from "@earendil-works/pi-coding-agent";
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
  let constructed = 0;
  for (const file of files) {
    const text = await readFile(join(srcDir, file), "utf8");
    assert.ok(!text.includes("pendingHostUiRequests"), `${file} still names pendingHostUiRequests`);
    constructed += text.split("new PendingDialogs(").length - 1;
  }
  assert.equal(constructed, 1, "exactly one PendingDialogs is constructed");

  const dialogsPath = join(srcDir, "host-dialogs.ts");
  const source = ts.createSourceFile(
    dialogsPath,
    await readFile(dialogsPath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const lineOf = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const allowed = new Set(["get", "delete", "keys", "size", "set"]);
  let sets = 0;
  let askText = "";
  const visit = (node: ts.Node): void => {
    if (ts.isMethodDeclaration(node) && node.name.getText(source) === "ask") {
      askText = node.getText(source);
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ThisKeyword &&
      ts.isPrivateIdentifier(node.name) &&
      node.name.text === "#pending"
    ) {
      const parent = node.parent;
      assert.ok(
        ts.isPropertyAccessExpression(parent) &&
          parent.expression === node &&
          allowed.has(parent.name.text),
        `#pending escapes at line ${lineOf(node)}`,
      );
      if (parent.name.text === "set") {
        const call = parent.parent;
        assert.ok(
          ts.isCallExpression(call) && call.expression === parent,
          `#pending.set is not called at line ${lineOf(node)}`,
        );
        let method: ts.Node | undefined = node;
        while (method && !ts.isMethodDeclaration(method)) method = method.parent;
        assert.ok(
          method && ts.isMethodDeclaration(method) && method.name.getText(source) === "ask",
          `#pending.set outside ask at line ${lineOf(node)}`,
        );
        sets += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.equal(sets, 1, "exactly one #pending.set");
  assert.ok(askText.includes("questionOf(") && askText.includes("recorder.asked("));

  const at = (node: ts.Node, file: ts.SourceFile) =>
    file.getLineAndCharacterOfPosition(node.getStart()).line + 1;

  for (const statement of source.statements) {
    const allowedTop =
      ts.isImportDeclaration(statement) ||
      (ts.isInterfaceDeclaration(statement) && statement.name.text === "DialogRecorder") ||
      (ts.isClassDeclaration(statement) && statement.name?.text === "PendingDialogs");
    assert.ok(allowedTop, `top-level rule: unexpected statement at line ${at(statement, source)}`);
  }

  const dialogsClass = source.statements.find(
    (statement): statement is ts.ClassDeclaration =>
      ts.isClassDeclaration(statement) && statement.name?.text === "PendingDialogs",
  );
  assert.ok(dialogsClass, "class-members rule: PendingDialogs is missing");
  const members = dialogsClass.members.map((member) => {
    const isStatic =
      ts.getCombinedModifierFlags(member as ts.Declaration) & ts.ModifierFlags.Static;
    const name = member.name?.getText(source) ?? "";
    const kind = isStatic
      ? "other"
      : ts.isPropertyDeclaration(member)
        ? "property"
        : ts.isMethodDeclaration(member)
          ? "method"
          : ts.isGetAccessorDeclaration(member)
            ? "get"
            : "other";
    return [kind, kind === "other" ? `line ${at(member, source)}` : name];
  });
  assert.deepEqual(
    members.sort((x, y) => `${x[0]}${x[1]}`.localeCompare(`${y[0]}${y[1]}`)),
    [
      ["get", "size"],
      ["method", "#record"],
      ["method", "ask"],
      ["method", "cancelAll"],
      ["method", "ids"],
      ["method", "respond"],
      ["property", "#pending"],
    ],
    "class-members rule: PendingDialogs holds exactly one field and the listed methods",
  );

  const pendingField = dialogsClass.members.find(
    (member): member is ts.PropertyDeclaration =>
      ts.isPropertyDeclaration(member) && member.name.getText(source) === "#pending",
  );
  const init = pendingField?.initializer;
  assert.ok(
    init &&
      ts.isNewExpression(init) &&
      ts.isIdentifier(init.expression) &&
      init.expression.text === "Map",
    "one-field rule: #pending must be initialised with new Map",
  );

  const constructions: string[][] = [];
  const collect = (node: ts.Node): void => {
    if (ts.isNewExpression(node)) {
      let owner: ts.Node | undefined = node.parent;
      while (owner && !ts.isMethodDeclaration(owner) && !ts.isPropertyDeclaration(owner)) {
        owner = owner.parent;
      }
      constructions.push([
        node.expression.getText(source),
        owner
          ? (owner as ts.MethodDeclaration | ts.PropertyDeclaration).name.getText(source)
          : `line ${at(node, source)}`,
      ]);
    }
    ts.forEachChild(node, collect);
  };
  collect(source);
  assert.deepEqual(
    constructions,
    [
      ["Map", "#pending"],
      ["Promise", "ask"],
    ],
    "constructions rule: host-dialogs.ts builds exactly one Map and one Promise",
  );

  const bodyOf = async (file: string, className: string) => {
    const path = join(srcDir, file);
    const parsed = ts.createSourceFile(
      path,
      await readFile(path, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    let found: string[] | undefined;
    const find = (node: ts.Node): void => {
      if (
        ts.isMethodDeclaration(node) &&
        node.name.getText(parsed) === "respondToHostUiRequest" &&
        node.body &&
        ts.isClassDeclaration(node.parent) &&
        node.parent.name?.text === className
      ) {
        found = node.body.statements.map((statement) =>
          statement.getText(parsed).replace(/\s+/g, ""),
        );
      }
      ts.forEachChild(node, find);
    };
    find(parsed);
    return found;
  };
  assert.deepEqual(
    await bodyOf("session-supervisor.ts", "SessionSupervisor"),
    ["constrecord=awaitthis.ensureRecord(sessionRef);", "record.dialogs.respond(response);"],
    "one-way-in rule: SessionSupervisor.respondToHostUiRequest must go straight to dialogs.respond",
  );
  assert.deepEqual(
    await bodyOf("pi-sdk-driver.ts", "PiSdkDriver"),
    ["returnthis.supervisor.respondToHostUiRequest(sessionRef,response);"],
    "one-way-in rule: PiSdkDriver.respondToHostUiRequest must go straight to the supervisor",
  );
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

await test("a saved question keeps only its known fields and drops malformed tabs", () => {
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
      tabs: [{ label: "", markdown: "x" }],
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
  const [c1, c2, s1] = questions(transcriptFromSession(manager));
  assert.deepEqual(c1?.question, { kind: "confirm", title: "T1", message: "M1" });
  assert.deepEqual(c2?.question, { kind: "confirm", title: "T2", message: "M2" });
  assert.ok(c1 && !("tabs" in c1.question));
  assert.ok(c2 && !("tabs" in c2.question));
  assert.deepEqual(s1?.question, { kind: "select", title: "T3", options: ["A", "B"] });
  assert.deepEqual(s1?.outcome, { type: "picked", option: "A" });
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
