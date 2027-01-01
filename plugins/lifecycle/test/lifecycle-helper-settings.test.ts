import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { writeState } from "../src/state.ts";

const OPUS = "claude-bridge/claude-opus-5-5";
const OPUS_REF = { provider: "claude-bridge", modelId: "claude-opus-5-5" };
const TASK = "Look into the flaky test";

type Handler = (event: unknown, ctx: unknown) => unknown;
type CardOptions = { decisionType?: string; signal?: AbortSignal };
type Blocked = { block?: boolean; reason?: string } | undefined;

interface Opts {
  role?: "lead" | "implementer";
  hasUI?: boolean;
  answers?: (boolean | "wait")[];
  decides?: boolean;
}

function project(): string {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-wm-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const root = `${main}-wt`;
  git(main, "worktree", "add", "-q", root, "-b", "pi/ship");
  mkdirSync(join(root, "openspec"), { recursive: true });
  writeFileSync(join(root, "openspec", "config.yaml"), "schema: x\n");
  writeState(root, { stage: "design", taskName: "Ship it" });
  return root;
}

async function thread(root: string, opts: Opts = {}) {
  const handlers = new Map<string, Handler[]>();
  const cards: { title: string; message: string; options: CardOptions }[] = [];
  const approvals: unknown[] = [];
  const messages: { customType?: string; details?: Record<string, unknown> }[] = [];
  const entries = [
    {
      type: "custom",
      customType: "lifecycle-role",
      data: { kind: "role", role: opts.role ?? "lead", task: "Ship it", effort: "high" },
    },
  ];
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      emit: (channel: string, data: { reply?: (answer: Promise<unknown>) => void }) => {
        if (channel === "pi-gui:helper-settings") approvals.push(data);
        if (channel === "pi-gui:decision-policy" && opts.decides)
          data.reply?.(Promise.resolve({ values: { worker_model: "lead" } }));
        return true;
      },
      on: () => () => {},
    },
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    sendMessage: (message: { customType?: string }) => messages.push(message),
    registerTool: () => {},
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    getThinkingLevel: () => "high",
    setThinkingLevel: () => {},
    setModel: async () => true,
  };
  const ctx = {
    cwd: root,
    hasUI: opts.hasUI ?? true,
    model: { provider: "p", id: "m" },
    sessionManager: {
      buildSessionProjection: () => ({ messages: [] }),
      getEntries: () => entries,
      getSessionId: () => "s",
    },
    modelRegistry: {
      find: (provider: string, id: string) => (provider === "nope" ? undefined : { provider, id }),
      hasConfiguredAuth: (m: { provider: string }) => m.provider !== "signedout",
    },
    ui: {
      setStatus: () => {},
      select: async () => undefined,
      confirm: async (title: string, message: string, options: CardOptions) => {
        cards.push({ title, message, options });
        const answer = opts.answers?.shift() ?? true;
        if (answer !== "wait") return answer;
        return new Promise<boolean>((done) =>
          options.signal!.addEventListener("abort", () => done(false), { once: true }),
        );
      },
    },
  };
  lifecycle(fakePi as never);
  const emit = async (name: string, event: unknown) => {
    let result: unknown;
    for (const handler of handlers.get(name) ?? []) result = (await handler(event, ctx)) ?? result;
    return result;
  };
  await emit("session_start", {});
  let calls = 0;
  return {
    cards,
    approvals,
    messages,
    emit,
    async call(input: Record<string, unknown>, toolCallId = `call-${++calls}`) {
      const result = (await emit("tool_call", {
        toolName: "create_child_thread",
        toolCallId,
        input: { prompt: TASK, ...input },
      })) as Blocked;
      return { toolCallId, result };
    },
    async finish(toolCallId: string) {
      await emit("tool_result", {
        toolName: "create_child_thread",
        toolCallId,
        isError: false,
        details: { childSessionId: "child", childThreadId: "t" },
      });
      await emit("tool_execution_end", { toolCallId });
    },
  };
}

