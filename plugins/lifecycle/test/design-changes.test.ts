import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { amendmentChanges } from "../src/amend.ts";
import { designSummary } from "../src/ask.ts";
import {
  approvedCopyDir,
  changesMarkdown,
  designChanges,
  specChanges,
  snapshotChange,
} from "../src/design-changes.ts";
import { changeDir } from "../src/gates.ts";

interface Req {
  name: string;
  text: string;
  scenarios?: [string, string][];
}

function specText(reqs: Req[]): string {
  const out = ["## ADDED Requirements", ""];
  for (const req of reqs) {
    out.push(`### Requirement: ${req.name}`, "", req.text, "");
    for (const [name, then] of req.scenarios ?? []) {
      out.push(
        `#### Scenario: ${name}`,
        "",
        "- **WHEN** Ann opens the app",
        `- **THEN** ${then}`,
        "- **Verified by:** `node --test greeting`",
        "",
      );
    }
  }
  return out.join("\n");
}

function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function tmp(): string {
  return mkdtempSync(join(tmpdir(), "design-changes-"));
}

test("the changes mark requirements and scenarios as added, removed or changed", () => {
  const base = tmp();
  const approved = join(base, "approved");
  const current = join(base, "current");
  put(
    join(approved, "specs", "greeting", "spec.md"),
    specText([
      { name: "Hello", text: "The system SHALL say hello." },
      { name: "Spaces", text: "The system SHALL keep\nits words." },
      { name: "Wording", text: "The system SHALL greet." },
      {
        name: "Cases",
        text: "The system SHALL handle cases.",
        scenarios: [
          ["Kept", "it says hello"],
          ["Edited", "it says hello"],
          ["Gone", "it says bye"],
        ],
      },
      { name: "Old", text: "The system SHALL be old.", scenarios: [["Ancient", "it is old"]] },
    ]),
  );
  put(
    join(current, "specs", "greeting", "spec.md"),
    specText([
      { name: "Hello", text: "The system SHALL say hello." },
      { name: "Spaces", text: "The  system SHALL   keep its\nwords." },
      { name: "Wording", text: "The system SHALL greet warmly." },
      {
        name: "Cases",
        text: "The system SHALL handle cases.",
        scenarios: [
          ["Kept", "it says hello"],
          ["New", "it says hi"],
          ["Edited", "it says hello, Ann"],
        ],
      },
      {
        name: "Fresh",
        text: "The system SHALL be fresh.",
        scenarios: [
          ["One", "a"],
          ["Two", "b"],
        ],
      },
    ]),
  );

  const groups = specChanges(approved, current);
  assert.equal(groups.length, 1);
  assert.equal(groups[0]!.title, "greeting");
  const items = groups[0]!.items;
  assert.deepEqual(
    items.map((i) => [i.title, i.badge, i.badgeTone]),
    [
      ["Wording", "Changed", "changed"],
      ["Cases", "Changed", "changed"],
      ["Fresh", "Added", "added"],
      ["Old", "Removed", "removed"],
    ],
  );
  assert.equal(
    items[0]!.markdown,
    "```diff\n-The system SHALL greet.\n+The system SHALL greet warmly.\n```",
  );
  assert.equal(items[1]!.markdown, "");
  const cases = items[1]!.details;
  assert.deepEqual(
    cases.map((d) => [d.title, d.badge, d.badgeTone]),
    [
      ["New", "Added", "added"],
      ["Edited", "Changed", "changed"],
      ["Gone", "Removed", "removed"],
    ],
  );
  assert.match(cases[1]!.markdown, /^```diff\n/);
  assert.match(cases[1]!.markdown, /^-- \*\*THEN\*\* it says hello$/m);
  assert.match(cases[1]!.markdown, /^\+- \*\*THEN\*\* it says hello, Ann$/m);
  assert.deepEqual(
    items[2]!.details.map((d) => [d.title, d.badge, d.badgeTone]),
    [
      ["One", "Added", "added"],
      ["Two", "Added", "added"],
    ],
  );

  const md = changesMarkdown(approved, current);
  const lines = md.split("\n");
  for (const line of [
    "- Changed requirement: Wording",
    "- Added requirement: Fresh",
    "- Removed requirement: Old",
  ])
    assert.ok(lines.includes(line), `missing line: ${line}`);
  const order = [
    "- Changed requirement: Cases",
    "  - Added scenario: New",
    "  - Changed scenario: Edited",
    "  - Removed scenario: Gone",
    "- Added requirement: Fresh",
  ].map((line) => lines.indexOf(line));
  assert.ok(
    order.every((index) => index >= 0),
    `missing lines: ${order.join(",")}`,
  );
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  for (const absent of ["Hello", "Spaces", "Kept"]) assert.ok(!md.includes(absent), absent);
});

test("a reopened spec without requirement or scenario changes says so", () => {
  const root = tmp();
  const spec = specText([
    { name: "Greeting", text: "The system SHALL greet.", scenarios: [["Known", "hello"]] },
  ]);
  const change = join(root, "openspec", "changes", "greeting");
  put(join(change, "specs", "greeting", "spec.md"), spec);
  put(join(change, "design.md"), "new design\n");
  put(
    join(
      root,
      ".pi-gui",
      "bundled-plugins",
      "lifecycle",
      "approved",
      "greeting",
      "specs",
      "greeting",
      "spec.md",
    ),
    spec,
  );
  put(
    join(root, ".pi-gui", "bundled-plugins", "lifecycle", "approved", "greeting", "design.md"),
    "old design\n",
  );

  const result = designChanges(
    root,
    "greeting",
    "Only the design changed",
    change,
    designSummary(change, "greeting"),
  );
  assert.ok(result);
  const sentence = "No requirement or scenario changed since you approved it.";
  assert.equal(result.tab.label, "Changes");
  assert.ok(result.tab.markdown.includes(sentence));
  assert.ok(result.message.startsWith(`${result.tab.markdown}\n\n`));
  assert.ok(result.message.endsWith(designSummary(change, "greeting")));
  assert.deepEqual(result.tab.outline?.groups, [
    { title: "Why it changes", markdown: "Only the design changed", items: [] },
    { title: "What changed", markdown: sentence, items: [] },
  ]);
  assert.equal(designChanges(tmp(), "greeting", "x"), undefined);
});

test("a requirement's delta section counts in the comparison", () => {
  const base = tmp();
  const approved = join(base, "approved");
  const current = join(base, "current");
  const scenario = [
    "#### Scenario: One",
    "",
    "- **WHEN** Ann opens the app",
    "- **THEN** it says hello",
    "- **Verified by:** `node --test greeting`",
    "",
  ];
  const moved = ["### Requirement: Moved", "", "The system SHALL move.", "", ...scenario];
  put(
    join(approved, "specs", "greeting", "spec.md"),
    [
      "## ADDED Requirements",
      "",
      ...moved,
      "## MODIFIED Requirements",
      "",
      "### Requirement: Reworded",
      "",
      "The system SHALL greet.",
      "",
      "## REMOVED Requirements",
      "",
      "### Requirement: Kept",
      "",
      "**Reason**: old.",
      "",
    ].join("\n"),
  );
  put(
    join(current, "specs", "greeting", "spec.md"),
    [
      "## ADDED Requirements",
      "",
      "### Requirement: Reworded",
      "",
      "The system SHALL greet warmly.",
      "",
      "## MODIFIED Requirements",
      "",
      ...moved,
      "## REMOVED Requirements",
      "",
      "### Requirement: Dropped",
      "",
      "**Reason**: gone.",
      "",
    ].join("\n"),
  );

  put(
    join(approved, "specs", "farewell", "spec.md"),
    ["## ADDED Requirements", "", "### Requirement: Wave", "", "The system SHALL wave.", ""].join(
      "\n",
    ),
  );
  put(
    join(current, "specs", "farewell", "spec.md"),
    [
      "## Removed Requirements",
      "",
      "### Requirement: Wave",
      "",
      "**Reason**: gone.",
      "",
      "- `### Requirement: Legacy`",
      "",
    ].join("\n"),
  );

  put(
    join(approved, "specs", "tabbed", "spec.md"),
    ["## ADDED Requirements", "", "### Requirement: Tab", "", "The system SHALL tab.", ""].join(
      "\n",
    ),
  );
  put(
    join(current, "specs", "tabbed", "spec.md"),
    ["##\tRemoved Requirements", "", "- `### Requirement: Tab`", ""].join("\n"),
  );

  const groups = specChanges(approved, current);
  const tabbed = groups.find((g) => g.title === "tabbed");
  assert.deepEqual(
    tabbed?.items.map((i) => [i.title, i.badge]),
    [["Tab", "Changed"]],
  );
  assert.ok(tabbed!.items[0]!.markdown.startsWith("Moved from ADDED to REMOVED."));
  const farewell = groups.find((g) => g.title === "farewell");
  assert.deepEqual(
    farewell?.items.map((i) => [i.title, i.badge, i.badgeTone]),
    [
      ["Wave", "Changed", "changed"],
      ["Legacy", "Removed", "removed"],
    ],
  );
  assert.ok(farewell!.items[0]!.markdown.startsWith("Moved from ADDED to REMOVED."));
  assert.ok(
    farewell!.items[1]!.markdown.startsWith("New under REMOVED: this change now deletes it."),
  );
  const items = groups.find((g) => g.title === "greeting")!.items;
  assert.deepEqual(
    items.map((i) => i.title),
    ["Reworded", "Moved", "Dropped", "Kept"],
  );
  const [reworded, movedItem, dropped, kept] = items;
  assert.deepEqual(movedItem, {
    title: "Moved",
    badge: "Changed",
    badgeTone: "changed",
    markdown: "Moved from ADDED to MODIFIED.",
    details: [],
  });
  assert.equal(reworded!.badge, "Changed");
  assert.ok(reworded!.markdown.startsWith("Moved from MODIFIED to ADDED.\n\n```diff\n"));
  assert.ok(reworded!.markdown.includes("-The system SHALL greet."));
  assert.ok(reworded!.markdown.includes("+The system SHALL greet warmly."));
  assert.equal(dropped!.badge, "Removed");
  assert.equal(dropped!.badgeTone, "removed");
  assert.ok(dropped!.markdown.startsWith("New under REMOVED: this change now deletes it.\n\n"));
  assert.ok(dropped!.markdown.includes("**Reason**: gone."));
  assert.deepEqual(kept, {
    title: "Kept",
    badge: "Changed",
    badgeTone: "changed",
    markdown: "No longer under REMOVED: this change no longer deletes it.",
    details: [],
  });

  const md = changesMarkdown(approved, current);
  for (const part of [
    "- Changed requirement: Moved\n\n  Moved from ADDED to MODIFIED.",
    "- Changed requirement: Reworded\n\n  Moved from MODIFIED to ADDED.\n\n  ```diff",
    "- Removed requirement: Dropped\n\n  New under REMOVED: this change now deletes it.",
    "- Changed requirement: Kept\n\n  No longer under REMOVED: this change no longer deletes it.",
  ])
    assert.ok(md.includes(part), `missing: ${part}`);
  assert.ok(md.split("\n").includes("- Removed requirement: Legacy"));
});

