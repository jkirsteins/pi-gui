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
import { checksTab, designSummary, designTabs } from "../src/ask.ts";
import { splitChecks } from "./support/scenario-checks.ts";
import { harness, PASS, type Options } from "./support/harness.ts";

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

const noChecks = (text: string) => splitChecks({ x: text }).specs.x!;

const copy = (root: string, rel: string) =>
  join(root, ".pi-gui", "bundled-plugins", "lifecycle", "approved", "greeting", "specs", rel);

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
  const toDiscuss = await h.call("set_stage", { stage: "discuss" });
  assert.match(toDiscuss, /"reason"/);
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
  h.write("openspec/changes/greeting/tasks.md", "");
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
  assert.deepEqual(tabs.slice(1), [checksTab(dir, []), ...designTabs(dir)]);
  assert.equal(h.state()?.stage, "build");
  assert.equal(h.state()?.reworkReason, undefined);
});

test("the approved copy holds the text the card showed", async () => {
  let onConfirm = () => true;
  let onGate = () => {};
  const h = setup(
    { "linked/greeting.md": GREETING() },
    {
      confirm: () => onConfirm(),
      gate: () => {
        onGate();
        return PASS;
      },
    },
  );
  const spec = join(h.root, "openspec/changes/greeting/specs/greeting/spec.md");
  const target = join(h.root, "linked/greeting.md");
  rmSync(spec);
  symlinkSync(target, spec);
  await h.call("set_stage", { stage: "build" });
  assert.equal(h.state()?.stage, "build");
  const specsTab = (index: number) =>
    (h.asked.at(index)!.options as { tabs: ReturnType<typeof designTabs> }).tabs.find((tab) =>
      tab.label.startsWith("Specs"),
    );
  assert.ok(specsTab(0)?.markdown.includes("The system SHALL greet."));
  assert.ok(
    readFileSync(copy(h.root, "greeting/spec.md"), "utf8").includes("The system SHALL greet."),
  );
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

  writeFileSync(target, GREETING());
  const shout = GREETING().replace("The system SHALL greet.", "The system SHALL shout.");
  onGate = () => writeFileSync(target, shout);
  onConfirm = () => {
    writeFileSync(target, GREETING());
    return true;
  };
  await h.call("set_stage", { stage: "build" });
  assert.ok(specsTab(-1)?.markdown.includes("The system SHALL greet."));
  assert.ok(!specsTab(-1)?.markdown.includes("shout"));
  assert.equal(h.state()?.stage, "build");
  assert.equal(readFileSync(copy(h.root, "greeting/spec.md"), "utf8"), GREETING());

  await h.call("set_stage", { stage: "design", reason: "Try a shout" });
  onConfirm = () => true;
  const shouted = await h.call("set_stage", { stage: "build" });
  assert.match(shouted, /The specs changed while the design was being approved/);
  assert.equal(h.state()?.stage, "design");
});

test("a failed save of the approved copy keeps the task in design with its previous copy", async () => {
  const h = setup();
  await h.call("set_stage", { stage: "build" });
  await h.call("set_stage", { stage: "design", reason: "Review found a missing case" });
  h.write(
    "openspec/changes/greeting/specs/greeting/spec.md",
    GREETING().replace("greet.", "greet warmly."),
  );
  const locked = join(h.root, ".pi-gui", "bundled-plugins", "lifecycle", "approved-next", "locked");
  mkdirSync(locked, { recursive: true });
  writeFileSync(join(locked, "f"), "x");
  chmodSync(locked, 0o500);
  try {
    const reply = await h.call("set_stage", { stage: "build" });
    assert.match(reply, /The approved copy of the specs could not be saved/);
    assert.equal(h.state()?.stage, "design");
    assert.equal(h.state()?.reworkReason, "Review found a missing case");
    assert.equal(readFileSync(copy(h.root, "greeting/spec.md"), "utf8"), noChecks(GREETING()));
  } finally {
    chmodSync(locked, 0o700);
  }

  const two = setup({ "openspec/changes/greeting/specs/farewell/spec.md": FAREWELL });
  await two.call("set_stage", { stage: "build" });
  await two.call("set_stage", { stage: "design", reason: "Reword greeting" });
  two.write(
    "openspec/changes/greeting/specs/greeting/spec.md",
    GREETING().replace("greet.", "greet warmly."),
  );
  const stale = join(
    two.root,
    ".pi-gui",
    "bundled-plugins",
    "lifecycle",
    "approved-prev",
    "locked",
  );
  mkdirSync(stale, { recursive: true });
  writeFileSync(join(stale, "f"), "x");
  chmodSync(stale, 0o500);
  try {
    const reply = await two.call("set_stage", { stage: "build" });
    assert.match(reply, /The approved copy of the specs could not be saved/);
    assert.equal(two.state()?.stage, "design");
    assert.equal(two.state()?.reworkReason, "Reword greeting");
    assert.equal(readFileSync(copy(two.root, "greeting/spec.md"), "utf8"), noChecks(GREETING()));
    assert.equal(readFileSync(copy(two.root, "farewell/spec.md"), "utf8"), noChecks(FAREWELL));
  } finally {
    chmodSync(stale, 0o700);
  }

  let onConfirm = () => true;
  const three = setup({}, { confirm: () => onConfirm() });
  await three.call("set_stage", { stage: "build" });
  await three.call("set_stage", { stage: "design", reason: "Reword greeting" });
  three.write(
    "openspec/changes/greeting/specs/greeting/spec.md",
    GREETING().replace("greet.", "greet warmly."),
  );
  const stateFile = join(three.root, ".pi-gui", "bundled-plugins", "lifecycle", "state.json");
  onConfirm = () => {
    chmodSync(stateFile, 0o400);
    return true;
  };
  let reply: string;
  try {
    reply = await three.call("set_stage", { stage: "build" });
  } finally {
    chmodSync(stateFile, 0o600);
  }
  assert.match(reply, /The task state could not be written/);
  assert.match(reply, /The earlier approved copy was put back\./);
  assert.equal(three.state()?.stage, "design");
  assert.equal(three.state()?.reworkReason, "Reword greeting");
  assert.equal(readFileSync(copy(three.root, "greeting/spec.md"), "utf8"), noChecks(GREETING()));
});

