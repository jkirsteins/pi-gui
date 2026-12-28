import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { DECISION_LABELS, DECISION_TYPES, type DecisionType } from "../src/decisions.ts";
import { approvedPlanPath } from "../src/amend.ts";
import { approvedCopyDir } from "../src/design-changes.ts";
import { folderFingerprint } from "../src/gates.ts";
import { readPendingSwitch } from "../src/model-switch.ts";
import { readState, writeState, type TaskState } from "../src/state.ts";
import { goodPlan, harness, type Options } from "./support/harness.ts";
import { nodeExec, type Exec } from "../src/exec.ts";
import { answerScript, writeReplies } from "./support/checks.ts";

type Host = Options["decisions"];
type Mode = "today" | "none" | "ask" | "lead";
type Harness = ReturnType<typeof harness>;

const WHY = "The spec says so.";
const COST = "None.";
const IMPACT = "The task goes on.";
const entry = (extra: Record<string, unknown> = {}) => ({
  why: WHY,
  cost: COST,
  impact: IMPACT,
  ...extra,
});

const hostOf = (mode: Mode): Host =>
  mode === "ask" || mode === "lead" ? { all: mode } : undefined;
const decisionsOf = (h: Harness) =>
  h.messages.filter(
    (message) => (message as { customType?: string }).customType === "pi-gui.decision",
  ) as { content: string; display: boolean; details: Record<string, unknown> }[];

function withBacklog<T extends { main: string }>(app: T): T {
  mkdirSync(join(app.main, "backlog"), { recursive: true });
  writeFileSync(join(app.main, "backlog", "config.yml"), "project_name: t\n");
  return app;
}

const PROPOSAL = "## Why\n\nGreet people.\n\n## What Changes\n\n- Greeting\n";
const SPEC_PATH = "openspec/changes/greeting/specs/greeting/spec.md";
const scenario = (name: string, check: string) =>
  `#### Scenario: ${name}\n\n- **WHEN** a guest arrives\n- **THEN** it works\n- **Verified by:** \`${check}\`\n`;
const spec = (...scenarios: string[]) =>
  `## ADDED Requirements\n\n### Requirement: Greet\n\nThe system SHALL greet.\n\n${scenarios.join("\n")}`;
const UNDERSTANDING = "**Here's my understanding of what you want:**\nFor the user.\n- One thing.";

interface Outcome {
  h: Harness;
  reply: string;
  /** The `pi-gui.decision` entries this call posted. */
  entries: ReturnType<typeof decisionsOf>;
  /** Titles, options and decision types of the cards the call showed. */
  cards: { title: string; options?: string[]; decisionType?: unknown }[];
}

const cardsOf = (h: Harness): Outcome["cards"] => [
  ...h.selected.map((card) => ({
    title: card.title.split("\n")[0]!,
    options: card.options,
    decisionType: (card.opts as { decisionType?: unknown } | undefined)?.decisionType,
  })),
  ...h.asked.map((card) => ({
    title: card.title.split("\n")[0]!,
    decisionType: (card.options as { decisionType?: unknown }).decisionType,
  })),
];

async function outcome(h: Harness, before: number, call: Promise<string>): Promise<Outcome> {
  const reply = await call;
  return {
    h,
    reply: reply.replaceAll(h.root, "<root>").replaceAll(h.main, "<main>"),
    entries: decisionsOf(h).slice(before),
    cards: cardsOf(h),
  };
}

/** What each recipe does in each mode: the lead's decision is passed in every mode but "today". */
type Recipe = {
  name: string;
  types: DecisionType[];
  cards: { title: string; decisionType: DecisionType }[];
  run: (mode: Mode) => Promise<Outcome>;
  effect: (o: Outcome) => void;
  what: string[];
};

const ld = (mode: Mode, entries: Record<string, Record<string, unknown>>) =>
  mode === "today" ? undefined : entries;

function approvedSpecHarness(mode: Mode, extra: Options = {}) {
  return harness({
    state: { stage: "design", taskName: "Greeting", change: "greeting" },
    files: {
      "openspec/changes/greeting/proposal.md": PROPOSAL,
      [SPEC_PATH]: spec(scenario("Hello on arrival", "true")),
    },
    decisions: hostOf(mode),
    ...extra,
  });
}

