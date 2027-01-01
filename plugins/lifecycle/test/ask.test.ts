import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { splitChecks } from "./support/scenario-checks.ts";
import {
  ANSWER_FIRST_RULE,
  answerText,
  askError,
  codeSpan,
  designSummary,
  designTabs,
  mayAskUser,
  questionTitle,
  specOutline,
} from "../src/ask.ts";

function change(files: Record<string, string>, split = true): string {
  const dir = mkdtempSync(join(tmpdir(), "lifecycle-ask-"));
  if (split) {
    const caps = Object.fromEntries(
      Object.entries(files)
        .filter(([rel]) => /^specs\/.+\/spec\.md$/.test(rel))
        .map(([rel, text]) => [rel.slice(6, -8), text]),
    );
    const moved = splitChecks(caps);
    files = { ...files };
    for (const [cap, text] of Object.entries(moved.specs)) files[`specs/${cap}/spec.md`] = text;
    if (moved.tasks) files["tasks.md"] = moved.tasks;
  }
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
    `The user answered "Which way?" with: Lazy picker. ${ANSWER_FIRST_RULE}`,
  );
});

test("the text after a reply tells the agent to answer it before asking again", () => {
  assert.ok(answerText("Which way?", "Lazy picker").includes(ANSWER_FIRST_RULE));
  assert.ok(answerText("Which way?", undefined).includes(ANSWER_FIRST_RULE));
  for (const form of [answerText("Which way?", "Lazy picker"), answerText("Which way?", undefined)])
    for (const part of [
      /Answer what they said first/,
      /plain text/,
      /answer_to_reply/,
      /before you put the next decision/,
    ])
      assert.match(form, part);
  assert.ok(!answerText("Which way?", "x", "workflow").includes("answer_to_reply"));
  assert.ok(!answerText("Which way?", undefined, "workflow").includes("answer_to_reply"));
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

test("the approval summary shows the review bar between what changes and the acceptance criteria", () => {
  const dir = change({
    "proposal.md": "## Why\n\nx\n\n## What Changes\n\n- Greets people.\n",
    "specs/a/spec.md": spec("Hello"),
    "design.md":
      "## Review bar\n\nLogic and state only. Rendering is not verified.\n\n## Decisions\n\nUse a map.\n",
  });
  const s = designSummary(dir, "c");
  assert.ok(s.includes("**Review bar**\n\nLogic and state only. Rendering is not verified."));
  const what = s.indexOf("**What changes**\n\n- Greets people.");
  const bar = s.indexOf("**Review bar**");
  const criteria = s.indexOf("**Acceptance criteria**");
  assert.ok(what !== -1, "the summary has no What changes text");
  assert.ok(what < bar && bar < criteria);
  assert.ok(!s.includes("Use a map."));
});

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
    `# farewell\n\n${splitChecks({ f: farewell }).specs.f!.trimEnd()}\n\n# greeting\n\n${splitChecks({ g: greeting }).specs.g!.trimEnd()}`,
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

test("the Specs tab outlines each capability's requirements and scenarios without the spec headings", () => {
  const farewellSpec = [
    "# Spec Delta",
    "",
    "## Purpose",
    "",
    "Says goodbye.",
    "",
    "## ADDED Requirements",
    "",
    "### Requirement: Wave goodbye",
    "",
    "The system SHALL wave.",
    "",
    "#### Scenario: Leaving",
    "",
    "- **WHEN** the user leaves",
    "- **THEN** it waves",
    "- **Verified by:** `true`",
    "",
    "#### Scenario: Staying",
    "",
    "- **WHEN** the user stays",
    "- **THEN** it does not wave",
    "- **Verified by:** `true`",
    "",
    "## MODIFIED Requirements",
    "",
    "### Requirement: Say goodbye",
    "",
    "The system SHALL say goodbye.",
    "",
    "#### Scenario: Politely",
    "",
    "- **WHEN** asked",
    "- **THEN** it says bye",
    "- **Verified by:** `true`",
    "",
  ].join("\n");
  const greetingSpec = [
    "## REMOVED Requirements",
    "",
    "### Requirement: Old greeting",
    "",
    "**Reason**: unused",
    "**Migration**: none",
    "",
    "## RENAMED Requirements",
    "",
    "- FROM: `### Requirement: Old greeting`",
    "- TO: `### Requirement: New greeting`",
    "",
  ].join("\n");
  const dir = change(
    {
      "specs/farewell/spec.md": farewellSpec,
      "specs/greeting/spec.md": greetingSpec,
    },
    false,
  );
  const specs = designTabs(dir).find((tab) => tab.label.startsWith("Specs"));
  assert.ok(specs?.outline);
  assert.equal(
    specs.markdown,
    `# farewell\n\n${farewellSpec.trimEnd()}\n\n# greeting\n\n${greetingSpec.trimEnd()}`,
  );
  const { groups, detailNoun } = specs.outline;
  assert.deepEqual(detailNoun, { one: "scenario", other: "scenarios" });
  assert.deepEqual(
    groups.map((g) => g.title),
    ["farewell", "greeting"],
  );
  const [farewell, greeting] = groups;
  assert.equal(farewell!.markdown, "Says goodbye.");
  assert.deepEqual(
    farewell!.items.map((i) => [i.title, i.badge]),
    [
      ["Wave goodbye", undefined],
      ["Say goodbye", "Modified"],
    ],
  );
  assert.equal(farewell!.items[0]!.markdown, "The system SHALL wave.");
  assert.deepEqual(farewell!.items[0]!.details, [
    {
      title: "Leaving",
      markdown: "- **WHEN** the user leaves\n- **THEN** it waves\n- **Verified by:** `true`",
    },
    {
      title: "Staying",
      markdown: "- **WHEN** the user stays\n- **THEN** it does not wave\n- **Verified by:** `true`",
    },
  ]);
  assert.equal(greeting!.items[0]!.badge, "Removed");
  assert.equal(
    greeting!.markdown,
    "## RENAMED Requirements\n\n- FROM: `### Requirement: Old greeting`\n- TO: `### Requirement: New greeting`",
  );
  const all = JSON.stringify(specs.outline);
  assert.doesNotMatch(
    all,
    /Spec Delta|## Purpose|## (ADDED|MODIFIED|REMOVED) Requirements|"(Requirement|Scenario):/,
  );
  assert.doesNotMatch(all, /"title":"(Requirement|Scenario):/);
});

test("a heading inside an indented code fence stays in the group text", () => {
  const dir = change({
    "specs/example/spec.md": [
      "# Spec Delta",
      "",
      "## Purpose",
      "",
      "Shows a Markdown example:",
      "",
      "   ```markdown",
      "## Purpose",
      "   ```",
      "",
      "## ADDED Requirements",
      "",
      "### Requirement: Real requirement",
      "",
      "The system SHALL work.",
      "",
      "#### Scenario: Real scenario",
      "",
      "- **WHEN** asked",
      "- **THEN** it works",
      "- **Verified by:** `true`",
      "",
    ].join("\n"),
  });
  const { groups } = specOutline(dir);
  assert.equal(
    groups[0]!.markdown,
    ["Shows a Markdown example:", "", "   ```markdown", "## Purpose", "   ```"].join("\n"),
  );
  assert.deepEqual(
    groups[0]!.items.map((i) => i.title),
    ["Real requirement"],
  );
});

test("a fence closes only on a marker of the same kind and length", () => {
  const examples = [
    ["````markdown", "   ```markdown", "## Purpose", "   ```", "````"],
    ["```", "``` x", "## Purpose", "```"],
  ];
  for (const example of examples) {
    const dir = change({
      "specs/example/spec.md": [
        "# Spec Delta",
        "",
        "## Purpose",
        "",
        "Shows:",
        "",
        ...example,
        "",
        "## ADDED Requirements",
        "",
        "### Requirement: Real",
        "",
        "The system SHALL work.",
        "",
      ].join("\n"),
    });
    const { groups } = specOutline(dir);
    assert.equal(groups[0]!.markdown, `Shows:\n\n${example.join("\n")}`);
    assert.deepEqual(
      groups[0]!.items.map((item) => item.title),
      ["Real"],
    );
  }
});

test("a CRLF spec keeps headings inside fences and has no carriage returns in the outline", () => {
  const crlfSpec = [
    "# Spec Delta",
    "",
    "## Purpose",
    "",
    "Shows a Markdown example:",
    "",
    "   ```markdown",
    "## Purpose",
    "   ```",
    "",
    "## MODIFIED Requirements",
    "",
    "### Requirement: Real requirement",
    "",
    "The system SHALL work.",
    "",
    "#### Scenario: Real scenario",
    "",
    "- **WHEN** asked",
    "- **THEN** it works",
    "",
  ].join("\r\n");
  const dir = change({ "specs/example/spec.md": crlfSpec });
  const outline = specOutline(dir);
  assert.equal(
    outline.groups[0]!.markdown,
    ["Shows a Markdown example:", "", "   ```markdown", "## Purpose", "   ```"].join("\n"),
  );
  assert.deepEqual(outline.groups[0]!.items, [
    {
      title: "Real requirement",
      badge: "Modified",
      markdown: "The system SHALL work.",
      details: [{ title: "Real scenario", markdown: "- **WHEN** asked\n- **THEN** it works" }],
    },
  ]);
  assert.ok(!JSON.stringify(outline).includes("\\r"));
  const specs = designTabs(dir).find((tab) => tab.label.startsWith("Specs"));
  assert.equal(specs?.markdown, `# example\n\n${crlfSpec.trimEnd()}`);
});

test("a helper thread may not ask the user", () => {
  assert.equal(mayAskUser(true, { kind: "helper" }), false);
});

test("the approval request shows each scenario with the command tasks.md maps to it", () => {
  const dir = change(
    {
      "specs/greeting/spec.md": `## ADDED Requirements

### Requirement: Greet
The system SHALL greet.

#### Scenario: Hello
- **WHEN** Ann opens the app
- **THEN** it says hello
- **Verified by:** \`node --test old\`

#### Scenario: Bye
- **WHEN** Ann leaves
- **THEN** it says bye
`,
      "tasks.md":
        "## Scenario checks\n\n### greeting\n\n#### Greet\n\n- Hello: `node --test hello`\n- Bye: `node --test bye`\n",
    },
    false,
  );
  const summary = designSummary(dir, "c");
  assert.ok(summary.includes("- Hello  \n  `node --test hello`"));
  assert.ok(summary.includes("- Bye  \n  `node --test bye`"));
  assert.ok(!summary.includes("node --test old"));
  const details = specOutline(dir).groups[0]!.items[0]!.details;
  assert.equal(details[0]!.markdown.split("\n").at(-1), "- **Check:** `node --test hello`");
  assert.equal(details[1]!.markdown.split("\n").at(-1), "- **Check:** `node --test bye`");
});

test("the approval summary shows the checks total and no expensive section when no check is expensive", () => {
  const scenario = (name: string, command: string, takes: string) =>
    `#### Scenario: ${name}\n- **WHEN** x\n- **THEN** y\n- **Verified by:** \`${command}\`\n- **Takes:** ${takes}\n`;
  const spec = `## ADDED Requirements\n\n### Requirement: A\nThe system SHALL a.\n\n${scenario("one", "node a.mjs", "about 20 s")}\n${scenario("two", "node a.mjs", "about 80 s")}\n${scenario("three", "xcodebuild test -scheme App", "about 2 min")}\n${scenario("four", "node b.mjs", "about 1 h")}`;
  const summary = designSummary(change({ "specs/a/spec.md": spec }), "c1");
  assert.ok(summary.includes("**Checks:** 3 checks, about 63 minutes for one pass."));
  assert.ok(!summary.includes("Expensive checks"));
});

test("the approval summary says that a change has no specs and why", () => {
  const dir = change({
    ".openspec.yaml": "schema: spec-driven\nskip_specs: true\n",
    "proposal.md": "## What Changes\n\n- README\n\n## No specs\n\nOnly the README changes.\n",
  });
  const summary = designSummary(dir, "readme");
  assert.ok(
    summary.startsWith(
      "**Checks:** none. This change has no specs.\n\n**No specs**\n\nOnly the README changes.",
    ),
  );
  assert.doesNotMatch(summary, /Acceptance criteria/);
});
