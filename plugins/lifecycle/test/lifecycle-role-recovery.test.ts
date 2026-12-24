import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";

interface Opts {
  parent?: string;
  saved?: unknown;
  callSetStage?: boolean;
  laterTexts?: string[];
}

async function lateInput(firstMessage: unknown, laterText: string, opts: Opts = {}) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-role-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");

  const handlers = new Map<string, (event: unknown, ctx: unknown) => Promise<unknown>>();
  let name: string | undefined;
  const models: unknown[] = [];
  const efforts: unknown[] = [];
  const saved: { customType?: string; data?: unknown }[] = [];
  const entries: unknown[] = [
    ...(opts.saved ? [{ type: "custom", customType: "lifecycle-role", data: opts.saved }] : []),
    { type: "message", message: { role: "user", content: firstMessage } },
  ];
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => Promise<unknown>) =>
      handlers.set(event, handler),
    events: { on: () => () => {}, emit: () => true },
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    setModel: async (model: unknown) => {
      models.push(model);
      return true;
    },
    setThinkingLevel: (level: unknown) => {
      efforts.push(level);
    },
    appendEntry: (customType: string, data: unknown) => saved.push({ customType, data }),
    sendMessage: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getThinkingLevel: () => "medium",
    getFlag: (flag: string) => (flag === "pi-gui-parent-session" ? opts.parent : undefined),
    events: { on: () => () => {}, emit: () => {} },
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: {
      getEntries: () => entries,
      getSessionId: () => "s",
      buildSessionProjection: () => ({ messages: [] }),
    },
    modelRegistry: { find: (provider: string, id: string) => ({ provider, id }) },
  };
  lifecycle(fakePi as never);
  await handlers.get("session_start")?.({}, ctx);
  await handlers.get("input")?.({ text: laterText }, ctx);
  for (const text of opts.laterTexts ?? []) await handlers.get("input")?.({ text }, ctx);
  const stage = opts.callSetStage
    ? ((await tools
        .get("set_stage")
        ?.execute("t", { stage: "design", task_name: "x" }, undefined, undefined, ctx)) as {
        content: { text: string }[];
      })
    : undefined;
  const prompt = (await handlers.get("before_agent_start")?.(
    { systemPrompt: "BASE", prompt: laterText, messageType: "user" },
    ctx,
  )) as { systemPrompt?: string } | undefined;
  return {
    name,
    models,
    efforts,
    saved,
    stage: stage?.content[0]?.text,
    wt,
    systemPrompt: prompt?.systemPrompt ?? "",
  };
}

test("a thread whose first message was a brief takes that role at a later message", async () => {
  const { name, models, efforts, saved } = await lateInput(
    "Role: implementer | Effort: medium | Task: Ship it\n\nBuild the thing.",
    "Review fix round 1",
  );
  assert.equal(name, "Implementer: Ship it");
  const implementer = (
    JSON.parse(readFileSync(new URL("../roles.json", import.meta.url), "utf8")) as Record<
      string,
      { model: string }
    >
  ).implementer;
  const [provider, ...id] = implementer.model.split("/");
  assert.deepEqual(models, [{ provider, id: id.join("/") }]);
  assert.deepEqual(efforts, ["medium"]);
  assert.equal(saved.at(-1)?.customType, "lifecycle-role");
  assert.deepEqual(saved.at(-1)?.data, {
    kind: "role",
    role: "implementer",
    task: "Ship it",
    effort: "medium",
  });
});

test("a thread whose first message was plain leads even if a later message is a brief", async () => {
  const { name, models, saved } = await lateInput(
    [{ type: "text", text: "Fix the sidebar" }],
    "Role: reviewer | Effort: medium | Task: Ship it\n\nReview.",
  );
  assert.equal((saved.at(-1)?.data as { role?: string })?.role, "lead");
  assert.deepEqual(
    models.map((m) => (m as { id: string }).id),
    ["claude-opus-5-5"],
  );
  assert.ok(!name?.startsWith("Reviewer"));
});

