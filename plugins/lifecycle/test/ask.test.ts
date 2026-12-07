import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { planPath } from "../src/state.ts";
import {
  answerText,
  askError,
  codeSpan,
  designSummary,
  designTabs,
  mayAskUser,
  planSummary,
  planTabs,
  questionTitle,
} from "../src/ask.ts";

function change(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "lifecycle-ask-"));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

test("a question needs text, context and two to four distinct options", () => {
  const why = "Two ways to load models.";
  assert.equal(askError("Which way?", why, ["Lazy picker", "Add everything"]), undefined);
  assert.match(askError("  ", why, ["A", "B"]) ?? "", /question/);
  assert.match(askError("Which way?", " ", ["A", "B"]) ?? "", /context/);
  assert.match(askError("Which way?", undefined, ["A", "B"]) ?? "", /context/);
  assert.match(askError("Which way?", why, ["Only one"]) ?? "", /2 to 4/);
  assert.match(askError("Which way?", why, ["A", "B", "C", "D", "E"]) ?? "", /2 to 4/);
  assert.match(askError("Which way?", why, ["A", " a "]) ?? "", /different/);
  assert.match(askError("Which way?", why, ["A", "  "]) ?? "", /empty/);
  assert.match(askError("Which way?", why, "A, B") ?? "", /2 to 4/);
});

test("the question is one line and the context follows it", () => {
  assert.equal(
    questionTitle(
      "  Which task\nshould   this thread pick up? ",
      "\n## Found\n\n- TASK-88: warn on unpushed work\n",
    ),
    "Which task should this thread pick up?\n\n## Found\n\n- TASK-88: warn on unpushed work",
  );
});

test("a chosen option is reported back in the user's name", () => {
  assert.equal(
    answerText("Which way?", "Lazy picker"),
    'The user answered "Which way?" with: Lazy picker',
  );
});

test("a closed question tells the agent to act on the user's own reply or wait", () => {
  const text = answerText("Which way?", undefined);
  assert.match(text, /without picking an option/);
  assert.match(text, /reply .* follows/);
  assert.match(text, /end your turn/);
  assert.match(text, /Do not ask the same question again/);
});