test("a locked file in the previous copy does not block the next approval", async () => {
  const h = setup({ "openspec/changes/greeting/specs/farewell/spec.md": FAREWELL });
  await h.call("set_stage", { stage: "build" });
  const lockedNow = copy(h.root, "farewell");
  const lockedLater = join(
    h.root,
    ".pi-gui",
    "bundled-plugins",
    "lifecycle",
    "approved-prev",
    "greeting",
    "specs",
    "farewell",
  );
  chmodSync(lockedNow, 0o500);
  try {
    await h.call("set_stage", { stage: "design", reason: "Reword greeting" });
    h.write(
      "openspec/changes/greeting/specs/greeting/spec.md",
      GREETING().replace("greet.", "greet warmly."),
    );
    await h.call("set_stage", { stage: "build" });
    assert.equal(h.state()?.stage, "build");
    assert.match(readFileSync(copy(h.root, "greeting/spec.md"), "utf8"), /greet warmly/);
  } finally {
    for (const path of [lockedNow, lockedLater]) if (existsSync(path)) chmodSync(path, 0o700);
  }
});

test("the design check judges only new and reworded scenarios", async () => {
  const scenario = (name: string, lines: string) =>
    `#### Scenario: ${name}\n\n${lines}\n- **Verified by:** \`node --test greeting\`\n`;
  const requirement = (...scenarios: string[]) =>
    `### Requirement: Greeting\n\nThe system SHALL greet.\n\n${scenarios.join("\n")}`;
  const h = setup({
    "openspec/specs/greeting/spec.md": `## Requirements\n\n${requirement(
      scenario("Known user", "- **WHEN** Ann opens the app\n- **THEN** it says hello"),
      scenario("Leaving", "- **WHEN** Ann leaves\n- **THEN** it says bye"),
      scenario("Reply", "- **WHEN** Ann asks\n- **Body:** `hello`"),
      scenario("Receipt", "- **WHEN** Ann pays\n- **Check:** `paid`"),
    )}`,
    "openspec/changes/greeting/specs/greeting/spec.md": `## MODIFIED Requirements\n\n${requirement(
      scenario("Known user", "- **WHEN** Ann  opens\n  the app\n- **THEN** it says hello"),
      scenario("Leaving", "- **WHEN** Ann leaves\n- **THEN** it says goodbye"),
      scenario("Reply", "- **WHEN** Ann asks\n- **Body:** `hello 42`"),
      scenario("Receipt", "- **WHEN** Ann pays\n- **Check:** `paid 42`"),
      scenario("Returning", "- **WHEN** Ann returns\n- **THEN** it says welcome"),
    )}`,
  });
  await h.call("set_stage", { stage: "build" });
  const prompt = h.prompts.find((p) => p.includes("=== new-scenarios.md ==="));
  assert.ok(prompt, "no design prompt holds new-scenarios.md");
  const list = prompt.slice(prompt.indexOf("=== new-scenarios.md ==="));
  assert.deepEqual(
    [...list.matchAll(/scenario "(.+)"$/gm)].map((match) => match[1]),
    ["Leaving", "Reply", "Receipt", "Returning"],
  );
});

test("the Checks tab comes first, and right after Changes on a re-approval", async () => {
  const UI = `${GREETING()}
#### Scenario: Full UI

- **WHEN** the suite runs
- **THEN** it passes
- **Verified by:** \`pnpm run-ui-suite\`
- **Takes:** about 8 min
`;
  const h = setup({
    "openspec/lifecycle.json": '{"base": "main", "expensiveChecks": ["run-ui-suite"]}',
    "openspec/changes/greeting/specs/greeting/spec.md": UI,
  });
  type Tabs = { label: string; markdown: string }[];
  await h.call("set_stage", { stage: "build" });
  const first = h.asked[0]!;
  const firstTabs = (first.options as { tabs: Tabs }).tabs;
  assert.equal(firstTabs[0]!.label, "Checks (1 expensive)");
  assert.equal(
    firstTabs[0]!.markdown,
    first.message.slice(0, first.message.indexOf("**What changes**")).trim(),
  );

  await h.call("set_stage", { stage: "design", reason: "Review found a missing case" });
  h.write(
    "openspec/changes/greeting/specs/greeting/spec.md",
    `${UI}
#### Scenario: Unknown user

- **WHEN** nobody opens the app
- **THEN** it says nothing
- **Verified by:** \`node --test unknown\`
- **Takes:** about 1 s
`,
  );
  await h.call("set_stage", { stage: "build" });
  const second = h.asked[1]!;
  const secondTabs = (second.options as { tabs: Tabs }).tabs;
  assert.deepEqual(
    secondTabs.slice(0, 2).map((t) => t.label),
    ["Changes", "Checks (1 expensive)"],
  );
  const checks = secondTabs[1]!.markdown;
  assert.ok(checks.startsWith("**Expensive checks**"), checks);
  assert.ok(
    checks.includes("The project lists checks that contain `run-ui-suite` as expensive."),
    checks,
  );
  assert.ok(
    checks.includes("**Checks:** 3 checks, about 8 minutes for one pass, 1 of them expensive."),
    checks,
  );
  assert.ok(
    second.message.includes("The project lists checks that contain `run-ui-suite` as expensive."),
  );
});
