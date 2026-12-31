import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { readPendingSwitch, readWorkerModel, writePendingSwitch } from "../src/model-switch.ts";
import { readState, writeState } from "../src/state.ts";
import { writeWorkers, type WorkerRole } from "../src/workers.ts";

const SOL = "openai-codex/gpt-6.2-sol";
const OPUS = "claude-bridge/claude-opus-5-5";
const REASON = "OpenAI's content filter stopped two runs";

type Handler = (event: unknown, ctx: unknown) => unknown;
type Role = "lead" | "designer" | "implementer" | "reviewer" | "babysitter" | "helper";

interface Opts {
  sessionId?: string;
  role: Role;
  task?: string;
  effort?: string;
  model?: string;
  hasUI?: boolean;
  confirm?: boolean;
  unknown?: string[];
  signedOut?: string[];
  refused?: string[];
  throws?: string[];
  noThinking?: string[];
  pickedEffort?: string;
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

async function thread(root: string, opts: Opts) {
  const handlers = new Map<string, Handler[]>();
  const tools = new Map<string, (...args: unknown[]) => Promise<{ content: { text: string }[] }>>();
  const cards: { title: string; message: string }[] = [];
  const messages: { customType?: string; content?: unknown; display?: boolean }[] = [];
  const modelsSet: string[] = [];
  const levelsSet: unknown[] = [];
  const saved: { customType: string; data: unknown }[] = [];
  const names: string[] = [];
  const calls: string[] = [];
  let model = opts.model ?? SOL;
  let level: unknown = opts.effort ?? "high";
  const key = (m: { provider: string; id: string }) => `${m.provider}/${m.id}`;
  const split = (full: string) => {
    const i = full.indexOf("/");
    return { provider: full.slice(0, i), id: full.slice(i + 1) };
  };
  const entries =
    opts.role === "helper"
      ? [{ type: "custom", customType: "lifecycle-role", data: { kind: "helper" } }]
      : [
          {
            type: "custom",
            customType: "lifecycle-role",
            data: {
              kind: "role",
              role: opts.role,
              task: opts.task ?? "Ship it",
              effort: opts.effort ?? "high",
            },
          },
        ];
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      emit: (channel: string, data: { reply?: (answer: Promise<unknown>) => void }) => {
        if (channel === "pi-gui:decision-policy" && opts.pickedEffort)
          data.reply?.(Promise.resolve({ values: {}, picks: { effort: opts.pickedEffort } }));
        return true;
      },
      on: () => () => {},
    },
    getSessionName: () => undefined,
    setSessionName: (value: string) => names.push(value),
    appendEntry: (customType: string, data: unknown) => saved.push({ customType, data }),
    sendMessage: (message: { customType?: string; content?: unknown; display?: boolean }) =>
      messages.push(message),
    registerTool: (tool: { name: string; execute: never }) => tools.set(tool.name, tool.execute),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: (name: string) =>
      name === "pi-gui-parent-session" && opts.role === "helper" ? "lead-session" : undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    getThinkingLevel: () => level,
    setThinkingLevel: (value: unknown) => {
      levelsSet.push(value);
      calls.push(`level:${value}`);
      level = (opts.noThinking ?? []).includes(model) ? "off" : value;
    },
    setModel: async (m: { provider: string; id: string }) => {
      modelsSet.push(key(m));
      calls.push(`model:${key(m)}`);
      if ((opts.throws ?? []).includes(key(m))) throw new Error(`No API key for ${key(m)}`);
      if ((opts.refused ?? []).includes(key(m))) return false;
      model = key(m);
      return true;
    },
  };
  const ctx = {
    cwd: root,
    hasUI: opts.hasUI ?? true,
    get model() {
      return split(model);
    },
    thinkingLevel: undefined,
    sessionManager: {
      buildSessionProjection: () => ({ messages: [] }),
      getEntries: () => entries,
      getSessionId: () => opts.sessionId ?? "s",
    },
    modelRegistry: {
      find: (provider: string, id: string) =>
        (opts.unknown ?? []).includes(`${provider}/${id}`) ? undefined : { provider, id },
      hasConfiguredAuth: (m: { provider: string; id: string }) =>
        !(opts.signedOut ?? []).includes(key(m)),
    },
    ui: {
      setStatus: () => {},
      select: async () => undefined,
      confirm: async (title: string, message: string) => {
        cards.push({ title, message });
        return opts.confirm ?? true;
      },
    },
  };
  lifecycle(fakePi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
  return {
    cards,
    messages,
    modelsSet,
    levelsSet,
    calls,
    saved,
    names,
    async call(name: string, params: unknown, stopDuringCheck?: string): Promise<string> {
      const execute = tools.get(name);
      if (!execute) throw new Error(`no tool ${name}`);
      const stop = new AbortController();
      const onUpdate = (update: unknown) => {
        if (stopDuringCheck && JSON.stringify(update).includes(stopDuringCheck))
          setTimeout(() => stop.abort(), 200);
      };
      const reply = await execute("call", params, stop.signal, onUpdate, ctx);
      return reply.content.map((part) => part.text).join("\n");
    },
    async run(content: string) {
      const event = {
        systemPrompt: "",
        messageType: "custom",
        message: { role: "custom", customType: "pi-gui.thread-message", content },
      };
      for (const handler of handlers.get("before_agent_start") ?? []) await handler(event, ctx);
    },
    async selectModel(full: string) {
      const event = {
        type: "model_select",
        model: split(full),
        previousModel: undefined,
        source: "set",
      };
      for (const handler of handlers.get("model_select") ?? []) await handler(event, ctx);
    },
  };
}

