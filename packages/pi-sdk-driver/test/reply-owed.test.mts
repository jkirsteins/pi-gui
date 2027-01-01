import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type {
  AgentSessionRuntime,
  ExtensionAPI,
  ExtensionContext,
  ExtensionUIContext,
} from "@earendil-works/pi-coding-agent";
import type {
  HostUiRequest,
  HostUiResponse,
  SessionDriverEvent,
  SessionTranscriptItem,
} from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];
interface Step {
  readonly text?: string;
  readonly calls?: readonly (readonly [string, Record<string, unknown>?])[];
}
type Card = Extract<HostUiRequest, { kind: "select" | "confirm" }>;

const call = (name: string, args: Record<string, unknown> = {}): Step => ({
  calls: [[name, args]],
});
const answerUser = (answer: string) => call("answer_user", { answer });

/** Real installed Pi and a real extension; only the provider is scripted. */
async function fixture(t: TestContext, script: Step[] = []) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-reply-owed-"));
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
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      packages: [],
      compaction: { enabled: false },
      cacheWarming: "off",
      codemode: { mode: "on" },
      defaultTools: ["+codemode"],
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "owed-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );

  const state = {
    steps: script,
    count: 0,
    mcpRequests: 0,
    cardAtSettle: false,
    ran: 0,
    setup: false,
    recovery: undefined as unknown,
    holding: false,
    release: undefined as (() => void) | undefined,
    commandPick: undefined as unknown,
    moreAtEnd: false,
  };
  let ui!: ExtensionUIContext;
  let context: unknown[] = [];
  const atSettle: Promise<unknown>[] = [];
  const streamFunction: StreamFunction = (model, ctx) => {
    context = [...ctx.messages];
    const step = state.steps.shift() ?? { text: "done" };
    state.count += 1;
    const message: AssistantMessage = {
      role: "assistant",
      content: [
        ...(step.text ? [{ type: "text" as const, text: step.text }] : []),
        ...(step.calls ?? []).map(([name, args], index) => ({
          type: "toolCall" as const,
          id: `c${state.count}-${index}`,
          name,
          arguments: args ?? {},
        })),
      ],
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
      stopReason: step.calls ? "toolUse" : "stop",
      timestamp: Date.now(),
    };
    const stream = createAssistantMessageEventStream();
    stream.push({ type: "start", partial: { ...message, content: [] } });
    stream.push({ type: "done", reason: step.calls ? "toolUse" : "stop", message });
    return stream;
  };

  const cardTools = (pi: ExtensionAPI) => {
    pi.on("session_start", (_event, ctx) => {
      ui = ctx.ui;
    });
    const tool = (name: string, run: (ctx: ExtensionContext) => Promise<unknown>) =>
      pi.registerTool({
        name,
        label: name,
        description: name,
        parameters: { type: "object", properties: {} } as never,
        execute: async (_id, _params, _signal, _update, ctx) => ({
          content: [{ type: "text" as const, text: String(await run(ctx)) }],
          details: {},
        }),
      });
    tool("pick", (ctx) => ctx.ui.select("Which way?\n\nThe context.", ["Left", "Right"]));
    tool("sure", (ctx) => ctx.ui.confirm("Which way?", "Really?"));
    tool("made_up_card", (ctx) => ctx.ui.select("Brand new?", ["x", "y"]));
    tool("made_up_confirm", (ctx) => ctx.ui.confirm("Brand new confirm?", "m"));
    for (const [name, timeout] of [
      ["two_cards", 3000],
      ["open_pair", undefined],
    ] as const)
      tool(name, (ctx) =>
        Promise.all([
          ctx.ui.select("Which way?", ["Left"]),
          ctx.ui.select("Other?", ["x"], timeout ? { timeout } : {}),
        ]),
      );
    pi.registerCommand("hold", {
      description: "A command that may start a run, stays open and shows its own card",
      handler: async (args) => {
        if (args) pi.sendUserMessage(args, { deliverAs: "followUp" });
        state.holding = true;
        await new Promise<void>((resolve) => (state.release = resolve));
        state.commandPick = await ui.select("Command card?", ["ok"]);
      },
    });
    pi.on("before_agent_start", async (_event, ctx) => {
      if (!state.setup) return;
      state.setup = false;
      await ctx.ui.select("Setup?", ["Install"]);
      state.recovery = await ctx.ui.select("Recovery?", ["Retry"]);
    });
    tool("quiet", async () => `ran ${(state.ran += 1)}`);
    tool("hooked", async () => "hooked ran");
    pi.on("tool_call", async (event, ctx) => {
      if (event.toolName !== "hooked") return undefined;
      return (await ctx.ui.confirm("Hook?", "m")) ? undefined : { block: true, reason: "declined" };
    });
    pi.on("agent_end", () => {
      if (!state.moreAtEnd) return;
      state.moreAtEnd = false;
      pi.sendUserMessage("more", { deliverAs: "followUp" });
    });
    pi.on("agent_settled", () => {
      if (!state.cardAtSettle) return;
      state.cardAtSettle = false;
      atSettle.push(ui.select("Merge?", ["Merge"]));
    });
  };

  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    mcpAttention: {
      hint: async () => undefined,
      request: async () => {
        state.mcpRequests += 1;
        return { text: "connected" };
      },
    },
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...runtimeOptions,
        resourceLoaderOptions: {
          ...runtimeOptions.resourceLoaderOptions,
          extensionFactories: [
            ...(runtimeOptions.resourceLoaderOptions?.extensionFactories ?? []),
            cardTools,
          ],
        },
      });
      runtime.session.agent.streamFunction = streamFunction;
      return runtime;
    },
  });
  const workspace = { workspaceId: "owed-workspace", path: cwd };
  const { ref } = await driver.createSession(workspace, {
    initialModel: { provider: "owed-test", modelId: "scripted" },
  });
  const events: SessionDriverEvent[] = [];
  const subscribe = () =>
    driver.subscribe(ref, (event) => {
      events.push(event);
    });
  let unsubscribe = subscribe();
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (what: string, condition: () => boolean) => {
    for (let attempt = 0; attempt < 1000; attempt += 1) {
      if (condition()) return;
      await sleep(10);
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  const cards = () =>
    events.flatMap((event) =>
      event.type === "hostUiRequest" &&
      (event.request.kind === "select" || event.request.kind === "confirm")
        ? [event.request as Card]
        : [],
    );
  const titles = () => cards().map((card) => card.title.split("\n")[0]);
  const ended = () => events.filter((event) => event.type === "runCompleted").length;
  const run = async (text: string) => {
    const before = ended();
    send(text).catch(() => {});
    await until("the run", () => ended() > before);
  };
  const send = (text: string, deliverAs?: "steer") =>
    driver.sendUserMessage(ref, {
      text,
      messageId: crypto.randomUUID(),
      ...(deliverAs ? { deliverAs } : {}),
    });
  const card = async (index: number) => {
    await until(`card ${index + 1}`, () => cards().length > index);
    return cards()[index]!;
  };
  const answer = async (index: number, response: Record<string, unknown>) =>
    driver.respondToHostUiRequest(ref, {
      requestId: (await card(index)).requestId,
      ...response,
    } as HostUiResponse);
  /** Starts a run whose first card is `tool`, and answers that card. */
  const ask = async (tool: "pick" | "sure", response: Record<string, unknown>, typed?: string) => {
    state.steps.unshift(call(tool));
    const before = ended();
    send("go").catch(() => {});
    const index = cards().length;
    await card(index);
    if (typed) await send(typed, "steer");
    await answer(index, response);
    return { finished: () => until("the run", () => ended() > before) };
  };
  /** The tool results the model saw in its last call. */
  const results = () =>
    (
      context as {
        role: string;
        toolName: string;
        isError: boolean;
        content: { text?: string }[];
      }[]
    )
      .filter((message) => message.role === "toolResult")
      .map((message) => ({
        tool: message.toolName,
        error: message.isError,
        text: message.content.map((part) => part.text ?? "").join(""),
      }));
  const reopen = async () => {
    unsubscribe();
    await driver.closeSession(ref);
    await driver.openSession(ref);
    unsubscribe = subscribe();
  };
  return {
    driver,
    ref,
    workspace,
    state,
    events,
    atSettle,
    run,
    send,
    ask,
    answer,
    card,
    cards,
    titles,
    results,
    reopen,
    until,
    ended,
  };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

const refused = (text: string, heading = "Which way?") =>
  text.includes(heading) &&
  text.includes('This is not a "no" from the user') &&
  text.includes("answer_user");

const SCRIPT = `const a = await tools.made_up_card({}).catch((e) => e.message); return a;`;
const everyCard = (): Step[] => [
  call("made_up_card"),
  call("made_up_confirm"),
  call("hooked"),
  call("codemode", { code: SCRIPT }),
  call("request_mcp_server", { server: "docs" }),
];

function assertAllRefused(h: Fixture, cardsBefore: number) {
  assert.equal(h.cards().length, cardsBefore, `a card showed: ${h.titles().join(", ")}`);
  assert.equal(h.state.mcpRequests, 0);
  const results = h.results().slice(-5);
  assert.deepEqual(
    results.map((result) => result.tool),
    ["made_up_card", "made_up_confirm", "hooked", "codemode", "request_mcp_server"],
  );
  for (const result of results) assert.ok(refused(result.text), `${result.tool}: ${result.text}`);
}

await test("Every kind of card is refused after every kind of typed reply", async (t) => {
  await t.test("text with no option", async (t) => {
    const h = await fixture(t, everyCard());
    await (await h.ask("pick", { cancelled: true, replied: true }, "what about c?")).finished();
    assertAllRefused(h, 1);
  });
  await t.test("an option with added text", async (t) => {
    const h = await fixture(t, everyCard());
    await (await h.ask("pick", { value: "Left", replied: true }, "but why")).finished();
    assertAllRefused(h, 1);
  });
  await t.test("a confirmation with added text", async (t) => {
    const h = await fixture(t, everyCard());
    await (await h.ask("sure", { confirmed: true, replied: true }, "but why")).finished();
    assertAllRefused(h, 1);
  });
  await t.test("an option with a note", async (t) => {
    const h = await fixture(t, everyCard());
    await (await h.ask("pick", { value: "Left", note: "but why" }, "but why")).finished();
    assertAllRefused(h, 1);
  });
  for (const [name, tool, response] of [
    ["closed, then typed", "pick", { cancelled: true, byUser: true }],
    ["cancelled a confirmation, then typed", "sure", { confirmed: false, byUser: true }],
  ] as const) {
    await t.test(name, async (t) => {
      const h = await fixture(t, [{ text: "Waiting." }]);
      await (await h.ask(tool, response)).finished();
      h.state.steps.push(...everyCard());
      await h.run("how long is left?");
      assertAllRefused(h, 1);
    });
  }
  await t.test("closed, then another card times out, then typed", async (t) => {
    const h = await fixture(t, [call("two_cards"), { text: "Waiting." }]);
    const first = h.run("go");
    await h.card(1);
    await h.answer(0, { cancelled: true, byUser: true });
    await first;
    h.state.steps.push(...everyCard());
    await h.run("how long is left?");
    assertAllRefused(h, 2);
  });
  await t.test("while a slash command of the user is open", async (t) => {
    const h = await fixture(t, [call("pick"), ...everyCard()]);
    const run = h.run("go");
    await h.card(0);
    const command = h.send("/hold");
    await h.until("the command", () => h.state.holding);
    await h.send("but why", "steer");
    await h.answer(0, { value: "Left", replied: true });
    await run;
    assertAllRefused(h, 1);
    h.state.release!();
    await h.answer(1, { value: "ok" });
    await command;
  });
  await t.test("in a run that a slash command started", async (t) => {
    const h = await fixture(t, [{ text: "" }]);
    await (await h.ask("pick", { cancelled: true, replied: true }, "what about c?")).finished();
    h.state.steps.push({ text: "" }, ...everyCard(), { text: "" }, ...everyCard());
    h.state.moreAtEnd = true;
    const before = h.ended();
    const command = h.send("/hold begin");
    await h.until("the run", () => h.ended() > before);
    assertAllRefused(h, 1);
    await h.run("a later run while the command is still open");
    assertAllRefused(h, 1);
    h.state.release!();
    await h.answer(1, { value: "ok" });
    await command;
  });
  await t.test("after a message that a slash command queued into the run", async (t) => {
    const h = await fixture(t, [call("open_pair"), { text: "" }, ...everyCard()]);
    const run = h.run("go");
    await h.card(1);
    const command = h.send("/hold more");
    await h.until("the command", () => h.state.holding);
    await h.answer(1, { value: "x" });
    await h.answer(0, { value: "Left", replied: true });
    await run;
    assertAllRefused(h, 2);
    h.state.release!();
    await h.answer(2, { value: "ok" });
    await command;
  });
  await t.test("after the thread is opened again", async (t) => {
    const h = await fixture(t, [{ text: "" }]);
    await (await h.ask("pick", { cancelled: true, replied: true }, "what about c?")).finished();
    // The reply ended with no text, so it is still not answered.
    await h.reopen();
    h.state.steps.splice(0, h.state.steps.length, call("made_up_card"));
    await h.run("go on");
    assert.equal(h.cards().length, 1);
    assert.ok(refused(h.results().at(-1)!.text));
  });
});

await test("What needs no answer", async (t) => {
  const nextShows = async (h: Fixture) => {
    await h.card(h.cards().length);
  };
  await t.test("a pick with no text", async (t) => {
    const h = await fixture(t, [call("made_up_card")]);
    const run = await h.ask("pick", { value: "Left" });
    await h.answer(1, { value: "x" });
    await run.finished();
    assert.deepEqual(h.titles(), ["Which way?", "Brand new?"]);
    assert.equal(h.results().at(-1)!.text, "x");
  });
  await t.test("a closed card and nothing typed", async (t) => {
    const h = await fixture(t, [call("made_up_card")]);
    const run = await h.ask("pick", { cancelled: true, byUser: true });
    await h.answer(1, { value: "y" });
    await run.finished();
    assert.equal(h.results().at(-1)!.text, "y");
  });
  await t.test("an agent answered and the user types later", async (t) => {
    const h = await fixture(t, [{ text: "ok" }]);
    await (await h.ask("pick", { value: "Left", byAgent: true })).finished();
    h.state.steps.push(call("made_up_card"));
    const typed = h.run("later");
    await nextShows(h);
    await h.answer(1, { value: "x" });
    await typed;
  });
  await t.test("Stop or the app closed the card and the user types later", async (t) => {
    for (const [tool, response] of [
      ["pick", { cancelled: true }],
      ["sure", { confirmed: false }],
    ] as const) {
      const h = await fixture(t, [{ text: "ok" }]);
      await (await h.ask(tool, response)).finished();
      h.state.steps.push(call("made_up_card"));
      const typed = h.run("a new task");
      await h.answer(1, { value: "x" });
      await typed;
    }
  });
  await t.test("a hook's card before the first model call", async (t) => {
    const h = await fixture(t);
    h.state.setup = true;
    const run = h.run("go");
    await h.card(0);
    await h.send("is setup needed?", "steer");
    await h.answer(0, { value: "Install", replied: true });
    await h.answer(1, { value: "Retry" });
    await run;
    assert.equal(h.state.recovery, "Retry");
  });
  await t.test("a slash command's own card while a tool runs", async (t) => {
    const h = await fixture(t, [call("open_pair")]);
    const run = h.run("go");
    await h.card(1);
    const command = h.send("/hold");
    await h.until("the command", () => h.state.holding);
    await h.answer(0, { value: "Left", replied: true });
    h.state.release!();
    await h.answer(2, { value: "ok" });
    await command;
    assert.equal(h.state.commandPick, "ok");
    await h.answer(1, { value: "x" });
    await run;
  });
  await t.test("a slash command's own card while a tool of the run it started runs", async (t) => {
    const h = await fixture(t, [call("open_pair")]);
    const command = h.send("/hold go");
    await h.card(1);
    await h.answer(0, { value: "Left", replied: true });
    h.state.release!();
    await h.answer(2, { value: "ok" });
    await command;
    assert.equal(h.state.commandPick, "ok");
    await h.answer(1, { value: "x" });
    await h.until("the run", () => h.ended() > 0);
  });
  await t.test("a card raised while no run is active", async (t) => {
    const h = await fixture(t, [{ text: "" }]);
    h.state.cardAtSettle = true;
    await (await h.ask("pick", { cancelled: true, replied: true }, "what about c?")).finished();
    await h.answer(1, { value: "Merge" });
    assert.equal(await h.atSettle[0], "Merge");
  });
  await t.test("a tool that shows no card runs", async (t) => {
    const h = await fixture(t, [call("quiet")]);
    await (await h.ask("pick", { cancelled: true, replied: true }, "what about c?")).finished();
    assert.equal(h.state.ran, 1);
    assert.equal(h.results().at(-1)!.error, false);
  });
});

await test("What counts as the answer", async (t) => {
  const reply = { cancelled: true, replied: true };
  await t.test("answer_user", async (t) => {
    const h = await fixture(t, [answerUser("It is shorter."), call("made_up_card")]);
    const run = await h.ask("pick", reply, "how long is left?");
    await h.answer(1, { value: "x" });
    await run.finished();
  });
  await t.test("plain text that ends the turn after the reply arrived", async (t) => {
    const h = await fixture(t, [{ text: "It is shorter." }]);
    await (await h.ask("pick", reply, "how long is left?")).finished();
    h.state.steps.push(call("made_up_card"));
    const next = h.run("go on");
    await h.answer(1, { value: "x" });
    await next;
  });
  await t.test("answer_user and a card in one message", async (t) => {
    const h = await fixture(t, [
      { calls: [["answer_user", { answer: "It is shorter." }], ["made_up_card"]] },
    ]);
    const run = await h.ask("pick", reply, "how long is left?");
    await h.card(1);
    const order = h.events.flatMap((event) =>
      event.type === "transcriptItemAppended" && event.item.kind === "message"
        ? [event.item.text]
        : event.type === "hostUiRequest" && event.request.kind === "select"
          ? [event.request.title.split("\n")[0]]
          : [],
    );
    assert.deepEqual(order.slice(-2), ["It is shorter.", "Brand new?"]);
    await h.answer(1, { value: "x" });
    await run.finished();
  });
  await t.test("blank text and text next to a tool call do not count", async (t) => {
    const h = await fixture(t, [
      answerUser("  "),
      { text: "I will check.", calls: [["quiet"]] },
      call("made_up_card"),
    ]);
    await (await h.ask("pick", reply, "how long is left?")).finished();
    assert.equal(h.cards().length, 1);
    const [blank, , next] = h.results().slice(-3);
    assert.equal(blank!.error, true);
    assert.match(blank!.text, /The answer is empty\./);
    assert.ok(refused(next!.text), next!.text);
  });
});

const messages = (items: readonly SessionTranscriptItem[]) =>
  items.flatMap((item) => (item.kind === "message" ? [`${item.role}: ${item.text}`] : []));

await test("Fork works on the answer and after it", async (t) => {
  const h = await fixture(t, [
    answerUser("It is shorter."),
    call("made_up_card"),
    { text: "Done." },
  ]);
  const run = await h.ask("pick", { cancelled: true, replied: true }, "how long is left?");
  await h.answer(1, { value: "x" });
  await run.finished();
  h.state.steps.push({ text: "Sure." });
  await h.run("thanks");

  const source = await h.driver.getTranscript(h.ref);
  assert.deepEqual(messages(source), [
    "user: go",
    "user: how long is left?",
    "assistant: It is shorter.",
    "assistant: Done.",
    "user: thanks",
    "assistant: Sure.",
  ]);
  assert.ok(!source.some((item) => item.kind === "tool" && item.toolName === "answer_user"));
  await h.reopen();
  assert.deepEqual(messages(await h.driver.getTranscript(h.ref)), messages(source));

  // A user message's turn part ends before the next user message.
  const lengths = [1, 4, 3, 4, 6, 6];
  for (const [index, length] of lengths.entries()) {
    const { snapshot } = await h.driver.forkSession(h.ref, {
      targetWorkspace: h.workspace,
      sourceMessageIndex: index,
      position: "after",
    });
    const forked = await h.driver.getTranscript(snapshot.ref);
    assert.deepEqual(
      messages(forked),
      messages(source).slice(0, length),
      `fork of message ${index}`,
    );
    if (index === 2) {
      assert.equal(forked.filter((item) => item.kind === "question").length, 1);
      assert.equal(forked.at(-1)!.kind, "message");
    }
    await h.driver.closeSession(snapshot.ref);
  }
});

await test("Fork from one of two answers in one agent message", async (t) => {
  const h = await fixture(t, [
    {
      calls: [
        ["answer_user", { answer: "First." }],
        ["answer_user", { answer: "Second." }],
      ],
    },
    { text: "Done." },
  ]);
  await (await h.ask("pick", { cancelled: true, replied: true }, "how long?")).finished();
  const source = messages(await h.driver.getTranscript(h.ref));
  for (const index of [2, 3]) {
    const { snapshot } = await h.driver.forkSession(h.ref, {
      targetWorkspace: h.workspace,
      sourceMessageIndex: index,
      position: "after",
    });
    assert.deepEqual(
      messages(await h.driver.getTranscript(snapshot.ref)),
      source.slice(0, index + 1),
    );
    await h.driver.closeSession(snapshot.ref);
  }
});