const recipes: Recipe[] = [
  {
    name: "ask_user question",
    types: ["question"],
    cards: [{ title: "Which store?", decisionType: "question" }],
    what: ['Picked "B" on "Which store?"'],
    async run(mode) {
      const h = harness({
        state: { stage: "design", taskName: "T" },
        decisions: hostOf(mode),
        select: () => "B",
      });
      return outcome(
        h,
        0,
        h.call("ask_user", {
          question: "Which store?",
          context: "Both work.",
          options: ["A", "B"],
          lead_decisions: ld(mode, { question: entry({ choice: "B" }) }),
        }),
      );
    },
    effect(o) {
      assert.match(o.reply, /^You decided "Which store\?" with: B\./);
    },
  },
  {
    name: "ask_user question in discuss",
    types: ["understanding"],
    cards: [{ title: "Which icon?", decisionType: "understanding" }],
    what: ['Picked "Raccoon" on "Which icon?"'],
    async run(mode) {
      const h = harness({
        state: { stage: "discuss" },
        decisions: hostOf(mode),
        select: () => "Raccoon",
      });
      return outcome(
        h,
        0,
        h.call("ask_user", {
          question: "Which icon?",
          context: "Two concepts.",
          options: ["Bag", "Raccoon"],
          lead_decisions: ld(mode, { understanding: entry({ choice: "Raccoon" }) }),
        }),
      );
    },
    effect(o) {
      assert.match(o.reply, /^You decided "Which icon\?" with: Raccoon\./);
    },
  },
  {
    name: "ask_user out-of-scope",
    types: ["backlog"],
    cards: [{ title: "Found a bug", decisionType: "backlog" }],
    what: ['Picked "File a backlog task" on "Found a bug"'],
    async run(mode) {
      const h = harness({ decisions: hostOf(mode), select: (_t, o) => o[0] });
      return outcome(
        h,
        0,
        h.call("ask_user", {
          question: "Found a bug",
          context: "Out of scope.",
          options: ["File a backlog task", "Skip it"],
          topic: "out-of-scope",
          lead_decisions: ld(mode, { backlog: entry({ choice: "File a backlog task" }) }),
        }),
      );
    },
    effect(o) {
      assert.match(o.reply, /^You decided "Found a bug" with: File a backlog task\./);
    },
  },
  {
    name: "set_stage discuss to design",
    types: ["backlog", "understanding"],
    cards: [
      { title: 'File a backlog task for "T"?', decisionType: "backlog" },
      { title: "Does this capture what you want?", decisionType: "understanding" },
    ],
    what: [
      'Picked "Continue without one" on "File a backlog task for "T"?"',
      'Picked "Yes, that\'s right" on "Does this capture what you want?"',
    ],
    async run(mode) {
      const h = withBacklog(
        harness({
          state: { stage: "discuss", taskName: "T" },
          decisions: hostOf(mode),
          select: (title, options) => (title.startsWith("File a") ? options[1] : options[0]),
        }),
      );
      return outcome(
        h,
        0,
        h.call("set_stage", {
          stage: "design",
          change: "x",
          understanding: UNDERSTANDING,
          lead_decisions: ld(mode, {
            backlog: entry({ choice: "Continue without one" }),
            understanding: entry({ choice: "Yes, that's right" }),
          }),
        }),
      );
    },
    effect(o) {
      assert.equal(o.h.state()?.stage, "design");
      assert.equal(o.h.state()?.understanding, UNDERSTANDING);
      assert.equal(o.h.state()?.backlogOffer, "declined");
    },
  },
  {
    name: "set_stage to build in a Spec task",
    types: ["design"],
    cards: [{ title: "Approve design: Greeting", decisionType: "design" }],
    what: ["Approved: Approve design: Greeting"],
    async run(mode) {
      const h = approvedSpecHarness(mode);
      return outcome(
        h,
        0,
        h.call("set_stage", { stage: "build", lead_decisions: ld(mode, { design: entry() }) }),
      );
    },
    effect(o) {
      assert.equal(o.h.state()?.stage, "build");
      assert.ok(o.h.state()?.approvedSpec);
      assert.ok(existsSync(join(o.h.root, ".pi-gui", "bundled-plugins", "lifecycle", "approved")));
    },
  },
  {
    name: "set_stage to build in a Plan task",
    types: ["design"],
    cards: [{ title: "Execute this plan: Fix flaky tests?", decisionType: "design" }],
    what: ["Approved: Execute this plan: Fix flaky tests?"],
    async run(mode) {
      const h = harness({
        state: { stage: "design", taskName: "Fix flaky tests", kind: "plan" },
        plan: goodPlan(),
        decisions: hostOf(mode),
      });
      return outcome(
        h,
        0,
        h.call("set_stage", { stage: "build", lead_decisions: ld(mode, { design: entry() }) }),
      );
    },
    effect(o) {
      assert.equal(o.h.state()?.stage, "build");
      assert.equal(readFileSync(approvedPlanPath(o.h.root), "utf8"), goodPlan());
    },
  },
  {
    name: "amend_contract",
    types: ["amendment"],
    cards: [
      { title: "Approve design: Greeting (changed since approval)", decisionType: "amendment" },
    ],
    what: ["Approved: Approve design: Greeting (changed since approval)"],
    async run(mode) {
      const h = approvedSpecHarness(mode);
      await h.call("set_stage", {
        stage: "build",
        lead_decisions: { design: entry() },
      });
      writeState(h.root, { ...h.state()!, stage: "review" });
      h.write(
        SPEC_PATH,
        spec(scenario("Hello on arrival", "true"), scenario("Wave on return", "true")),
      );
      const before = decisionsOf(h).length;
      h.selected.length = 0;
      h.asked.length = 0;
      return outcome(
        h,
        before,
        h.call("amend_contract", {
          reason: "Add a wave",
          lead_decisions: ld(mode, { amendment: entry() }),
        }),
      );
    },
    effect(o) {
      assert.match(o.reply, /You decided to approve the contract change/);
      assert.equal(o.h.state()?.stage, "review");
      const copy = readFileSync(
        join(approvedCopyDir(o.h.root, "greeting"), "specs", "greeting", "spec.md"),
        "utf8",
      );
      assert.ok(copy.includes("Wave on return"), "the amended specs are the approved copy");
      assert.equal(
        folderFingerprint(approvedCopyDir(o.h.root, "greeting")),
        o.h.state()?.approvedSpec,
      );
    },
  },
  {
    name: "switch_worker_model",
    types: ["worker_model"],
    cards: [{ title: "Switch the Designer to p/other?", decisionType: "worker_model" }],
    what: ["Approved: Switch the Designer to p/other?"],
    async run(mode) {
      const h = harness({
        state: { stage: "design", taskName: "T" },
        designer: true,
        decisions: hostOf(mode),
      });
      return outcome(
        h,
        0,
        h.call("switch_worker_model", {
          worker: "designer",
          model: "p/other",
          reason: "The filter stopped it",
          lead_decisions: ld(mode, { worker_model: entry() }),
        }),
      );
    },
    effect(o) {
      assert.equal(readPendingSwitch(o.h.root, "designer-session")?.model, "p/other");
    },
  },
  {
    name: "switch_task_kind",
    types: ["task_kind"],
    cards: [{ title: "Switch this task to a Plan?", decisionType: "task_kind" }],
    what: ["Approved: Switch this task to a Plan?"],
    async run(mode) {
      const h = harness({ state: { stage: "discuss", taskName: "T" }, decisions: hostOf(mode) });
      return outcome(
        h,
        0,
        h.call("switch_task_kind", {
          kind: "plan",
          reason: "Only test fixes",
          lead_decisions: ld(mode, { task_kind: entry() }),
        }),
      );
    },
    effect(o) {
      assert.equal(o.h.state()?.kind, "plan");
    },
  },
  {
    name: "waive_checks",
    types: ["waive_checks"],
    cards: [{ title: "Stop running tests locally for T?", decisionType: "waive_checks" }],
    what: ["Approved: Stop running tests locally for T?"],
    async run(mode) {
      const h = harness({ state: { stage: "build", taskName: "T" }, decisions: hostOf(mode) });
      return outcome(
        h,
        0,
        h.call("waive_checks", {
          reason: "Wrap up",
          lead_decisions: ld(mode, { waive_checks: entry() }),
        }),
      );
    },
    effect(o) {
      assert.equal(o.h.state()?.checksWaived?.by, "lead");
    },
  },
  {
    name: "set_stage to done",
    types: ["done"],
    cards: [{ title: "PR #7 merged. Mark T done?", decisionType: "done" }],
    what: ['Picked "Done, keep open" on "PR #7 merged. Mark T done?"'],
    async run(mode) {
      const h = harness({
        state: { stage: "monitor", taskName: "T" },
        ghState: "MERGED",
        decisions: hostOf(mode),
        select: (_title, options) => options[1],
      });
      return outcome(
        h,
        0,
        h.call("set_stage", {
          stage: "done",
          summary: "All done.",
          lead_decisions: ld(mode, { done: entry({ choice: "Done, keep open" }) }),
        }),
      );
    },
    effect(o) {
      assert.equal(o.h.state()?.stage, "done");
    },
  },
];

