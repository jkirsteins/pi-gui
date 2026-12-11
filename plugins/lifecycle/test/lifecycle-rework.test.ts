import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { designSummary, designTabs } from "../src/ask.ts";
import { harness, type Options } from "./support/harness.ts";

const GREETING = (extra = "") => `## ADDED Requirements

### Requirement: Greeting

The system SHALL greet.

#### Scenario: Known user

- **WHEN** Ann opens the app
- **THEN** it says hello
- **Verified by:** \`node --test greeting\`
${extra}`;

const FAREWELL = `## ADDED Requirements

### Requirement: Farewell

The system SHALL say goodbye.

#### Scenario: Leaving

- **WHEN** Ann leaves
- **THEN** it says bye
- **Verified by:** \`node --test farewell\`
`;

const copy = (root: string, rel: string) =>
  join(root, ".pi", "task", "approved", "greeting", "specs", rel);

function setup(files: Record<string, string> = {}, options: Options = {}) {
  return harness({
    ...options,
    state: { stage: "design", taskName: "Greeting", change: "greeting" },
    files: {
      "openspec/changes/greeting/proposal.md":
        "## Why\n\nGreet.\n\n## What Changes\n\n- Greeting\n",
      "openspec/changes/greeting/specs/greeting/spec.md": GREETING(),
      ...files,
    },
  });
}

test("going back to design after approval needs a reason and keeps the approved copy", async () => {
  const h = setup();
  await h.call("set_stage", { stage: "build" });
  assert.equal(h.state()?.stage, "build");
  const refused = await h.call("set_stage", { stage: "design" });
  assert.match(refused, /"reason"/);
  assert.equal(h.state()?.stage, "build");
  assert.ok(h.state()?.approvedSpec);

  await h.call("set_stage", { stage: "design", reason: "Review found a missing case" });
  const state = h.state();
  assert.equal(state?.stage, "design");
  assert.equal(state?.reworkReason, "Review found a missing case");
  assert.equal(state?.approvedSpec, undefined);
  assert.ok(existsSync(copy(h.root, "greeting/spec.md")));

  const again = await h.call("set_stage", { stage: "design" });
  assert.match(again, /Stage is now design|stage is design/i);
});

test("each approval saves a copy of the approved specs and replaces the last one", async () => {
  const h = setup({ "openspec/changes/greeting/specs/farewell/spec.md": FAREWELL });
  const spec = (name: string) => join(h.root, "openspec/changes/greeting/specs", name, "spec.md");
  await h.call("set_stage", { stage: "build" });
  for (const name of ["greeting", "farewell"])
    assert.equal(
      readFileSync(copy(h.root, `${name}/spec.md`), "utf8"),
      readFileSync(spec(name), "utf8"),
    );

  await h.call("set_stage", { stage: "design", reason: "Drop farewell" });
  rmSync(join(h.root, "openspec/changes/greeting/specs/farewell"), { recursive: true });
  h.write(
    "openspec/changes/greeting/specs/greeting/spec.md",
    GREETING().replace("greet.", "greet warmly."),
  );
  await h.call("set_stage", { stage: "build" });
  assert.equal(h.state()?.stage, "build");
  assert.equal(
    readFileSync(copy(h.root, "greeting/spec.md"), "utf8"),
    readFileSync(spec("greeting"), "utf8"),
  );
  assert.match(readFileSync(copy(h.root, "greeting/spec.md"), "utf8"), /greet warmly/);
  assert.ok(!existsSync(copy(h.root, "farewell")));
});