const BRIEF = "Role: implementer | Effort: medium | Task: Merge card\n\nBuild it.";

test("a child thread without a brief becomes a helper and never leads", async () => {
  const { saved, models, efforts, name } = await lateInput(
    "Look into the flaky test",
    "Look into the flaky test",
    { parent: "parent-1" },
  );
  assert.equal(saved.at(-1)?.customType, "lifecycle-role");
  assert.deepEqual(saved.at(-1)?.data, { kind: "helper" });
  assert.ok(!saved.some((e) => (e.data as { role?: string }).role === "lead"));
  assert.equal(models.length, 0);
  assert.equal(efforts.length, 0);
  assert.equal(name, undefined);
});

test("a child thread saved as lead takes the role from its first brief", async () => {
  const { name, models, efforts, saved } = await lateInput(
    BRIEF,
    "Your turn ended before you finished",
    { parent: "parent-1", saved: { kind: "role", role: "lead" } },
  );
  assert.equal(name, "Implementer: Merge card");
  const implementer = (
    JSON.parse(readFileSync(new URL("../roles.json", import.meta.url), "utf8")) as Record<
      string,
      { model: string }
    >
  ).implementer;
  const [provider, ...id] = implementer.model.split("/");
  assert.deepEqual(models, [{ provider, id: id.join("/") }]);
  assert.deepEqual(efforts, ["medium"]);
  assert.deepEqual(saved.at(-1)?.data, {
    kind: "role",
    role: "implementer",
    task: "Merge card",
    effort: "medium",
  });
});

test("a child thread saved as lead without a brief becomes a helper", async () => {
  const { saved, models } = await lateInput("Fix the sidebar", "Fix the sidebar", {
    parent: "parent-1",
    saved: { kind: "role", role: "lead" },
  });
  assert.equal(saved.at(-1)?.customType, "lifecycle-role");
  assert.deepEqual(saved.at(-1)?.data, { kind: "helper" });
  assert.equal(models.length, 0);
});

test("a helper keeps its helper assignment after a restart and later messages", async () => {
  const { saved, models, efforts, name, systemPrompt } = await lateInput(
    "Look into the flaky test",
    "More please",
    {
      parent: "parent-1",
      saved: { kind: "helper" },
      laterTexts: ["Role: implementer | Effort: medium | Task: Ship it\n\nBuild it."],
    },
  );
  assert.equal(saved.length, 0);
  assert.equal(models.length, 0);
  assert.equal(efforts.length, 0);
  assert.equal(name, undefined);
  assert.ok(
    systemPrompt.includes(
      readFileSync(new URL("../prompts/helper.md", import.meta.url), "utf8").trim(),
    ),
  );
  assert.ok(!systemPrompt.includes("# Brief problem"));
});

test("a thread without a parent leads as before", async () => {
  const a = await lateInput("Fix the sidebar", "Fix the sidebar");
  assert.equal((a.saved.at(-1)?.data as { role?: string }).role, "lead");
  const b = await lateInput("Fix the sidebar", "More", {
    saved: { kind: "role", role: "lead" },
  });
  assert.equal(b.saved.length, 0);
  const c = await lateInput("Fix the sidebar", "More", {
    saved: { kind: "role", role: "lead" },
    callSetStage: true,
  });
  assert.doesNotMatch(c.stage ?? "", /Only the task lead/);
});

test("a child thread whose first message is a lead brief is blocked and cannot change the stage", async () => {
  const leadBrief = "Role: lead | Effort: medium | Task: X\n\nLead it.";
  for (const saved of [undefined, { kind: "role", role: "lead" }]) {
    const r = await lateInput(leadBrief, "More", {
      parent: "parent-1",
      saved,
      callSetStage: true,
    });
    assert.equal((r.saved.at(-1)?.data as { kind?: string }).kind, "blocked");
    assert.equal(r.models.length, 0);
    assert.match(r.stage ?? "", /Only the task lead/);
    assert.equal(
      existsSync(join(r.wt, ".pi-gui", "bundled-plugins", "lifecycle", "state.json")),
      false,
    );
  }
});