const withoutTimes = (text: string) => text.replace(/\d{10,}/g, "<time>");

test("on Ask me every card shows as before and carries its decision type", async () => {
  for (const recipe of recipes) {
    const today = await recipe.run("today");
    assert.deepEqual(
      today.cards.map(({ title, decisionType }) => ({ title, decisionType })),
      recipe.cards,
      `${recipe.name}: cards today`,
    );
    for (const mode of ["none", "ask"] as const) {
      const o = await recipe.run(mode);
      assert.deepEqual(o.cards, today.cards, `${recipe.name} (${mode}): same cards`);
      assert.equal(withoutTimes(o.reply), withoutTimes(today.reply), `${recipe.name} (${mode})`);
      assert.deepEqual(o.entries, [], `${recipe.name} (${mode}): no decision entry`);
    }
  }
  for (const decisions of [undefined, { all: "ask" as const }]) {
    const t = await monitor({ decisions });
    try {
      await t.settle();
      assert.equal(t.selects.length, 1);
      assert.equal(t.selects[0]?.title.split("\n")[0], "PR #21 is ready. Merge it?");
      assert.equal((t.selects[0]?.opts as { decisionType?: string }).decisionType, "merge");
      assert.deepEqual(decisionsSent(t.sent), []);
    } finally {
      t.restore();
    }
  }
});

test("on Lead decides a tool takes the lead's decision, shows no card and posts a decision entry", async () => {
  for (const recipe of recipes) {
    const o = await recipe.run("lead");
    assert.deepEqual(o.cards, [], `${recipe.name}: no card`);
    assert.equal(o.entries.length, recipe.types.length, `${recipe.name}: entries`);
    recipe.types.forEach((type, i) => {
      const posted = o.entries[i]!;
      assert.equal(posted.display, true);
      assert.equal(posted.details.type, type);
      assert.equal(posted.details.label, DECISION_LABELS[type]);
      assert.equal(posted.details.decidedBy, "lead");
      assert.equal(posted.details.why, WHY);
      assert.equal(posted.details.cost, COST);
      assert.equal(posted.details.impact, IMPACT);
      assert.equal(posted.details.what, recipe.what[i], `${recipe.name}: what`);
      assert.ok(
        posted.content.startsWith(`**Decided by the lead** - ${DECISION_LABELS[type]}\n`),
        posted.content,
      );
      assert.ok(posted.content.includes(`- What: ${recipe.what[i]}`));
    });
    recipe.effect(o);
  }

  const h = harness({ decisions: { all: "lead" } });
  await h.beforeAgentStart();
  const block = h.taskState();
  assert.ok(block.includes("- You decide (the user set these to Lead decides;"), block);
  for (const type of DECISION_TYPES) assert.ok(block.includes(DECISION_LABELS[type]), type);
  const plain = harness({ decisions: { all: "ask" } });
  await plain.beforeAgentStart();
  assert.ok(!plain.taskState().includes("You decide"));

  await checkRefusals();
  await checkSavedUserApproval();
});

