import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { approvedPlanPath } from "../src/amend.ts";
import { designChanges, approvedCopyDir } from "../src/design-changes.ts";
import { folderFingerprint, specFingerprint } from "../src/gates.ts";
import { readLedger } from "../src/ledger.ts";
import { checksPath, writeState, type TaskState } from "../src/state.ts";
import { splitChecks } from "./support/scenario-checks.ts";
import { goodPlan, harness, PASS, type Options } from "./support/harness.ts";

const REPLACED = "Replaced";
const scenario = (name: string, when: string, check: string) =>
  `#### Scenario: ${name}\n\n- **WHEN** ${when}\n- **THEN** it works\n- **Verified by:** \`${check}\`\n`;

const spec = (...scenarios: string[]) =>
  `## ADDED Requirements\n\n### Requirement: Greet\n\nThe system SHALL greet.\n\n${scenarios.join("\n")}`;

const PROPOSAL = "## Why\n\nGreet people.\n\n## What Changes\n\n- Greeting\n";
const SPEC_PATH = "openspec/changes/greeting/specs/greeting/spec.md";
const TASKS_PATH = "openspec/changes/greeting/tasks.md";

const specFiles = (text: string): Record<string, string> => {
  const split = splitChecks({ greeting: text });
  return { [SPEC_PATH]: split.specs.greeting!, [TASKS_PATH]: split.tasks };
};
const writeSpec = (h: { write: (rel: string, text: string) => void }, text: string) => {
  for (const [rel, content] of Object.entries(specFiles(text))) h.write(rel, content);
};

const FAIL_AMENDMENT = JSON.stringify({
  pass: false,
  failures: [{ item: "4", reason: "The scenario is outside the proposal" }],
});

/** A Spec task approved through set_stage and then moved to review. */
async function approved(
  scenarios: string[],
  options: Options & {
    answers?: boolean[];
    amendment?: string;
    onAmendmentCheck?: () => void;
  } = {},
) {
  const answers = [true, ...(options.answers ?? [])];
  const h = harness({
    ...options,
    state: { stage: "design", taskName: "Greeting", change: "greeting" },
    files: {
      "openspec/changes/greeting/proposal.md": PROPOSAL,
      ...specFiles(spec(...scenarios)),
    },
    confirm: (title, message) => {
      const next = answers.shift() ?? true;
      return options.confirm ? options.confirm(title, message) && next : next;
    },
    gate: (prompt) => {
      if (!prompt.includes("for the amendment of one change")) return PASS;
      options.onAmendmentCheck?.();
      return options.amendment ?? PASS;
    },
  });
  assert.match(await h.call("set_stage", { stage: "build" }), /Stage is now build/);
  writeState(h.root, { ...h.state()!, stage: "review" });
  return h;
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    stdio: "pipe",
    encoding: "utf8",
  }).trim();

const copyFp = (root: string) => folderFingerprint(approvedCopyDir(root, "greeting"));