function workers(root: string, ...roles: WorkerRole[]) {
  writeWorkers(
    root,
    Object.fromEntries(
      roles.map((role) => [
        role,
        {
          sessionId: role === "reviewer" ? "rev-session" : `${role}-session`,
          threadId: "t",
          createdAt: "2026-01-01T00:00:00Z",
        },
      ]),
    ),
  );
}

const reviewerCall = { worker: "reviewer", model: OPUS, reason: REASON };

test("a confirmed switch at any stage shows the worker, both models and the reason, and waits for the worker's next run", async () => {
  const root = project();
  workers(root, "reviewer");
  const reviewer = await thread(root, { role: "reviewer", sessionId: "rev-session" });
  await reviewer.run("review");
  assert.equal(readWorkerModel(root, "rev-session"), SOL);
  const lead = await thread(root, { role: "lead" });
  for (const stage of ["discuss", "design", "build", "pr", "review", "monitor"] as const) {
    writeState(root, { stage, taskName: "Ship it" });
    const before = lead.cards.length;
    const result = await lead.call("switch_worker_model", reviewerCall);
    assert.equal(lead.cards.length, before + 1, stage);
    const card = lead.cards.at(-1)!;
    const shown = `${card.title}\n${card.message}`;
    for (const part of ["Reviewer", SOL, OPUS, REASON])
      assert.ok(shown.includes(part), `${stage}: ${part}`);
    assert.ok(card.message.includes("its effort where the new model supports it"));
    assert.match(result, /confirmed/);
    assert.match(result, /next run/);
    assert.deepEqual(readPendingSwitch(root, "rev-session"), { model: OPUS, reason: REASON });
  }
});

test("a declined or closed card leaves the worker's model unchanged", async () => {
  const root = project();
  workers(root, "reviewer");
  const reviewer = await thread(root, { role: "reviewer", sessionId: "rev-session" });
  await reviewer.run("review");
  const lead = await thread(root, { role: "lead", confirm: false });
  const result = await lead.call("switch_worker_model", reviewerCall);
  assert.match(result, /declined/);
  assert.ok(result.includes(SOL));
  assert.equal(readPendingSwitch(root, "rev-session"), undefined);
  await reviewer.run("again");
  assert.deepEqual(reviewer.modelsSet, []);
  assert.deepEqual(
    reviewer.messages.filter((m) => m.customType === "lifecycle-model-switch"),
    [],
  );
});