async function checkRefusals() {
  const stateBytes = (h: Harness) => JSON.stringify(h.state());
  const cases: {
    name: string;
    h: Harness;
    call: (h: Harness) => Promise<string>;
    mention: string;
  }[] = [
    {
      name: "no entry",
      h: approvedSpecHarness("lead"),
      call: (h) => h.call("set_stage", { stage: "build" }),
      mention: "lead_decisions.design",
    },
    {
      name: "empty cost",
      h: approvedSpecHarness("lead"),
      call: (h) =>
        h.call("set_stage", {
          stage: "build",
          lead_decisions: { design: entry({ cost: "  " }) },
        }),
      mention: "cost",
    },
    {
      name: "choice not an option",
      h: harness({ state: { stage: "design", taskName: "T" }, decisions: { all: "lead" } }),
      call: (h) =>
        h.call("ask_user", {
          question: "Which store?",
          context: "Both work.",
          options: ["A", "B"],
          lead_decisions: { question: entry({ choice: "C" }) },
        }),
      mention: "lead_decisions.question",
    },
  ];
  for (const { name, h, call, mention } of cases) {
    const before = stateBytes(h);
    const reply = await call(h);
    assert.ok(reply.includes(mention), `${name}: ${reply}`);
    assert.ok(reply.includes("lead_decisions"), name);
    assert.deepEqual(h.selected, [], `${name}: no card`);
    assert.deepEqual(h.asked, [], `${name}: no card`);
    assert.deepEqual(h.prompts, [], `${name}: no gate agent ran`);
    assert.deepEqual(decisionsOf(h), [], `${name}: no entry`);
    assert.equal(stateBytes(h), before, `${name}: state unchanged`);
  }
}

test("only a task lead outside an epic or a workflow thread decides", async () => {
  const question = {
    question: "Which store?",
    context: "Both work.",
    options: ["A", "B"],
    lead_decisions: {
      question: entry({ choice: "B" }),
      understanding: entry({ choice: "B" }),
    },
  };
  const all: Host = { all: "lead" };

  const lead = harness({ decisions: all });
  await lead.call("ask_user", question);
  assert.deepEqual(lead.selected, []);
  assert.equal(decisionsOf(lead).length, 1);

  const inEpic = harness({ decisions: all, flags: { "pi-gui-workflow-lead": "wf-1" } });
  await inEpic.call("ask_user", question);
  assert.equal(inEpic.selected.length, 1);
  assert.equal(decisionsOf(inEpic).length, 0);

  const nested = harness({
    decisions: { all: "lead", workflowThread: true },
    flags: { "pi-gui-workflow-lead": "wf-1" },
  });
  await nested.call("ask_user", question);
  assert.equal(nested.selected.length, 1, "a subtask lead that runs a nested workflow still asks");
  assert.equal(decisionsOf(nested).length, 0);

  const workflow = harness({ decisions: { all: "lead", workflowThread: true }, role: "none" });
  await workflow.call("ask_user", question);
  assert.deepEqual(workflow.selected, []);
  const posted = decisionsOf(workflow);
  assert.equal(posted.length, 1);
  assert.equal(posted[0]?.details.decidedBy, "workflow-lead");

  const outside = harness({ decisions: { all: "lead", workflowThread: false }, role: "none" });
  await outside.call("ask_user", question);
  assert.equal(outside.selected.length, 1);
  assert.equal(decisionsOf(outside).length, 0);

  const implementer = harness({ decisions: all, role: "implementer" });
  const refused = await implementer.call("ask_user", question);
  assert.match(refused, /Workers do not ask the user/);
  assert.deepEqual(implementer.selected, []);
  assert.equal(decisionsOf(implementer).length, 0);

  const helper = harness({
    decisions: { all: "lead", workflowThread: true },
    role: "none",
    flags: { "pi-gui-parent-session": "parent-1" },
  });
  await helper.input("Look into the flaky test");
  const helperReply = await helper.call("ask_user", question);
  assert.match(helperReply, /Workers do not ask the user/);
  assert.deepEqual(helper.selected, []);
  assert.equal(decisionsOf(helper).length, 0);
});