test("an amendment runs only the checks of added and changed scenarios and asks with the changes", async () => {
  const calls = (log: string) => log.split("\n").filter((l) => l === "validate greeting --strict");
  const edited = spec(
    scenario("Hello on arrival", "a guest arrives", "test -f reworded"),
    scenario("Nod on entry", "a guest enters", "exit 1"),
    scenario("Wave on return", "a guest returns", "test -f added"),
  );
  const checkSeen: number[] = [];
  let tamper = false;
  const h = await approved(
    [
      scenario("Hello on arrival", "a guest arrives", "true"),
      scenario("Goodbye on leaving", "a guest leaves", "true"),
      scenario("Nod on entry", "a guest enters", "exit 1"),
    ],
    {
      answers: [false, true],
      onAmendmentCheck: () => {
        checkSeen.push(calls(h.openspecCalls()).length);
        if (tamper)
          writeFileSync(
            join(approvedCopyDir(h.root, "greeting"), "specs/greeting/spec.md"),
            edited,
          );
      },
    },
  );
  const reason = "The greeting changed after review";
  const before = h.state()!;
  const copyBefore = copyFp(h.root);
  writeSpec(h, edited);
  const expected = designChanges(h.root, "greeting", reason)!.tab;
  const askedBefore = h.asked.length;
  const validatedFirst = calls(h.openspecCalls()).length;
  const promptsFirst = h.prompts.length;
  const first = await h.call("amend_contract", { reason });
  assert.equal(calls(h.openspecCalls()).length - validatedFirst, 1);
  assert.equal(h.prompts.length - promptsFirst, 1);
  assert.deepEqual(checkSeen, [validatedFirst + 1]);
  assert.match(first, /test -f reworded/);
  assert.match(first, /test -f added/);
  assert.equal(h.asked.length, askedBefore);
  assert.doesNotMatch(first, /Nod on entry/);
  assert.deepEqual(h.state(), before);
  assert.equal(copyFp(h.root), copyBefore);

  h.write("reworded", "");
  h.write("added", "");
  git(h.root, "add", "-A");
  git(h.root, "commit", "-q", "-m", "amend");
  const validated = calls(h.openspecCalls()).length;
  const declined = await h.call("amend_contract", { reason });
  assert.doesNotMatch(declined, /Nod on entry/);
  assert.match(declined, /did not approve/);
  assert.deepEqual(h.state(), before);
  assert.equal(copyFp(h.root), copyBefore);
  tamper = true;
  const confirmed = await h.call("amend_contract", { reason });
  assert.doesNotMatch(confirmed, /Nod on entry/);

  const cards = h.asked.slice(askedBefore);
  assert.equal(cards.length, 2);
  for (const card of cards) {
    assert.equal(card.title, "Approve design: Greeting (changed since approval)");
    assert.deepEqual((card.options as { tabs: unknown }).tabs, [expected]);
    assert.equal(card.message, expected.markdown);
    assert.ok(card.message.startsWith(`**Why it changes**\n\n${reason}`));
    assert.match(card.message, /^\s*-- \*\*Check:\*\* `true`/m);
    assert.match(card.message, /^\s*\+- \*\*Check:\*\* `test -f reworded`/m);
    assert.match(card.message, /Added scenario: Wave on return/);
    assert.match(card.message, /Removed scenario: Goodbye on leaving/);
    assert.doesNotMatch(card.message, /Nod on entry/);
    assert.doesNotMatch(card.message, /Acceptance criteria/);
  }
  assert.equal(calls(h.openspecCalls()).length - validated, 2);

  const after = h.state()!;
  assert.equal(after.stage, "review");
  assert.equal(after.approvedSpec, specFingerprint(h.root, "greeting"));
  assert.notEqual(after.approvedSpec, before.approvedSpec);
  assert.equal(copyFp(h.root), after.approvedSpec);
  const tree = git(h.root, "rev-parse", "HEAD^{tree}");
  const ledger = readLedger(h.root);
  assert.ok(
    ledger.some((r) => r.command === "test -f reworded" && r.exitCode === 0 && r.tree === tree),
  );
  assert.ok(
    ledger.some((r) => r.command === "test -f added" && r.exitCode === 0 && r.tree === tree),
  );
  assert.ok(!ledger.some((r) => r.command === "exit 1"));
});

test("a spec edited while the amendment card is open is not approved", async () => {
  const h = await approved([scenario("Hello on arrival", "a guest arrives", "true")], {
    confirm: (title) => {
      if (title.includes("changed since approval"))
        h.write(SPEC_PATH, readFileSync(join(h.root, SPEC_PATH), "utf8").replace("works", "fails"));
      return true;
    },
  });
  const before = h.state()!;
  const copyBefore = copyFp(h.root);
  writeSpec(
    h,
    spec(scenario("Hello on arrival", "a guest arrives", "true")).replace(
      "a guest arrives",
      "a guest comes",
    ),
  );
  git(h.root, "add", "-A");
  git(h.root, "commit", "-q", "-m", "reword");
  const reply = await h.call("amend_contract", { reason: "Reworded" });
  assert.match(reply, /specs changed while the card was open/);
  assert.deepEqual(h.state(), before);
  assert.equal(copyFp(h.root), copyBefore);
});

