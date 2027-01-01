import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { folderFingerprint } from "../src/gates.ts";
import { approvedCopyDir } from "../src/design-changes.ts";
import { writeState } from "../src/state.ts";
import { harness, PASS, type Options } from "./support/harness.ts";
import { splitChecks } from "./support/scenario-checks.ts";

const OWED = "No card was shown. The user typed a reply.";
const REASONS = { why: "w", cost: "None.", impact: "i" };

const specFiles = (check: string) => {
  const split = splitChecks({
    greeting: `## ADDED Requirements\n\n### Requirement: Greet\n\nThe system SHALL greet.\n\n#### Scenario: Hello\n\n- **WHEN** a guest arrives\n- **THEN** it works\n- **Verified by:** \`${check}\`\n`,
  });
  return {
    "openspec/changes/greeting/specs/greeting/spec.md": split.specs.greeting!,
    "openspec/changes/greeting/tasks.md": split.tasks,
  };
};

function designed(options: Options) {
  return harness({
    state: { stage: "design", taskName: "Greeting", change: "greeting" },
    files: {
      "openspec/changes/greeting/proposal.md":
        "## Why\n\nGreet.\n\n## What Changes\n\n- Greeting\n",
      ...specFiles("true"),
    },
    confirm: () => true,
    ...options,
  });
}

test("set_stage stops before its checks", async () => {
  for (const lead of [false, true]) {
    let gates = 0;
    const h = designed({
      owed: () => OWED,
      gate: () => (gates++, PASS),
      ...(lead ? { decisions: { all: "lead" } } : {}),
    });
    const reply = await h.call("set_stage", {
      stage: "build",
      lead_decisions: { design: { choice: "Approve", ...REASONS } },
    });
    if (lead) {
      assert.match(reply, /Stage is now build/);
      continue;
    }
    assert.ok(reply.includes(OWED), reply);
    assert.equal(gates, 0);
    assert.equal(h.openspecCalls(), "");
    assert.deepEqual([h.asked, h.selected], [[], []]);
    assert.equal(h.state()!.stage, "design");
  }
});

test("set_stage stops before the merged gate when the saved approval is for another PR", async () => {
  for (const [pr, owes] of [
    [6, true],
    [7, false],
  ] as const) {
    const h = harness({
      state: { stage: "monitor", taskName: "Greeting", mergeApproval: { pr, archive: false } },
      ghState: "MERGED",
      owed: () => OWED,
    });
    const before = h.state();
    const reply = await h.call("set_stage", { stage: "done", summary: "Ready." });
    assert.equal(h.selected.length, 0);
    assert.equal(reply.includes(OWED), owes, reply);
    if (owes) assert.deepEqual(h.state(), before);
    else assert.equal(h.state()!.stage, "done");
  }
});

test("amend_contract stops before its checks", async () => {
  for (const lead of [false, true]) {
    let owed: string | undefined;
    let agentChecks = 0;
    const decisions: NonNullable<Options["decisions"]> = {};
    const h = designed({
      owed: () => owed,
      decisions,
      gate: (prompt) => {
        if (prompt.includes("for the amendment of one change")) agentChecks++;
        return PASS;
      },
    });
    assert.match(await h.call("set_stage", { stage: "build" }), /Stage is now build/);
    writeState(h.root, { ...h.state()!, stage: "review" });
    if (lead) decisions.all = "lead";
    for (const [path, text] of Object.entries(specFiles("touch check-ran"))) h.write(path, text);

    const before = h.state()!;
    const copy = () => folderFingerprint(approvedCopyDir(h.root, "greeting"));
    const approved = copy();
    const cards = h.asked.length;
    const specCalls = h.openspecCalls();
    const ran = () => existsSync(join(h.root, "check-ran"));
    const params = { reason: "Changed", lead_decisions: { amendment: REASONS } };

    owed = OWED;
    const first = await h.call("amend_contract", params);
    if (!lead) {
      assert.ok(first.includes(OWED), first);
      assert.equal(agentChecks, 0);
      assert.equal(h.openspecCalls(), specCalls);
      assert.equal(ran(), false);
      assert.equal(h.asked.length, cards);
      assert.deepEqual(h.state(), before);
      assert.equal(copy(), approved);
      owed = undefined;
      await h.call("amend_contract", params);
      assert.equal(h.asked.length, cards + 1);
    } else assert.equal(h.asked.length, cards);
    assert.equal(ran(), true);
    assert.equal(agentChecks, 1);
    assert.notEqual(h.state()!.approvedSpec, before.approvedSpec);
  }
});

test("a reply on the backlog card stops the call before the summary card", async () => {
  let owed: string | undefined;
  const h = harness({
    state: { stage: "discuss", taskName: "Greeting" },
    owed: () => owed,
    onSelect: (title) => {
      if (title.startsWith("File")) owed = OWED;
    },
    select: (title, options) => (title.startsWith("File") ? "Continue without one" : options[0]),
  });
  h.writePrimary("backlog/config.yml", "project_name: x\n");
  const move = () => h.call("set_stage", { stage: "design", understanding: "### Problem\nx" });
  const cards = () => h.selected.map((card) => card.title.split("\n")[0]!);

  const first = await move();
  assert.ok(first.includes(OWED), first);
  assert.equal(cards().length, 1);
  assert.match(cards()[0]!, /^File/);
  assert.equal(h.state()!.stage, "discuss");

  owed = undefined;
  await move();
  assert.deepEqual(cards().slice(1), ["Does this capture what you want?"]);
  assert.equal(h.state()!.stage, "design");
});

test("The guidance and the tools name one way to answer", async () => {
  const guidance = readFileSync(new URL("../prompts/ask.md", import.meta.url), "utf8");
  assert.match(guidance, /A picked option with no text needs no answer/);

  const tools = new Map<string, { parameters: unknown }>();
  lifecycle({
    on: () => {},
    events: { emit: () => true, on: () => () => {} },
    registerTool: (tool: { name: string; parameters: never }) => tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
  } as never);
  const parameters = JSON.stringify(tools.get("ask_user")!.parameters);

  const question = { question: "Which way?", context: "c", options: ["Left", "Right"] };
  const ask = (pick: string | undefined) =>
    harness({ select: () => pick }).call("ask_user", question);
  const picked = await ask("Left");
  const closed = await ask(undefined);
  assert.match(picked, /with: Left/);
  assert.match(closed, /without picking/);
  for (const text of [guidance, picked, closed]) {
    assert.match(text, /answer_user/);
    assert.match(text, /plain text that ends your turn/);
  }
  for (const text of [guidance, picked, closed, parameters])
    assert.doesNotMatch(text, /answer_to_reply/);
});