test("a question a task lead asks in discuss follows Intent and scope", async () => {
  assert.equal(DECISION_LABELS.understanding, "Intent and scope");
  const ask = { question: "Which store?", context: "Both work.", options: ["A", "B"] };
  const typeOf = async (options: Options, extra: Record<string, unknown> = {}) => {
    const h = harness({ select: () => "A", ...options });
    await h.call("ask_user", { ...ask, ...extra });
    return cardsOf(h).map((card) => card.decisionType);
  };
  const discuss = { stage: "discuss" } as const;
  assert.deepEqual(await typeOf({ state: discuss }), ["understanding"]);
  assert.deepEqual(await typeOf({}), ["understanding"], "a task with no state yet is in discuss");
  assert.deepEqual(
    await typeOf({ state: discuss, flags: { "pi-gui-workflow-lead": "wf-1" } }),
    ["understanding"],
    "a subtask lead's card carries the type to the workflow thread",
  );
  assert.deepEqual(await typeOf({ state: discuss }, { topic: "out-of-scope" }), ["backlog"]);
  for (const stage of ["design", "build", "pr", "review", "monitor"] as const)
    assert.deepEqual(await typeOf({ state: { stage, taskName: "T" } }), ["question"], stage);
  assert.deepEqual(
    await typeOf({ state: discuss, decisions: { all: "ask", workflowThread: true } }),
    ["question"],
    "a thread that runs a workflow is past its own discuss",
  );
  assert.deepEqual(
    await typeOf({ decisions: { all: "ask", workflowThread: true }, role: "none" }),
    ["question"],
  );

  // Only the row of the question's type decides: "Other questions" alone no longer answers it.
  const onlyOther = harness({
    state: discuss,
    decisions: { values: { question: "lead" } },
    select: () => "A",
  });
  await onlyOther.call("ask_user", {
    ...ask,
    lead_decisions: { question: entry({ choice: "B" }) },
  });
  assert.equal(onlyOther.selected.length, 1, "the user is asked");
  assert.deepEqual(decisionsOf(onlyOther), []);

  const intent = harness({ state: discuss, decisions: { values: { understanding: "lead" } } });
  const reply = await intent.call("ask_user", {
    ...ask,
    lead_decisions: { understanding: entry({ choice: "B" }) },
  });
  assert.match(reply, /^You decided "Which store\?" with: B\./);
  assert.deepEqual(intent.selected, []);
  assert.equal(decisionsOf(intent)[0]?.details.label, "Intent and scope");
});

test("ask_user with ask_reason shows the card on Lead decides, with the reason on it", async () => {
  const ask = { question: "Which art style?", context: "Four samples.", options: ["1", "2"] };
  const REASON = "The look is the user's taste.";
  const design = { stage: "design", taskName: "T" } as const;
  for (const decisions of [{ all: "lead" }, { all: "lead", workflowThread: true }] as const) {
    const h = harness({ state: design, decisions, select: () => "2" });
    const reply = await h.call("ask_user", {
      ...ask,
      ask_reason: `  ${REASON}\n`,
      lead_decisions: { question: entry({ choice: "1" }) },
    });
    assert.equal(h.selected.length, 1, "the card shows");
    assert.equal(
      h.selected[0]!.title,
      `Which art style?\n\n**Why you are asked:** ${REASON} (Other questions is set to Lead decides.)\n\nFour samples.`,
    );
    assert.equal((h.selected[0]!.opts as { decisionType?: unknown }).decisionType, "question");
    assert.match(reply, /^The user answered "Which art style\?" with: 2\./);
    assert.deepEqual(decisionsOf(h), [], "no decision entry");
  }

  // With no reason the lead decides as before, and the refusal names the way to ask.
  const refused = harness({ state: design, decisions: { all: "lead" } });
  const refusal = await refused.call("ask_user", ask);
  assert.deepEqual(refused.selected, []);
  assert.match(refusal, /^Other questions is set to Lead decides, so you decide it/);
  assert.match(
    refusal,
    /Nothing changed\. Only when the answer is the user's own to give, call ask_user again with ask_reason\.$/,
  );
  const blank = harness({ state: design, decisions: { all: "lead" } });
  await blank.call("ask_user", { ...ask, ask_reason: "  " });
  assert.deepEqual(blank.selected, [], "an empty reason asks nobody");

  // The reason is for a question that goes against the setting: it shows nowhere else.
  for (const options of [
    { state: design, decisions: { all: "ask" } },
    { state: design, decisions: { all: "lead" }, flags: { "pi-gui-workflow-lead": "wf-1" } },
  ] as Options[]) {
    const h = harness({ select: () => "1", ...options });
    await h.call("ask_user", { ...ask, ask_reason: REASON });
    assert.equal(h.selected[0]!.title, "Which art style?\n\nFour samples.");
  }

  // The reason follows the answer to the user's reply, which the card shows first.
  const replied = harness({ state: design, decisions: { all: "lead" }, select: () => "1" });
  await replied.call("ask_user", { ...ask, ask_reason: REASON });
  await replied.call("ask_user", { ...ask, ask_reason: REASON, answer_to_reply: "Noted." });
  assert.equal(
    replied.selected[1]!.title,
    `Which art style?\n\n### Answer to your reply\n\nNoted.\n\n---\n\n**Why you are asked:** ${REASON} (Other questions is set to Lead decides.)\n\nFour samples.`,
  );
});

// The monitor settle: a ready pull request, a fake `gh`, and a lead whose host answers the policy.
type Sent = {
  message: { customType?: string; content?: string };
  options?: { triggerTurn?: boolean };
};