test("an unknown or signed-out model is refused before any card", async () => {
  const root = project();
  workers(root, "reviewer");
  const lead = await thread(root, {
    role: "lead",
    unknown: ["nope/missing"],
    signedOut: ["signedout/model"],
  });
  const call = (model: string) =>
    lead.call("switch_worker_model", { worker: "reviewer", model, reason: REASON });
  const unknown = await call("nope/missing");
  const signedOut = await call("signedout/model");
  const bad = await call("no-slash");
  assert.deepEqual(lead.cards, []);
  assert.equal(readPendingSwitch(root, "rev-session"), undefined);
  assert.match(unknown, /`nope\/missing` is not known/);
  assert.match(signedOut, /`signedout\/model` has no sign-in/);
  assert.match(bad, /`provider\/model-id`/);
  for (const reply of [unknown, signedOut, bad]) assert.match(reply, /Nothing changed/);
  const noUi = await thread(root, {
    role: "lead",
    hasUI: false,
    unknown: ["nope/missing"],
    signedOut: ["signedout/model"],
  });
  const callNoUi = (model: string) =>
    noUi.call("switch_worker_model", { worker: "reviewer", model, reason: REASON });
  const replies = [
    await callNoUi("nope/missing"),
    await callNoUi("signedout/model"),
    await callNoUi("no-slash"),
  ];
  assert.match(replies[0]!, /`nope\/missing` is not known/);
  assert.match(replies[1]!, /`signedout\/model` has no sign-in/);
  assert.match(replies[2]!, /`provider\/model-id`/);
  for (const reply of replies) assert.doesNotMatch(reply, /no UI is available/);
  assert.deepEqual(noUi.cards, []);
});

test("a switch without a reason, by a non-lead, for a thread that is not one of the lead's workers, or without a UI is refused without a card", async () => {
  const root = project();
  workers(root, "reviewer");
  const implementer = await thread(root, { role: "implementer" });
  const helper = await thread(root, { role: "helper" });
  assert.match(await implementer.call("switch_worker_model", reviewerCall), /Only the task lead/);
  assert.match(await helper.call("switch_worker_model", reviewerCall), /Only the task lead/);
  const lead = await thread(root, { role: "lead" });
  const noReason = await lead.call("switch_worker_model", { ...reviewerCall, reason: "  " });
  const noBabysitter = await lead.call("switch_worker_model", {
    ...reviewerCall,
    worker: "babysitter",
  });
  const notWorker = await lead.call("switch_worker_model", { ...reviewerCall, worker: "lead" });
  const noUi = await (
    await thread(root, { role: "lead", hasUI: false })
  ).call("switch_worker_model", reviewerCall);
  const lateNonLead = await implementer.call("switch_worker_model", {
    ...reviewerCall,
    reason: "  ",
  });
  const leadNoReason = await lead.call("switch_worker_model", {
    worker: "lead",
    model: OPUS,
    reason: "  ",
  });
  const leadBadModel = await lead.call("switch_worker_model", {
    worker: "lead",
    model: "no-slash",
    reason: REASON,
  });
  const babysitterBadModel = await lead.call("switch_worker_model", {
    worker: "babysitter",
    model: "no-slash",
    reason: REASON,
  });
  assert.match(lateNonLead, /Only the task lead/);
  assert.match(leadNoReason, /"reason"/);
  assert.match(leadBadModel, /`lead` is not a worker/);
  assert.match(babysitterBadModel, /There is no babysitter worker in this task/);
  assert.match(noReason, /"reason"/);
  assert.match(noBabysitter, /There is no babysitter worker in this task/);
  assert.match(notWorker, /`lead` is not a worker/);
  assert.match(noUi, /no UI is available/);
  for (const reply of [noReason, noBabysitter, notWorker, noUi])
    assert.match(reply, /Nothing changed/);
  for (const t of [implementer, helper, lead]) assert.deepEqual(t.cards, []);
  assert.equal(readPendingSwitch(root, "rev-session"), undefined);
});

test("the lead's card shows the model the worker last ran on or the user picked", async () => {
  const root = project();
  workers(root, "reviewer", "implementer");
  const reviewer = await thread(root, { role: "reviewer", sessionId: "rev-session" });
  await reviewer.run("review");
  await reviewer.selectModel("openai-codex/gpt-6.2");
  const lead = await thread(root, { role: "lead" });
  await lead.call("switch_worker_model", reviewerCall);
  await lead.call("switch_worker_model", { ...reviewerCall, worker: "implementer" });
  assert.match(lead.cards[0]!.message, /Current model: openai-codex\/gpt-6\.2\n/);
  assert.match(lead.cards[1]!.message, /Current model: unknown\n/);
});

