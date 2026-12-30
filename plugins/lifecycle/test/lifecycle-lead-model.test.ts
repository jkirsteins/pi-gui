import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";

const OPUS = "claude-bridge/claude-opus-5-6";

interface Opts {
  flags?: Record<string, unknown>;
  level?: string;
  unknown?: string[];
  refused?: string[];
  where?: "worktree" | "primary" | "no-openspec";
  savedLead?: boolean;
  savedRole?: string;
  picks?: { model: boolean; effort?: string };
}

function setup(opts: Opts = {}) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-lead-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  if (opts.where !== "no-openspec") {
    mkdirSync(join(main, "openspec"), { recursive: true });
    writeFileSync(join(main, "openspec", "config.yaml"), "schema: x\n");
  }
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");

  const handlers = new Map<string, (event: unknown, ctx: unknown) => Promise<unknown>>();
  const flagTypes: Record<string, unknown> = {};
  const models: string[] = [];
  const efforts: unknown[] = [];
  const saved: { customType?: string; data?: unknown }[] = [];
  const messages: { customType?: string; content?: unknown; display?: boolean }[] = [];
  const entries: unknown[] = [
    { type: "message", message: { role: "user", content: "Fix the sidebar" } },
  ];
  if (opts.savedLead)
    entries.push({
      type: "custom",
      customType: "lifecycle-role",
      data: { kind: "role", role: "lead", task: "x", effort: "medium" },
    });
  if (opts.savedRole)
    entries.push({
      type: "custom",
      customType: "lifecycle-role",
      data: { kind: "role", role: opts.savedRole, task: "x", effort: "medium" },
    });
  const state = { level: opts.level ?? "high" };
  const picks = opts.picks ?? { model: false };
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => Promise<unknown>) =>
      handlers.set(event, handler),
    getSessionName: () => undefined,
    setSessionName: () => {},
    setModel: async (model: { provider: string; id: string }) => {
      const key = `${model.provider}/${model.id}`;
      models.push(key);
      if ((opts.refused ?? []).includes(key)) return false;
      state.level = "high";
      return true;
    },
    getThinkingLevel: () => state.level,
    setThinkingLevel: (level: string) => {
      efforts.push(level);
      state.level = level;
    },
    sendMessage: (m: { customType?: string; content?: unknown; display?: boolean }) =>
      messages.push(m),
    appendEntry: (customType: string, data: unknown) => saved.push({ customType, data }),
    registerTool: () => {},
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    registerCommand: () => {},
    registerFlag: (name: string, o: { type: string }) => {
      flagTypes[name] = o.type;
    },
    getFlag: (name: string) => opts.flags?.[name],
    events: {
      on: () => () => {},
      emit: (channel: string, data: unknown) => {
        if (channel === "pi-gui:decision-policy")
          (data as { reply: (answer: Promise<unknown>) => void }).reply(
            Promise.resolve({ values: {}, picks: { ...picks } }),
          );
        return true;
      },
    },
  };
  const ctx = {
    cwd: opts.where === "primary" ? main : wt,
    hasUI: false,
    model: { provider: "p", id: "m" },
    sessionManager: {
      getEntries: () => entries,
      getSessionId: () => "s",
      buildSessionProjection: () => ({ messages: [] }),
    },
    modelRegistry: {
      find: (provider: string, id: string) =>
        (opts.unknown ?? []).includes(`${provider}/${id}`) ? undefined : { provider, id },
    },
  };
  lifecycle(fakePi as never);
  const input = async (text: string) => {
    await handlers.get("session_start")?.({}, ctx);
    await handlers.get("input")?.({ text }, ctx);
  };
  const threadMessage = async (text: string) => {
    await handlers.get("session_start")?.({}, ctx);
    await handlers.get("before_agent_start")?.(
      {
        messageType: "custom",
        prompt: undefined,
        message: { role: "custom", customType: "pi-gui.thread-message", content: text },
      },
      ctx,
    );
  };
  const laterRun = async (text: string) => {
    await handlers.get("input")?.({ text }, ctx);
    await handlers.get("before_agent_start")?.(
      { prompt: text, systemPrompt: "", messageType: "user" },
      ctx,
    );
  };
  const toolResult = async (details: unknown) => {
    await handlers.get("session_start")?.({}, ctx);
    await handlers.get("tool_result")?.(
      {
        type: "tool_result",
        toolName: "propose_epic_plan",
        toolCallId: "c",
        input: {},
        content: [],
        details,
        isError: false,
      },
      ctx,
    );
  };
  const role = () =>
    saved.filter((s) => s.customType === "lifecycle-role").at(-1)?.data as
      { kind?: string; role?: string } | undefined;
  return {
    handlers,
    ctx,
    state,
    picks,
    flagTypes,
    models,
    efforts,
    saved,
    messages,
    input,
    threadMessage,
    laterRun,
    toolResult,
    role,
  };
}