async function monitor(options: {
  decisions: Host;
  reviewLog?: string;
  state?: Partial<TaskState>;
  /** Holds the first policy reply until `release()` is called. */
  holdFirstPolicy?: boolean;
}) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-lead-merge-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage: "monitor", taskName: "ship it", ...options.state });
  writeFileSync(
    join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "review-log.md"),
    options.reviewLog ?? "- [x] BLOCKING: fixed\n",
  );
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-lead-merge-gh-")));
  const pr = (
    state: string,
    check = { status: "COMPLETED", conclusion: "SUCCESS" },
    number = 21,
    over: Record<string, unknown> = {},
  ) =>
    JSON.stringify({
      number,
      state,
      isDraft: false,
      mergeable: "MERGEABLE",
      statusCheckRollup: [check],
      ...over,
    });
  writeReplies(bin, pr("OPEN"));
  const ghLog = join(bin, "calls.log");
  writeFileSync(join(bin, "gh"), `#!/bin/sh\necho "$1 $2" >> "${ghLog}"\n${answerScript(bin)}`);
  chmodSync(join(bin, "gh"), 0o755);

  type Handler = (event: unknown, ctx: unknown) => unknown;
  const handlers = new Map<string, Handler[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const selects: { title: string; options: string[]; opts: unknown }[] = [];
  const sent: Sent[] = [];
  const commands = new Map<string, (args: string, ctx: unknown) => Promise<unknown>>();
  let release = () => {};
  let held = options.holdFirstPolicy === true;
  let host = options.decisions;
  let mergeAnswer: string | undefined;
  const listeners = new Map<string, ((data: unknown) => void)[]>();
  const emitted: { channel: string; data: unknown }[] = [];
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      on: (channel: string, listener: (data: unknown) => void) => {
        listeners.set(channel, [...(listeners.get(channel) ?? []), listener]);
        return () => {};
      },
      emit: (channel: string, data: { reply?: (answer: Promise<unknown>) => void }) => {
        emitted.push({ channel, data });
        if (channel === "pi-gui:decision-policy" && host) {
          const { all = "ask", values = {} } = host;
          const answer = {
            values: new Proxy(
              {},
              { get: (_t, type) => (values as Record<string, string>)[String(type)] ?? all },
            ),
            workflowThread: false,
          };
          if (held) {
            held = false;
            data.reply?.(new Promise((resolve) => (release = () => resolve(answer))));
          } else data.reply?.(Promise.resolve(answer));
        }
      },
    },
    getSessionName: () => undefined,
    setSessionName: () => {},
    sendMessage: (message: Sent["message"], opts?: Sent["options"]) => {
      sent.push({ message, options: opts });
    },
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: (
      name: string,
      command: { handler: (args: string, ctx: unknown) => Promise<unknown> },
    ) => commands.set(name, command.handler),
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    isIdle: () => true,
    cwd: wt,
    hasUI: true,
    sessionManager: {
      getEntries: () => [
        {
          type: "custom",
          customType: "lifecycle-role",
          data: { kind: "role", role: "lead", task: "ship it" },
        },
      ],
      getSessionId: () => "s",
      buildSessionProjection: () => ({ messages: [] }),
    },
    ui: {
      select: (title: string, opts: string[], dialog?: unknown) => {
        selects.push({ title, options: opts, opts: dialog });
        if (!title.includes("is ready. Merge it?")) return Promise.resolve(opts[0]);
        return mergeAnswer === undefined
          ? new Promise<string | undefined>(() => {})
          : Promise.resolve(mergeAnswer);
      },
      setStatus: () => {},
    },
  };
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  const fire = async (event: string) => {
    for (const handler of handlers.get(event) ?? []) await handler({ aborted: false }, ctx);
    await new Promise((resolve) => setImmediate(resolve));
  };
  await fire("session_start");
  return {
    wt,
    selects,
    sent,
    emitted,
    settle: () => fire("agent_settled"),
    merged: (number = 21) =>
      writeReplies(bin, pr("MERGED", { status: "COMPLETED", conclusion: "SUCCESS" }, number)),
    ready: () => writeReplies(bin, pr("OPEN")),
    draft: () => writeReplies(bin, pr("OPEN", undefined, 21, { isDraft: true })),
    /** Open, not a draft, one check still running, and a conflict with the base. */
    conflictingPending: () =>
      writeReplies(
        bin,
        pr("OPEN", { status: "IN_PROGRESS", conclusion: "" }, 21, { mergeable: "CONFLICTING" }),
      ),
    checks: (status: string, conclusion: string) =>
      writeReplies(bin, pr("OPEN", { status, conclusion })),
    reviewLog: (text: string) =>
      writeFileSync(join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "review-log.md"), text),
    release: () => release(),
    setDecisions: (next: Host) => {
      host = next;
    },
    answerMergeCard: (choice: string) => {
      mergeAnswer = choice;
    },
    pushPullRequests: (links: { number: number; url: string }[]) => {
      for (const listener of listeners.get("pi-gui:pull-requests") ?? [])
        listener({ sessionId: "s", pullRequests: links });
    },
    ghCalls: () =>
      existsSync(ghLog) ? readFileSync(ghLog, "utf8").split("\n").filter(Boolean).length : 0,
    command: (name: string) => commands.get(name)!("", ctx),
    restore: () => {
      process.env.PATH = oldPath;
    },
    async call(name: string, params: unknown) {
      const result = (await tools
        .get(name)!
        .execute("c", params, new AbortController().signal, undefined, ctx)) as {
        content: { text: string }[];
      };
      return result.content.map((part) => part.text).join("\n");
    },
  };
}

const decisionsSent = (sent: Sent[]) =>
  sent.filter((m) => m.message.customType === "pi-gui.decision") as unknown as {
    message: { content: string; details: Record<string, unknown> };
  }[];
const joinsOf = (t: { emitted: { channel: string; data: unknown }[] }) =>
  t.emitted
    .filter((e) => e.channel === "pi-gui:merge-queue-join")
    .map((e) => e.data as { pr: number });
const approvals = (sent: Sent[]) => sent.filter((m) => m.message.customType === "merge-queued");