test("a worker takes the switched model at its next run, keeps its role, task and effort, and shows the note", async () => {
  const root = project();
  workers(root, "reviewer");
  const reviewer = await thread(root, { role: "reviewer", sessionId: "rev-session" });
  await reviewer.run("review");
  writePendingSwitch(root, "rev-session", { model: OPUS, reason: REASON });
  await reviewer.run("go on");
  assert.deepEqual(reviewer.calls, [`model:${OPUS}`, "level:high"]);
  assert.deepEqual(reviewer.saved, []);
  assert.deepEqual(reviewer.names, []);
  const shown = reviewer.messages.filter((m) => m.display === true);
  assert.equal(shown.length, 1);
  for (const part of [SOL, OPUS, REASON]) assert.ok(String(shown[0]!.content).includes(part));
  assert.equal(readPendingSwitch(root, "rev-session"), undefined);
  assert.equal(readWorkerModel(root, "rev-session"), OPUS);
  await reviewer.run("and again");
  assert.deepEqual(reviewer.modelsSet, [OPUS]);
  assert.equal(
    reviewer.messages.filter((m) => m.customType === "lifecycle-model-switch").length,
    1,
  );
});

test("a switch the worker cannot apply leaves its model and says so in its thread", async () => {
  {
    const root = project();
    workers(root, "reviewer");
    const reviewer = await thread(root, {
      role: "reviewer",
      sessionId: "rev-session",
      throws: [OPUS],
    });
    await reviewer.run("review");
    writePendingSwitch(root, "rev-session", { model: OPUS, reason: REASON });
    await reviewer.run("go on");
    assert.equal(readWorkerModel(root, "rev-session"), SOL);
    const shown = reviewer.messages.filter((m) => m.display === true);
    assert.equal(shown.length, 1);
    const body = String(shown[0]!.content);
    assert.match(body, /failed/);
    assert.ok(body.includes(OPUS) && body.includes(SOL));
    assert.ok(body.includes(`No API key for ${OPUS}`));
    assert.equal(readPendingSwitch(root, "rev-session"), undefined);
  }
  const root = project();
  workers(root, "reviewer");
  const reviewer = await thread(root, {
    role: "reviewer",
    sessionId: "rev-session",
    refused: [OPUS],
  });
  await reviewer.run("review");
  writePendingSwitch(root, "rev-session", { model: OPUS, reason: REASON });
  await reviewer.run("go on");
  assert.equal(readWorkerModel(root, "rev-session"), SOL);
  const shown = reviewer.messages.filter((m) => m.display === true);
  assert.equal(shown.length, 1);
  const body = String(shown[0]!.content);
  assert.match(body, /failed/);
  assert.ok(body.includes(OPUS) && body.includes(SOL));
  assert.equal(readPendingSwitch(root, "rev-session"), undefined);
});

test("a worker whose new model cannot keep its effort names both efforts in the note", async () => {
  const root = project();
  workers(root, "reviewer");
  const reviewer = await thread(root, {
    role: "reviewer",
    sessionId: "rev-session",
    effort: "high",
    noThinking: ["openai/gpt-4.1-mini"],
  });
  await reviewer.run("review");
  writePendingSwitch(root, "rev-session", { model: "openai/gpt-4.1-mini", reason: REASON });
  await reviewer.run("go on");
  assert.deepEqual(reviewer.modelsSet, ["openai/gpt-4.1-mini"]);
  const shown = reviewer.messages.filter((m) => m.display === true);
  assert.equal(shown.length, 1);
  const body = String(shown[0]!.content);
  for (const part of [SOL, "openai/gpt-4.1-mini", REASON, "high", "off"])
    assert.ok(body.includes(part), part);
  assert.ok(!body.includes("effort are unchanged"));
  assert.ok(body.includes("Effort was high;"));
  assert.ok(body.includes("now runs at effort off."));
});