test("a lead started with untouched pickers runs on the table's lead model and effort", async () => {
  const t = setup();
  await t.input("Fix the sidebar");
  assert.deepEqual(t.models, [OPUS]);
  assert.equal(t.state.level, "medium");
  assert.equal(t.role()?.role, "lead");
  assert.equal(t.flagTypes["pi-gui-model-picked"], undefined);
  assert.equal(t.flagTypes["pi-gui-effort-picked"], undefined);
});

test("a lead whose model was picked in the composer keeps it and takes the table effort", async () => {
  const t = setup({ picks: { model: true } });
  await t.input("Fix the sidebar");
  assert.deepEqual(t.models, []);
  assert.equal(t.state.level, "medium");
});

test("a lead whose effort was picked in the composer keeps it and takes the table model", async () => {
  const t = setup({ picks: { model: false, effort: "low" }, level: "off" });
  await t.input("Fix the sidebar");
  assert.deepEqual(t.models, [OPUS]);
  assert.equal(t.state.level, "low");
});

test("a workflow subtask lead and a start_thread lead run on the table's lead model and effort", async () => {
  for (const flag of ["pi-gui-workflow-lead", "pi-gui-started-by"]) {
    const t = setup({ flags: { [flag]: "other" } });
    await t.threadMessage("Fix the sidebar");
    assert.equal(t.role()?.role, "lead", flag);
    assert.deepEqual(t.models, [OPUS], flag);
    assert.equal(t.state.level, "medium", flag);
  }
});

test("a thread outside a task worktree keeps its model and effort", async () => {
  for (const where of ["primary", "no-openspec"] as const) {
    const t = setup({ where });
    await t.input("Fix the sidebar");
    assert.deepEqual(t.models, [], where);
    assert.deepEqual(t.efforts, [], where);
  }
});

test("the lead's model and effort are set once and later changes are left alone", async () => {
  const t = setup();
  await t.laterRun("Fix the sidebar");
  t.state.level = "low";
  const modelsBefore = t.models.length;
  const effortsBefore = t.efforts.length;
  await t.laterRun("Continue");
  assert.equal(t.models.length, modelsBefore);
  assert.equal(t.efforts.length, effortsBefore);
  assert.equal(t.state.level, "low");

  const r = setup({ savedLead: true, level: "low" });
  await r.handlers.get("session_start")?.({}, r.ctx);
  await r.laterRun("Continue");
  assert.deepEqual(r.models, []);
  assert.deepEqual(r.efforts, []);
  assert.equal(r.state.level, "low");
});

test("a lead whose table model is not available keeps its model, leads, and says so", async () => {
  for (const [opts, models] of [
    [{ unknown: [OPUS] }, []],
    [{ refused: [OPUS] }, [OPUS]],
  ] as const) {
    const t = setup(opts);
    await t.input("Fix the sidebar");
    assert.deepEqual(t.models, models);
    assert.equal(t.role()?.kind, "role");
    assert.equal(t.role()?.role, "lead");
    assert.equal(t.state.level, "medium");
    assert.equal(t.messages.length, 1);
    assert.equal(t.messages[0]?.display, true);
    assert.ok(String(t.messages[0]?.content).includes(OPUS));
  }
});

test("a lead whose epic plan is approved runs its next request at high effort", async () => {
  const t = setup();
  await t.laterRun("Fix the sidebar");
  assert.equal(t.state.level, "medium");
  const before = t.efforts.length;
  await t.toolResult({ workflowApproved: true });
  assert.deepEqual(t.efforts.slice(before), ["high"]);
  assert.equal(t.state.level, "high");
});

test("a lead with a picked effort keeps it when its epic plan is approved", async () => {
  const t = setup();
  await t.laterRun("Fix the sidebar");
  assert.equal(t.state.level, "medium");
  // The user picks an effort in the running thread.
  t.picks.effort = "low";
  t.state.level = "low";
  const before = t.efforts.length;
  await t.toolResult({ workflowApproved: true });
  assert.equal(t.efforts.length, before);
  assert.equal(t.state.level, "low");
});

test("an effort the user sets after the epic plan is approved is left alone", async () => {
  const t = setup();
  await t.laterRun("Fix the sidebar");
  await t.toolResult({ workflowApproved: true });
  t.state.level = "low";
  const before = t.efforts.length;
  await t.laterRun("Continue");
  assert.equal(t.efforts.length, before);
  assert.equal(t.state.level, "low");
});

test("results without an approval and threads that are not the lead change no effort", async () => {
  const lead = setup();
  await lead.laterRun("Fix the sidebar");
  const before = lead.efforts.length;
  await lead.toolResult({});
  assert.equal(lead.efforts.length, before);

  const primary = setup({ where: "primary", savedRole: "lead" });
  await primary.toolResult({ workflowApproved: true });
  assert.deepEqual(primary.efforts, []);

  const designer = setup({ savedRole: "designer" });
  await designer.toolResult({ workflowApproved: true });
  assert.deepEqual(designer.efforts, []);
});