test("a failed amendment check shows no card and gives the lead its findings", async () => {
  const h = await approved([scenario("Hello on arrival", "a guest arrives", "true")], {
    amendment: FAIL_AMENDMENT,
  });
  const before = h.state()!;
  writeSpec(
    h,
    spec(
      scenario("Hello on arrival", "a guest arrives", "true"),
      scenario("Wave on return", "a guest returns", "touch ran.txt"),
    ),
  );
  const reply = await h.call("amend_contract", { reason: "Add waving" });
  assert.match(reply, /The scenario is outside the proposal/);
  assert.equal(h.asked.length, 1);
  assert.ok(
    !existsSync(checksPath(h.root)) ||
      !readFileSync(checksPath(h.root), "utf8").includes("touch ran.txt"),
  );
  assert.ok(!existsSync(join(h.root, "ran.txt")));
  assert.deepEqual(h.state(), before);
  const prompt = h.prompts.at(-1)!;
  assert.ok(prompt.includes("Greet people."));
  assert.ok(prompt.includes("Hello on arrival"));
  assert.ok(prompt.includes("approved/tasks.md"));
  assert.ok(prompt.includes("- Hello on arrival: `true`"));
  assert.ok(prompt.includes("Wave on return"));
  assert.ok(prompt.includes("serves something proposal.md says will change"));
  assert.ok(prompt.includes("with a weaker check"));
});

test("an amendment is refused for another role, another stage, or a missing or edited approved copy", async () => {
  const scenarios = [scenario("Hello on arrival", "a guest arrives", "true")];
  const designer = harness({
    role: "designer",
    state: { stage: "review", taskName: "Greeting", change: "greeting", approvedSpec: "x" },
  });
  const designerBefore = designer.state();
  assert.match(await designer.call("amend_contract", { reason: "r" }), /lead/i);
  assert.deepEqual(designer.state(), designerBefore);
  assert.equal(designer.asked.length, 0);
  assert.equal(designer.prompts.length, 0);

  const h = await approved(scenarios);
  writeSpec(h, spec(...scenarios, scenario("Wave on return", "a guest returns", "true")));
  const asked = h.asked.length;
  const prompts = h.prompts.length;
  const expectUnchanged = (state: TaskState | undefined) => {
    assert.deepEqual(h.state(), state);
    assert.equal(h.asked.length, asked);
    assert.equal(h.prompts.length, prompts);
  };

  writeState(h.root, { ...h.state()!, stage: "pr" });
  const atPr = h.state();
  assert.match(await h.call("amend_contract", { reason: "r" }), /review/);
  expectUnchanged(atPr);

  writeState(h.root, { ...h.state()!, stage: "review" });
  const atReview = h.state();
  const copy = approvedCopyDir(h.root, "greeting");
  const saved = mkdtempSync(join(tmpdir(), "amend-copy-"));
  cpSync(copy, join(saved, "greeting"), { recursive: true });
  rmSync(copy, { recursive: true });
  const missing = await h.call("amend_contract", { reason: "r" });
  for (const word of ["set_stage", "design", "reason"]) assert.match(missing, new RegExp(word));
  expectUnchanged(atReview);

  cpSync(join(saved, "greeting"), copy, { recursive: true });
  const copySpec = join(copy, "specs/greeting/spec.md");
  writeFileSync(copySpec, readFileSync(copySpec, "utf8").replace("greet", "wave"));
  const edited = await h.call("amend_contract", { reason: "r" });
  for (const word of ["set_stage", "design", "reason"]) assert.match(edited, new RegExp(word));
  expectUnchanged(atReview);
});

test("a Plan task amendment shows only the plan diff", async () => {
  const answers = [true, false, true];
  let refuse = true;
  const h = harness({
    state: { stage: "design", taskName: "Fix flaky tests", kind: "plan" },
    plan: goodPlan(),
    confirm: () => {
      if (refuse) {
        refuse = false;
        writeState(h.root, { ...h.state()!, stage: "build" });
        return true;
      }
      return answers.shift() ?? true;
    },
  });
  assert.match(
    await h.call("set_stage", { stage: "build" }),
    /The task changed while this call was running/,
  );
  assert.ok(!existsSync(approvedPlanPath(h.root)));
  writeState(h.root, { ...h.state()!, stage: "design" });
  assert.match(await h.call("set_stage", { stage: "build" }), /Stage is now build/);
  writeState(h.root, { ...h.state()!, stage: "review" });
  const planFile = join(h.root, ".pi-gui/bundled-plugins/lifecycle/plan.md");
  writeFileSync(
    planFile,
    `${readFileSync(planFile, "utf8").replace("Parallelise the slow files.", "Split the slow files into shards.")}\n## Review fix round 1\n\n- [ ] RF1.1 Fix the retry.\n`,
  );
  const prompts = h.prompts.length;
  const declined = await h.call("amend_contract", { reason: "Shard the files" });
  assert.match(declined, /did not approve/);
  assert.equal(h.state()!.stage, "review");
  await h.call("amend_contract", { reason: "Shard the files" });
  const again = await h.call("amend_contract", { reason: "Shard the files" });
  assert.match(again, /nothing to amend/i);

  assert.equal(h.asked.length, 4);
  for (const card of h.asked.slice(2)) {
    assert.equal(card.title, "Approve plan change: Fix flaky tests?");
    assert.ok(card.message.includes("Shard the files"));
    assert.ok(card.message.includes("-Parallelise the slow files."));
    assert.ok(card.message.includes("+Split the slow files into shards."));
    assert.ok(!card.message.includes("The unit suite takes too long."));
    assert.ok(!card.message.includes("Review fix round"));
  }
  assert.equal(h.prompts.length, prompts);
  assert.equal(h.state()!.stage, "review");
});