function approvedPut(root: string, rel: string, text: string): void {
  put(join(root, ".pi-gui", "bundled-plugins", "lifecycle", "approved", "greeting", rel), text);
}

test("changed texts carry their old and new text beside the diff block", () => {
  const root = tmp();
  const change = join(root, "openspec", "changes", "greeting");
  const scenario = (then: string, name: string) => [
    `#### Scenario: ${name}`,
    "",
    "- **WHEN** Ann opens the app",
    `- **THEN** ${then}`,
    "",
  ];
  const spec = (opts: {
    wording: string;
    edited: string;
    extra: boolean;
    reworded: string;
    movedTo: string;
  }) =>
    [
      "## ADDED Requirements",
      "",
      "### Requirement: Wording",
      "",
      opts.wording,
      "",
      "### Requirement: Cases",
      "",
      "The system SHALL handle cases.",
      "",
      ...scenario(opts.edited, "Edited"),
      ...(opts.extra ? scenario("it says hi", "New") : []),
      ...(opts.movedTo === "ADDED"
        ? ["### Requirement: Reworded", "", opts.reworded, ""]
        : ["## MODIFIED Requirements", "", "### Requirement: Reworded", "", opts.reworded, ""]),
    ].join("\n");
  const old = spec({
    wording: "The system SHALL greet.",
    edited: "it says hello",
    extra: false,
    reworded: "The system SHALL wave.",
    movedTo: "MODIFIED",
  });
  const now = spec({
    wording: "The system SHALL greet warmly.",
    edited: "it says hello, Ann",
    extra: true,
    reworded: "The system SHALL wave twice.",
    movedTo: "ADDED",
  });
  put(join(change, "specs", "greeting", "spec.md"), now);
  put(join(change, "design.md"), "## Review bar\n\nLogic and rendering.\n");
  approvedPut(root, join("specs", "greeting", "spec.md"), old);
  approvedPut(root, "design.md", "## Review bar\n\nLogic only.\n");

  const result = designChanges(root, "greeting", "x");
  assert.ok(result);
  const groups = result.tab.outline!.groups;
  const group = groups.find((g) => g.title === "greeting")!;
  const byName = (name: string) => group.items.find((i) => i.title === name)!;
  const wording = byName("Wording");
  assert.deepEqual(wording.change, {
    before: "The system SHALL greet.",
    after: "The system SHALL greet warmly.",
  });
  assert.match(wording.markdown, /^```diff\n/);
  const cases = byName("Cases");
  assert.equal("change" in cases, false);
  const edited = cases.details.find((d) => d.title === "Edited")!;
  assert.deepEqual(edited.change, {
    before: "- **WHEN** Ann opens the app\n- **THEN** it says hello",
    after: "- **WHEN** Ann opens the app\n- **THEN** it says hello, Ann",
  });
  assert.equal("change" in cases.details.find((d) => d.title === "New")!, false);
  assert.deepEqual(byName("Reworded").change, {
    note: "Moved from MODIFIED to ADDED.",
    before: "The system SHALL wave.",
    after: "The system SHALL wave twice.",
  });
  assert.deepEqual(groups.find((g) => g.title === "Review bar")!.change, {
    before: "Logic only.",
    after: "Logic and rendering.",
  });
  const lines = result.message.split("\n");
  const at = lines.indexOf("- Changed requirement: Wording");
  assert.ok(at >= 0);
  assert.equal(lines[at + 2], "  ```diff");
  assert.equal(lines[at + 3], "  -The system SHALL greet.");
  assert.equal(lines[at + 4], "  +The system SHALL greet warmly.");
});

test("an edit to a capability's text outside requirements is listed", () => {
  const root = tmp();
  const change = join(root, "openspec", "changes", "greeting");
  const body = [
    "## ADDED Requirements",
    "",
    "### Requirement: Hello",
    "",
    "The system SHALL say hello.",
    "",
  ].join("\n");
  put(
    join(change, "specs", "greeting", "spec.md"),
    `## Purpose\n\nGreets people warmly.\n\n${body}`,
  );
  approvedPut(
    root,
    join("specs", "greeting", "spec.md"),
    `## Purpose\n\nGreets people.\n\n${body}`,
  );

  const result = designChanges(root, "greeting", "x");
  assert.ok(result);
  const group = result.tab.outline!.groups.find((g) => g.title === "greeting")!;
  assert.deepEqual(group.items, []);
  assert.ok(group.markdown.includes("-Greets people.\n+Greets people warmly."));
  assert.deepEqual(group.change, { before: "Greets people.", after: "Greets people warmly." });
  const lines = result.message.split("\n");
  const at = lines.indexOf("**greeting**");
  assert.ok(at >= 0);
  assert.equal(lines[at + 2], "- Changed text outside requirements");
  assert.ok(lines.includes("  -Greets people."));
  for (const text of [result.message, result.tab.markdown])
    assert.ok(!text.includes("No requirement or scenario changed since you approved it."));
  const { gateText } = amendmentChanges(root, "greeting", change);
  const gate = gateText.split("\n");
  const g = gate.indexOf("**greeting**");
  assert.ok(g >= 0);
  assert.equal(gate[g + 2], "- Changed text outside requirements");
  assert.deepEqual(gate.slice(g + 4, g + 8), [
    "```diff",
    "-Greets people.",
    "+Greets people warmly.",
    "```",
  ]);
});

test("a whitespace change inside a mapped command marks its scenario as changed", () => {
  const root = mkdtempSync(join(tmpdir(), "lifecycle-check-ws-"));
  const approved = approvedCopyDir(root, "greeting");
  const current = changeDir(root, "greeting");
  const spec = (when: string) =>
    `## ADDED Requirements\n\n### Requirement: Greet\n\nThe system SHALL greet.\n\n#### Scenario: Ready\n\n- **WHEN** ${when}\n- **THEN** y\n`;
  const tasks = (command: string) =>
    `## Scenario checks\n\n### greeting\n\n#### Greet\n\n- Ready: \`${command}\`\n`;
  const put = (dir: string, specText: string, command: string) => {
    mkdirSync(join(dir, "specs/greeting"), { recursive: true });
    writeFileSync(join(dir, "specs/greeting/spec.md"), specText);
    writeFileSync(join(dir, "tasks.md"), tasks(command));
  };
  put(approved, spec("x"), 'test "ready  now" = "ready  now"');
  put(current, spec("x"), 'test "ready now" = "ready  now"');
  assert.deepEqual(
    amendmentChanges(root, "greeting", current).checked.map((s) => s.name),
    ["Ready"],
  );
  const md = changesMarkdown(approved, current);
  assert.ok(md.includes("Changed scenario: Ready"));
  const lines = md.split("\n");
  assert.ok(
    lines.some(
      (l) => /^\s*-- \*\*Check:\*\* /.test(l) && l.includes('"ready  now" = "ready  now"'),
    ),
  );
  assert.ok(
    lines.some(
      (l) => /^\s*\+- \*\*Check:\*\* /.test(l) && l.includes('"ready now" = "ready  now"'),
    ),
  );

  put(
    current,
    spec("   x  ").replace("**WHEN**    x  ", "**WHEN**    x  "),
    'test "ready  now" = "ready  now"',
  );
  assert.deepEqual(amendmentChanges(root, "greeting", current).checked, []);
  assert.equal(
    changesMarkdown(approved, current),
    "No requirement or scenario changed since you approved it.",
  );
});

test("the copy of a change holds the project's own OpenSpec schemas", () => {
  const root = tmp();
  put(join(changeDir(root, "c1"), ".openspec.yaml"), "schema: company\nskip_specs: true\n");
  put(join(root, "openspec/schemas/company/schema.yaml"), "name: company\n");
  put(join(root, "openspec/schemas/company/templates/proposal.md"), "## Why\n");
  const copy = snapshotChange(root, "c1");
  try {
    for (const file of ["schema.yaml", "templates/proposal.md"])
      assert.equal(
        readFileSync(join(copy, "openspec/schemas/company", file), "utf8"),
        readFileSync(join(root, "openspec/schemas/company", file), "utf8"),
      );
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});
