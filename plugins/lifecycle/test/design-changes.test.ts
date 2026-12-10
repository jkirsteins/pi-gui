import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { designSummary } from "../src/ask.ts";
import { changesMarkdown, designChanges, specChanges } from "../src/design-changes.ts";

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
  for (const line of [
    "- Changed requirement: Wording",
    "  - Changed scenario: Edited",
    "  - Added scenario: New",
    "  - Removed scenario: Gone",
    "- Added requirement: Fresh",
    "- Removed requirement: Old",
  ])
    assert.ok(md.split("\n").includes(line), `missing line: ${line}`);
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
  put(join(root, ".pi", "task", "approved", "greeting", "specs", "greeting", "spec.md"), spec);
  put(join(root, ".pi", "task", "approved", "greeting", "design.md"), "old design\n");

  const result = designChanges(root, "greeting", "Only the design changed");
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