test("on Lead decides for merge an open pull request joins the merge queue before its checks pass", async () => {
  const t = await monitor({ decisions: { values: { merge: "lead" } } });
  try {
    t.conflictingPending();
    await t.settle();
    assert.deepEqual(t.selects, [], "no merge card");
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: false, by: "lead" });
    const entries = decisionsSent(t.sent);
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.message.details.type, "merge");
    assert.equal(entries[0]?.message.details.decidedBy, "lead");
    assert.equal(
      entries[0]?.message.details.what,
      "Approved PR #21 for merge by the lead's decision",
    );
    assert.match(
      String(entries[0]?.message.details.why),
      /PR #21 is open, not a draft and has no open blocking finding\. The merge queue merges it only when every required check passed on a commit that holds the latest base\./,
    );
    assert.equal(approvals(t.sent).length, 1);
    assert.equal(joinsOf(t).length, 1);
    assert.equal(joinsOf(t)[0]?.pr, 21);
    assert.ok(!approvals(t.sent)[0]?.options?.triggerTurn, "the queue wakes the lead, not this");
    await t.settle();
    assert.equal(approvals(t.sent).length, 1, "one message after the second settle");
    assert.equal(decisionsSent(t.sent).length, 1);

    t.merged();
    const reply = await t.call("set_stage", { stage: "done", summary: "Shipped." });
    assert.ok(!/approved on the merge card/.test(reply), reply);
    assert.equal(t.selects.length, 1, "the Done card shows");
    assert.equal(
      t.selects[0]?.title.split("\n")[0],
      "PR #21 merged into main by the lead's decision. Shipped. Mark ship it done?",
    );
    assert.equal((t.selects[0]?.opts as { decisionType?: string }).decisionType, "done");
  } finally {
    t.restore();
  }

  const blocked = await monitor({
    decisions: { values: { merge: "lead" } },
    reviewLog: "- [ ] BLOCKING: broken\n",
  });
  try {
    await blocked.settle();
    assert.deepEqual(blocked.selects, []);
    assert.deepEqual(decisionsSent(blocked.sent), []);
    assert.deepEqual(approvals(blocked.sent), []);
    assert.deepEqual(joinsOf(blocked), []);
  } finally {
    blocked.restore();
  }

  const draft = await monitor({ decisions: { values: { merge: "lead" } } });
  try {
    draft.draft();
    await draft.settle();
    assert.deepEqual(draft.selects, []);
    assert.deepEqual(decisionsSent(draft.sent), []);
    assert.deepEqual(joinsOf(draft), []);
    assert.equal(readState(draft.wt)?.mergeApproval, undefined);
  } finally {
    draft.restore();
  }

  const asked = await monitor({ decisions: { all: "ask" } });
  try {
    asked.conflictingPending();
    await asked.settle();
    assert.deepEqual(asked.selects, [], "Ask me: no card before the checks pass");
    assert.deepEqual(joinsOf(asked), []);
  } finally {
    asked.restore();
  }
});

test("a lead's merge approval stands in the merge queue while the pull request is not ready", async () => {
  const t = await monitor({ decisions: { values: { merge: "lead" } } });
  try {
    await t.settle();
    assert.equal(approvals(t.sent).length, 1);
    t.checks("IN_PROGRESS", "");
    await t.settle();
    t.reviewLog("- [ ] BLOCKING: broken\n");
    t.ready();
    await t.settle();
    assert.equal(
      approvals(t.sent).length,
      1,
      "the queue keeps the approval; nothing is sent again",
    );
    assert.equal(decisionsSent(t.sent).length, 1);
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: false, by: "lead" });
    assert.equal(joinsOf(t).length, 1);
  } finally {
    t.restore();
  }
});

test("a refresh that is overtaken while it reads the settings sends no merge approval", async () => {
  const t = await monitor({ decisions: { values: { merge: "lead" } }, holdFirstPolicy: true });
  try {
    const first = t.settle();
    await new Promise((resolve) => setTimeout(resolve, 300));
    t.draft();
    await t.command("lifecycle-merge-check");
    t.release();
    await first;
    assert.deepEqual(approvals(t.sent), []);
    assert.deepEqual(decisionsSent(t.sent), []);
    assert.equal(readState(t.wt)?.mergeApproval, undefined);
  } finally {
    t.restore();
  }
});

test("a Done decision is checked before the close and merge gates", async () => {
  const cases = [
    {
      name: "closing",
      state: { stage: "monitor" as const, taskName: "T" },
      params: { stage: "done", outcome: "closed", reason: "Dropped.", summary: "Dropped." },
    },
    {
      name: "merged straight from review",
      state: { stage: "review" as const, taskName: "T" },
      params: { stage: "done", summary: "Shipped." },
    },
  ];
  for (const { name, state, params } of cases) {
    const calls: string[] = [];
    const exec: Exec = (command, args, options) => {
      calls.push(`${command} ${args.join(" ")}`);
      return nodeExec(command, args, options);
    };
    const h = harness({
      state,
      ghState: "MERGED",
      decisions: { values: { done: "lead" } },
      exec,
    });
    await h.hasTool("set_stage");
    const before = JSON.stringify(h.state());
    calls.length = 0;
    const reply = await h.call("set_stage", params);
    assert.ok(reply.includes("lead_decisions.done"), `${name}: ${reply}`);
    assert.deepEqual(h.selected, [], `${name}: no card`);
    assert.deepEqual(
      calls.filter((call) => call.startsWith("gh ") || call.startsWith("git ")),
      [],
      `${name}: no gate ran`,
    );
    assert.equal(JSON.stringify(h.state()), before, `${name}: state unchanged`);
  }
});