test("an amendment that changes only the review bar shows its diff and records it", async () => {
  const h = await approved([scenario("Hello on arrival", "a guest arrives", "true")]);
  assert.equal(copyFp(h.root), h.state()!.approvedSpec);
  h.write("openspec/changes/greeting/design.md", "## Review bar\n\nLogic and rendering.\n");
  const reply = await h.call("amend_contract", { reason: "The bar now covers rendering" });
  assert.doesNotMatch(reply, /nothing to amend/);
  const card = h.asked.at(-1)!;
  const lines = card.message.split("\n");
  assert.ok(card.message.includes("Review bar"));
  assert.ok(lines.some((l) => l.startsWith("-") && l.includes("Logic only.")));
  assert.ok(lines.some((l) => l.startsWith("+") && l.includes("Logic and rendering.")));
  const tab = (card.options as { tabs: { outline: { groups: { title: string }[] } }[] }).tabs[0]!;
  assert.ok(tab.outline.groups.some((g) => g.title === "Review bar"));
  assert.equal(h.state()!.approvedSpec, specFingerprint(h.root, "greeting"));
  assert.equal(copyFp(h.root), h.state()!.approvedSpec);
  assert.equal(h.state()!.stage, "review");
});

test("a Plan task amendment card carries the plan change as a Changes tab", async () => {
  const h = harness({
    state: { stage: "design", taskName: "Fix flaky tests", kind: "plan" },
    plan: goodPlan(),
  });
  assert.match(await h.call("set_stage", { stage: "build" }), /Stage is now build/);
  writeState(h.root, { ...h.state()!, stage: "review" });
  const planFile = join(h.root, ".pi-gui/bundled-plugins/lifecycle/plan.md");
  writeFileSync(
    planFile,
    `${readFileSync(planFile, "utf8").replace("Parallelise the slow files.", "Split the slow files into shards.")}\n## Review fix round 1\n\n- [ ] RF1.1 Fix the retry.\n`,
  );
  await h.call("amend_contract", { reason: "Shard the files" });
  const card = h.asked.at(-1)!;
  type Group = {
    title: string;
    markdown: string;
    change?: { before: string; after: string };
    items: unknown[];
  };
  const tabs = (
    card.options as { tabs: { label: string; markdown: string; outline: { groups: Group[] } }[] }
  ).tabs;
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0]!.label, "Changes");
  assert.equal(tabs[0]!.markdown, card.message);
  const [why, plan] = tabs[0]!.outline.groups;
  assert.equal(tabs[0]!.outline.groups.length, 2);
  assert.equal(why!.title, "Why it changes");
  assert.equal(why!.markdown, "Shard the files");
  assert.deepEqual(why!.items, []);
  assert.equal(plan!.title, "Plan");
  assert.deepEqual(plan!.items, []);
  assert.match(plan!.markdown, /^`{3,}diff\n/);
  assert.ok(plan!.markdown.split("\n").includes("-Parallelise the slow files."));
  assert.ok(plan!.markdown.split("\n").includes("+Split the slow files into shards."));
  assert.equal(plan!.change!.before, goodPlan());
  assert.equal(
    plan!.change!.after,
    goodPlan().replace("Parallelise the slow files.", "Split the slow files into shards."),
  );
});