test("the approval summary shows what changes and every scenario with its check", () => {
  const dir = change({
    "proposal.md": `## Why

Threads started in the main folder change it directly.

## What Changes

- New threads start in a worktree by default.
- The choice is remembered per project.

## Impact

None.
`,
    "specs/new-thread/spec.md": `## ADDED Requirements

### Requirement: Worktree by default
The system SHALL preselect Worktree.

#### Scenario: First thread in a project
- **WHEN** the New thread screen opens
- **THEN** Worktree is selected
- **Verified by:** \`pnpm test:unit new-thread\`

#### Scenario: Remembered choice
- **WHEN** the user picked Local last time
- **THEN** Local is selected
- **Verified by:** \`pnpm test:unit remembered\`
`,
  });

  const summary = designSummary(dir, "default-to-worktree");
  assert.match(summary, /New threads start in a worktree by default\./);
  assert.match(summary, /The choice is remembered per project\./);
  assert.doesNotMatch(summary, /Threads started in the main folder/);
  assert.match(summary, /\*\*Worktree by default\*\*/);
  assert.match(summary, /- First thread in a project\s+`pnpm test:unit new-thread`/);
  assert.match(summary, /- Remembered choice\s+`pnpm test:unit remembered`/);
  assert.match(summary, /openspec\/changes\/default-to-worktree\//);
  assert.match(summary, /2 scenarios/);
});

test("a change without a proposal still lists its scenarios, and a long proposal is cut", () => {
  const spec = `## ADDED Requirements

### Requirement: Greeting
The system SHALL greet.

#### Scenario: Known user
- **WHEN** Ann opens the app
- **THEN** it says hello
- **Verified by:** \`node --test greeting\`
`;
  const bare = designSummary(change({ "specs/greeting/spec.md": spec }), "greeting");
  assert.match(bare, /- Known user\s+`node --test greeting`/);
  assert.match(bare, /1 scenario\b/);

  const long = designSummary(
    change({
      "proposal.md": `## What Changes\n\n${"A very long sentence about the change. ".repeat(80)}\n`,
      "specs/greeting/spec.md": spec,
    }),
    "greeting",
  );
  assert.match(long, /\.\.\. \(more in proposal\.md\)/);
  assert.ok(long.length < 2400, `summary is ${long.length} characters`);
});

test("a proposal cut inside a code block does not swallow the rest of the summary", () => {
  const fenced = `## What Changes\n\n${"Some text about the change. ".repeat(30)}\n\n\`\`\`ts\n${"const value = 1;\n".repeat(40)}\`\`\`\n`;
  const summary = designSummary(
    change({
      "proposal.md": fenced,
      "specs/greeting/spec.md": `## ADDED Requirements

### Requirement: Greeting
The system SHALL greet.

#### Scenario: Known user
- **WHEN** Ann opens the app
- **THEN** it says hello
- **Verified by:** \`node --test greeting\`
`,
    }),
    "greeting",
  );
  const beforeCriteria = summary.slice(0, summary.indexOf("**Acceptance criteria**"));
  assert.equal((beforeCriteria.match(/```/g) ?? []).length % 2, 0, "code fences are balanced");
  assert.match(summary, /\(more in proposal\.md\)/);
});

function spec(...scenarios: string[]): string {
  return `## ADDED Requirements

### Requirement: Greeting
The system SHALL greet.
${scenarios
  .map(
    (name) => `
#### Scenario: ${name}
- **WHEN** Ann opens the app
- **THEN** it says hello
- **Verified by:** \`node --test ${name}\`
`,
  )
  .join("")}`;
}

test("the approval tabs are the proposal, the specs under their capability and the design", () => {
  const proposal = `## Why\n\nBecause.\n\n## What Changes\n\n- Greets.\n\n## Impact\n\nNone.\n`;
  const design = `## Decisions\n\n- Say hello.\n`;
  const greeting = spec("known", "unknown");
  const farewell = spec("leaving");
  const tabs = designTabs(
    change({
      "proposal.md": proposal,
      "design.md": design,
      "specs/greeting/spec.md": greeting,
      "specs/farewell/spec.md": farewell,
    }),
  );
  assert.deepEqual(
    tabs.map((tab) => tab.label),
    ["Proposal", "Specs (3 scenarios)", "Design"],
  );
  assert.equal(tabs[0]?.markdown, proposal);
  assert.equal(tabs[2]?.markdown, design);
  assert.equal(
    tabs[1]?.markdown,
    `# farewell\n\n${farewell.trimEnd()}\n\n# greeting\n\n${greeting.trimEnd()}`,
  );
});

test("a change without a design has no Design tab", () => {
  const tabs = designTabs(
    change({ "proposal.md": "## Why\n\nBecause.\n", "specs/greeting/spec.md": spec("known") }),
  );
  assert.deepEqual(
    tabs.map((tab) => tab.label),
    ["Proposal", "Specs (1 scenario)"],
  );
});

test("a change without a proposal opens on its specs", () => {
  const tabs = designTabs(
    change({ "design.md": "## Decisions\n", "specs/greeting/spec.md": spec("known", "unknown") }),
  );
  assert.deepEqual(
    tabs.map((tab) => tab.label),
    ["Specs (2 scenarios)", "Design"],
  );
});

test("a blank proposal or design gets no tab", () => {
  const tabs = designTabs(
    change({
      "proposal.md": "",
      "design.md": "  \n\n\t\n",
      "specs/greeting/spec.md": spec("known"),
    }),
  );
  assert.deepEqual(
    tabs.map((tab) => tab.label),
    ["Specs (1 scenario)"],
  );
});

test("a long proposal is whole in its tab and cut in the summary", () => {
  const proposal = `## What Changes\n\n${"A very long sentence about the change. ".repeat(80)}\n`;
  const dir = change({ "proposal.md": proposal, "specs/greeting/spec.md": spec("known") });
  assert.equal(designTabs(dir)[0]?.markdown, proposal);
  assert.match(designSummary(dir, "greeting"), /\.\.\. \(more in proposal\.md\)/);
});

test("a check that contains a backtick is still shown as code", () => {
  assert.equal(codeSpan("node --test greeting"), "`node --test greeting`");
  assert.equal(codeSpan("echo `date`"), "`` echo `date` ``");
});

test("only leads and ordinary threads may ask the user", () => {
  assert.equal(mayAskUser(true, { kind: "role", role: "lead" }), true);
  assert.equal(mayAskUser(false, { kind: "none" }), true);
  assert.equal(mayAskUser(false, { kind: "role", role: "implementer" }), true);
  assert.equal(mayAskUser(true, { kind: "role", role: "implementer" }), false);
  assert.equal(mayAskUser(true, { kind: "role", role: "reviewer" }), false);
  assert.equal(mayAskUser(true, { kind: "blocked", error: "bad brief" }), false);
});

test("the plan approval shows the goal and every check, with the whole plan as its tab", () => {
  const root = mkdtempSync(join(tmpdir(), "lifecycle-ask-plan-"));
  mkdirSync(join(planPath(root), ".."), { recursive: true });
  const text = `## Goal

Make the suite fast.

## Steps

1. Split the slow file.

## Checks

- **Verified by:** \`pnpm test:unit\`
- **Verified by:** \`pnpm lint\`
`;
  writeFileSync(planPath(root), text);
  const summary = planSummary(root);
  assert.match(summary, /Make the suite fast\./);
  assert.match(summary, /`pnpm test:unit`/);
  assert.match(summary, /`pnpm lint`/);
  assert.ok(summary.includes(`\`${relative(root, planPath(root))}\``));
  assert.doesNotMatch(summary, /Split the slow file/);
  assert.deepEqual(planTabs(root), [{ label: "Plan", markdown: text }]);
});