test("a user's merge card answer replaces a saved lead approval", async () => {
  const t = await monitor({ decisions: { values: { merge: "lead" } } });
  try {
    await t.settle();
    assert.equal(approvals(t.sent).length, 1);
    assert.equal(readState(t.wt)?.mergeApproval?.by, "lead");
    t.setDecisions({ values: {} });
    t.answerMergeCard("Merge, keep open");
    await t.settle();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(t.selects.filter((s) => s.title.includes("is ready. Merge it?")).length, 1);
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: false });
    const sent = approvals(t.sent);
    assert.equal(sent.length, 2);
    assert.equal(joinsOf(t).length, 2);
    assert.ok(
      String(sent[1]?.message.content).includes(
        "The user approved merging PR #21 from the merge card",
      ),
    );
    t.merged();
    const reply = await t.call("set_stage", { stage: "done", summary: "Shipped." });
    assert.ok(reply.includes("Done was approved on the merge card"), reply);
  } finally {
    t.restore();
  }
});

/** A saved user merge approval: the merged gate decides whether it covers Done. */
async function checkSavedUserApproval() {
  const link = (number: number) => ({ number, url: `https://github.com/o/r/pull/${number}` });
  const covered = await monitor({
    decisions: { values: { done: "lead" } },
    state: { mergeApproval: { pr: 21, archive: true } },
  });
  try {
    covered.pushPullRequests([link(20)]);
    covered.merged();
    const reply = await covered.call("set_stage", { stage: "done", summary: "Shipped." });
    assert.ok(reply.includes("Done was approved on the merge card"), reply);
    assert.equal(readState(covered.wt)?.stage, "done");
    assert.deepEqual(covered.selects, []);
    assert.deepEqual(decisionsSent(covered.sent), []);
  } finally {
    covered.restore();
  }
  const stale = await monitor({
    decisions: { values: { done: "lead" } },
    state: { mergeApproval: { pr: 21, archive: true } },
  });
  try {
    stale.pushPullRequests([link(21)]);
    stale.merged(22);
    // The merged gate counts its try; everything else stays as it was.
    const withoutTries = () => {
      const { gateTries: _tries, ...rest } = readState(stale.wt) ?? ({} as TaskState);
      return JSON.stringify(rest);
    };
    const before = withoutTries();
    const reply = await stale.call("set_stage", { stage: "done", summary: "Shipped." });
    assert.ok(reply.includes("lead_decisions.done"), reply);
    assert.equal(stale.ghCalls(), 1, "only the merged gate ran");
    assert.deepEqual(stale.selects, []);
    assert.equal(withoutTries(), before);
  } finally {
    stale.restore();
  }
}

test("a lead-decided merge with Done on Lead decides sends one merge notice", async () => {
  const t = await monitor({ decisions: { values: { merge: "lead", done: "lead" } } });
  try {
    await t.settle();
    const notices = () => t.emitted.filter((e) => e.channel === "pi-gui:merge-notice");
    assert.equal(notices().length, 0);
    t.merged();
    const params = {
      stage: "done",
      summary: "Ships it.",
      lead_decisions: { done: entry({ choice: "Done, keep open" }) },
    };
    await t.call("set_stage", params);
    await t.call("set_stage", params);
    assert.deepEqual(t.selects, []);
    assert.deepEqual(
      notices().map((e) => e.data),
      [{ sessionId: "s", body: "PR #21 merged into main by the lead's decision. Ships it." }],
    );
  } finally {
    t.restore();
  }
});

test("a queued message holds back the lead's own Done decision", async () => {
  const params = {
    stage: "done",
    summary: "All done.",
    lead_decisions: { done: entry({ choice: "Done, keep open" }) },
  };
  const task = (decisions: { all: "lead"; queued: boolean }, onGate?: () => void) => {
    const gates: string[] = [];
    const h = harness({
      state: { stage: "monitor", taskName: "T" },
      ghState: "MERGED",
      decisions,
      exec: (command, args, options) => {
        if (command === "gh" && args[0] === "pr" && args[1] === "view") {
          gates.push(args.join(" "));
          onGate?.();
        }
        return nodeExec(command, args, options);
      },
    });
    return { h, gates };
  };

  const host = { all: "lead" as const, queued: true };
  const first = task(host);
  const before = JSON.stringify(first.h.state());
  const refused = await first.h.call("set_stage", params);
  assert.match(refused, /A queued message waits for you in this thread/);
  assert.deepEqual(first.gates, [], "no gate ran");
  assert.deepEqual(decisionsOf(first.h), []);
  assert.equal(JSON.stringify(first.h.state()), before);

  const lateHost = { all: "lead" as const, queued: false };
  const second = task(lateHost, () => {
    lateHost.queued = true;
  });
  const late = await second.h.call("set_stage", params);
  assert.match(late, /A queued message waits for you in this thread/);
  assert.equal(second.gates.length, 1, "the merged gate ran");
  assert.equal(second.h.state()?.stage, "monitor");
  assert.deepEqual(decisionsOf(second.h), []);

  host.queued = false;
  await first.h.call("set_stage", params);
  assert.equal(first.h.state()?.stage, "done");
});