test("on Ask me one card names the choice and only a yes lets the call run", async () => {
  const lead = await thread(project(), { answers: [true, true, true, false] });
  const inputs = [
    { effort: "high" },
    { model: OPUS },
    { effort: "high", model: OPUS },
    { effort: "high", model: OPUS },
  ];
  const results = [];
  for (const [i, input] of inputs.entries()) {
    results.push(await lead.call(input));
    assert.equal(lead.cards.length, i + 1);
    const card = lead.cards[i]!;
    assert.equal(card.options.decisionType, "worker_model");
    const shown = `${card.title}\n${card.message}`;
    for (const value of [...Object.values(input), TASK]) assert.ok(shown.includes(value), value);
  }
  const plain = await lead.call({});
  assert.equal(lead.cards.length, 4);
  assert.equal(plain.result, undefined);
  for (const call of results.slice(0, 3)) assert.equal(call.result, undefined);
  assert.equal(results[3]!.result?.block, true);
  assert.match(results[3]!.result!.reason!, /declined.*No thread was created/);
  assert.deepEqual(
    lead.approvals,
    [{ effort: "high" }, { model: OPUS_REF }, { model: OPUS_REF, effort: "high" }].map(
      (settings, i) => ({ sessionId: "s", toolCallId: `call-${i + 1}`, settings }),
    ),
  );
});

test("on Lead decides the lead's decision replaces the card", async () => {
  const lead = await thread(project(), { decides: true });
  const input = { model: OPUS, effort: "high" };
  const decision = { why: "It is hard.", cost: "More tokens.", impact: "A better answer." };
  const with_ = (worker_model: unknown) => ({ ...input, lead_decisions: { worker_model } });
  for (const bad of [input, with_({ ...decision, cost: "" })]) {
    const { result } = await lead.call(bad);
    assert.equal(result?.block, true);
    assert.match(result!.reason!, /lead_decisions\.worker_model.*No thread was created/);
  }
  const good = await lead.call(with_(decision));
  assert.equal(good.result, undefined);
  assert.deepEqual(lead.approvals, [
    { sessionId: "s", toolCallId: good.toolCallId, settings: { model: OPUS_REF, effort: "high" } },
  ]);
  assert.deepEqual(
    lead.messages.filter((m) => m.customType === "pi-gui.decision"),
    [],
  );
  await lead.finish(good.toolCallId);
  const posted = lead.messages.filter((m) => m.customType === "pi-gui.decision");
  assert.equal(posted.length, 1);
  const details = posted[0]!.details!;
  assert.equal(details.type, "worker_model");
  assert.equal(details.decidedBy, "lead");
  for (const [key, value] of Object.entries(decision)) assert.equal(details[key], value);
  assert.ok(String(details.what).includes(OPUS) && String(details.what).includes("high"));
  assert.deepEqual(lead.cards, []);
});

test("each bad call is blocked with its reason", async () => {
  const root = project();
  const lead = await thread(root);
  const implementer = await thread(root, { role: "implementer" });
  const noUi = await thread(root, { hasUI: false });
  const brief = "Role: reviewer | Task: demo";
  const cases = [
    [lead, { effort: "turbo" }, /off, minimal, low/],
    [lead, { model: "no-slash" }, /`provider\/model-id`/],
    [lead, { model: "nope/missing" }, /`nope\/missing` is not known/],
    [lead, { model: "signedout/model" }, /`signedout\/model` has no sign-in/],
    [lead, { prompt: brief, effort: "low" }, /takes its model and effort from its role/],
    [implementer, { effort: "high" }, /Only the task lead/],
    [noUi, { effort: "high" }, /no UI is available/],
  ] as const;
  for (const [caller, input, reason] of cases) {
    const { result } = await caller.call(input);
    assert.equal(result?.block, true);
    assert.match(result!.reason!, reason);
    assert.match(result!.reason!, /No thread was created/);
  }
  for (const t of [lead, implementer, noUi]) {
    assert.deepEqual(t.cards, []);
    assert.deepEqual(t.approvals, []);
  }
  assert.equal((await lead.call({ prompt: brief })).result, undefined);
});

test("the card's text holds the whole prompt", async () => {
  const lead = await thread(project());
  const prompt = `${TASK}\nInspect the release runner.`;
  await lead.call({ prompt, effort: "high" });
  assert.ok(lead.cards[0]!.message.endsWith(`Task: ${prompt}`));
});

test("a codemode call's card closes when its script ends", { timeout: 20_000 }, async () => {
  const lead = await thread(project(), { answers: ["wait"] });
  const pending = lead.call({ effort: "high" }, "script-1/1");
  while (lead.cards.length === 0) await new Promise((done) => setTimeout(done, 5));
  const { signal } = lead.cards[0]!.options;
  await lead.emit("tool_execution_end", { toolCallId: "script-10" });
  assert.equal(signal?.aborted, false);
  await lead.emit("tool_execution_end", { toolCallId: "script-1" });
  assert.equal(signal.aborted, true);
  assert.equal((await pending).result?.block, true);
  assert.deepEqual(lead.approvals, []);
});