test("a re-approval asks with the reason and the changes before the usual tabs", async () => {
  const h = setup();
  const dir = join(h.root, "openspec", "changes", "greeting");
  await h.call("set_stage", { stage: "build" });
  await h.call("set_stage", { stage: "design", reason: "Review found a missing case" });
  h.write(
    "openspec/changes/greeting/specs/greeting/spec.md",
    GREETING(`
#### Scenario: Unknown user

- **WHEN** nobody opens the app
- **THEN** it says nothing
- **Verified by:** \`node --test unknown\`
`),
  );
  await h.call("set_stage", { stage: "build" });

  const second = h.asked[1]!;
  assert.equal(second.title, "Approve design: Greeting (changed since approval)");
  assert.ok(
    second.message.startsWith(
      "**Why it changes**\n\nReview found a missing case\n\n**What changed since you approved it**",
    ),
  );
  assert.ok(second.message.includes("  - Added scenario: Unknown user"));
  assert.ok(second.message.endsWith(designSummary(dir, "greeting")));
  const tabs = (second.options as { tabs: ReturnType<typeof designTabs> }).tabs;
  assert.equal(tabs[0]!.label, "Changes");
  assert.deepEqual(tabs[0]!.outline?.groups[0], {
    title: "Why it changes",
    markdown: "Review found a missing case",
    items: [],
  });
  const changed = tabs[0]!.outline?.groups[1];
  assert.equal(changed?.title, "greeting");
  assert.deepEqual(
    changed?.items.map((i) => [i.title, i.badge, i.badgeTone]),
    [["Greeting", "Changed", "changed"]],
  );
  assert.deepEqual(
    changed?.items[0]!.details.map((d) => [d.title, d.badge, d.badgeTone]),
    [["Unknown user", "Added", "added"]],
  );
  assert.deepEqual(tabs.slice(1), designTabs(dir));
  assert.equal(h.state()?.stage, "build");
  assert.equal(h.state()?.reworkReason, undefined);
});

test("the approved copy holds the text the card showed", async () => {
  let onConfirm = () => true;
  const h = setup({ "linked/greeting.md": GREETING() }, { confirm: () => onConfirm() });
  const spec = join(h.root, "openspec/changes/greeting/specs/greeting/spec.md");
  rmSync(spec);
  symlinkSync(join(h.root, "linked/greeting.md"), spec);
  await h.call("set_stage", { stage: "build" });
  assert.equal(h.state()?.stage, "build");
  writeFileSync(join(h.root, "linked/greeting.md"), `${GREETING()}\nA later line.\n`);
  assert.equal(lstatSync(copy(h.root, "greeting/spec.md")).isSymbolicLink(), false);
  assert.equal(readFileSync(copy(h.root, "greeting/spec.md"), "utf8"), GREETING());

  await h.call("set_stage", { stage: "design", reason: "Retire legacy" });
  const legacy = (reason: string) =>
    `## REMOVED Requirements\n\n### Requirement: Legacy\n\n**Reason**: ${reason}.\n`;
  h.write("openspec/changes/greeting/specs/legacy/spec.md", legacy("old"));
  onConfirm = () => {
    h.write("openspec/changes/greeting/specs/legacy/spec.md", legacy("new"));
    return true;
  };
  const reply = await h.call("set_stage", { stage: "build" });
  assert.match(reply, /The specs changed while the design was being approved/);
  assert.equal(h.state()?.stage, "design");
  assert.equal(h.state()?.reworkReason, "Retire legacy");
  assert.equal(readFileSync(copy(h.root, "greeting/spec.md"), "utf8"), GREETING());
  assert.equal(existsSync(copy(h.root, "legacy/spec.md")), false);
});

test("a failed save of the approved copy keeps the task in design with its previous copy", async () => {
  const h = setup();
  await h.call("set_stage", { stage: "build" });
  await h.call("set_stage", { stage: "design", reason: "Review found a missing case" });
  h.write(
    "openspec/changes/greeting/specs/greeting/spec.md",
    GREETING().replace("greet.", "greet warmly."),
  );
  const locked = join(h.root, ".pi", "task", "approved-next", "locked");
  mkdirSync(locked, { recursive: true });
  writeFileSync(join(locked, "f"), "x");
  chmodSync(locked, 0o500);
  try {
    const reply = await h.call("set_stage", { stage: "build" });
    assert.match(reply, /The approved copy of the specs could not be saved/);
    assert.equal(h.state()?.stage, "design");
    assert.equal(h.state()?.reworkReason, "Review found a missing case");
    assert.equal(readFileSync(copy(h.root, "greeting/spec.md"), "utf8"), GREETING());
  } finally {
    chmodSync(locked, 0o700);
  }
});