function change(root: string, ...checks: string[]) {
  const names = checks.map((_, i) => (i === 0 ? "Hello" : `Hello ${i + 1}`));
  const dir = join(root, "openspec", "changes", "x");
  mkdirSync(join(dir, "specs", "a"), { recursive: true });
  writeFileSync(
    join(dir, "specs", "a", "spec.md"),
    `## ADDED Requirements\n\n### Requirement: Greet\n\nIt SHALL greet.\n${names
      .map((name) => `\n#### Scenario: ${name}\n\n- **WHEN** opened\n- **THEN** it greets\n`)
      .join("")}`,
  );
  writeFileSync(
    join(dir, "tasks.md"),
    `## Scenario checks\n\n### a\n\n#### Greet\n\n${names.map((name, i) => `- ${name}: \`${checks[i]}\`\n`).join("")}`,
  );
}

const raises = (messages: { customType?: string; content?: unknown }[]) =>
  messages.filter((m) => m.customType === "lifecycle-effort-raise").map((m) => String(m.content));
const implementerAt = (root: string, effort: string, pickedEffort?: string) =>
  thread(root, { role: "implementer", sessionId: "implementer-session", effort, pickedEffort });

test("a failed scenario check at either gate runs the implementer at high from its next run", async () => {
  for (const [from, to] of [
    ["build", "pr"],
    ["review", "monitor"],
  ] as const) {
    const root = project();
    workers(root, "implementer");
    change(root, "exit 1");
    writeState(root, { stage: from, taskName: "Ship it", change: "x" });
    const lead = await thread(root, { role: "lead" });
    const refused = await lead.call("set_stage", { stage: to, summary: "Ships." });
    assert.match(refused, /Scenario "Hello" fails/);
    assert.equal(readState(root)?.stage, from);
    writePendingSwitch(root, "implementer-session", { model: OPUS, reason: REASON });

    const implementer = await implementerAt(root, "low");
    await implementer.run("fix it");
    assert.equal(implementer.calls.at(-1), "level:high", to);
    assert.equal(raises(implementer.messages).length, 1);
    assert.match(raises(implementer.messages)[0]!, /from low to high.*scenario check failed/);
    const note = implementer.messages.find((m) => m.customType === "lifecycle-effort-raise");
    assert.equal(note?.display, true);
    await implementer.run("more");
    assert.equal(raises(implementer.messages).length, 1);

    const restarted = await implementerAt(root, "low");
    await restarted.run("after a restart");
    assert.deepEqual(restarted.levelsSet, ["high"]);
  }
});

test("a gate that fails for another reason, a stopped check and check_gate do not raise the implementer", async () => {
  const cases = [
    [["true"], "set_stage", undefined, /not pushed|uncommitted|upstream|commit/i],
    [["exit 1", "sleep 20"], "set_stage", "sleep 20", /was stopped/],
    [["exit 1"], "check_gate", undefined, /Scenario "Hello" fails/],
  ] as const;
  for (const [checks, tool, stop, shown] of cases) {
    const root = project();
    workers(root, "implementer");
    change(root, ...checks);
    writeState(root, { stage: "build", taskName: "Ship it", change: "x" });
    const lead = await thread(root, { role: "lead" });
    assert.match(await lead.call(tool, { stage: "pr" }, stop), shown);
    assert.equal(readState(root)?.stage, "build");
    const implementer = await implementerAt(root, "low");
    await implementer.run("go on");
    assert.deepEqual(implementer.levelsSet, [], checks.join(", "));
    assert.deepEqual(raises(implementer.messages), []);
  }
});

test("a failed scenario check leaves an effort the user picked and an effort of high or more", async () => {
  const root = project();
  workers(root, "implementer");
  change(root, "exit 1");
  writeState(root, { stage: "build", taskName: "Ship it", change: "x" });
  const lead = await thread(root, { role: "lead" });
  assert.match(await lead.call("set_stage", { stage: "pr" }), /Scenario "Hello" fails/);
  for (const [effort, picked] of [
    ["low", "low"],
    ["high", undefined],
    ["xhigh", undefined],
  ] as const) {
    const implementer = await implementerAt(root, effort, picked);
    await implementer.run("fix it");
    assert.deepEqual(implementer.levelsSet, [], effort);
    assert.deepEqual(raises(implementer.messages), []);
  }
  const unpicked = await implementerAt(root, "low");
  await unpicked.run("fix it");
  assert.deepEqual(unpicked.levelsSet, ["high"]);
});
