import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { writeState } from "../src/state.ts";
import { harness } from "./support/harness.ts";

function withBacklog<T extends { main: string }>(app: T): T {
  mkdirSync(join(app.main, "backlog"), { recursive: true });
  writeFileSync(join(app.main, "backlog", "config.yml"), "project_name: t\n");
  return app;
}

const STATE_FILE = ".pi-gui/bundled-plugins/lifecycle/state.json";
const withoutTries = (text: string): string => {
  const { gateTries: _tries, ...rest } = JSON.parse(text) as Record<string, unknown>;
  return JSON.stringify(rest);
};
const stateText = (root: string) => withoutTries(readFileSync(join(root, STATE_FILE), "utf8"));

const UNDERSTANDING = [
  "**Here's my understanding of what you want:**",
  "For the user.",
  "- One thing happens.",
  "",
  "```mermaid",
  "flowchart LR",
  "  A --> B",
  "```",
  "",
  "**Validation**",
  "- It works.",
].join("\n");

test("leaving discuss without an understanding or without a UI is refused without a card", async () => {
  const a = withBacklog(harness({ state: { stage: "discuss", taskName: "T" } }));
  const beforeA = stateText(a.root);
  const replyA = await a.call("set_stage", { stage: "design", change: "x" });
  assert.ok(replyA.includes('"understanding"'));
  assert.equal(a.selected.length, 0);
  assert.equal(stateText(a.root), beforeA);

  const b = withBacklog(harness({ state: { stage: "discuss", taskName: "T" }, hasUI: false }));
  const beforeB = stateText(b.root);
  const replyB = await b.call("set_stage", {
    stage: "design",
    change: "x",
    understanding: UNDERSTANDING,
  });
  assert.match(replyB, /no UI/);
  assert.equal(b.selected.length, 0);
  assert.equal(stateText(b.root), beforeB);
});

test("a confirmed understanding moves a Spec or Plan task to design and is stored", async () => {
  const spec = harness({ state: { stage: "discuss", taskName: "T", understanding: "old" } });
  const plan = harness({ state: { stage: "discuss", taskName: "T", kind: "plan" } });
  for (const [app, params] of [
    [spec, { stage: "design", change: "x", understanding: UNDERSTANDING }],
    [plan, { stage: "design", understanding: UNDERSTANDING }],
  ] as const) {
    const reply = await app.call("set_stage", params);
    assert.match(reply, /Stage is now design/);
    assert.equal(app.selected.length, 1);
    const [first, ...rest] = app.selected[0].title.split("\n");
    assert.equal(first, "Does this capture what you want?");
    assert.equal(rest.join("\n").replace(/^\n/, ""), UNDERSTANDING);
    assert.deepEqual(app.selected[0].options, ["Yes, that's right", "No, needs changes"]);
    assert.equal(app.selected[0].opts?.askUser, undefined);
    assert.equal(app.state().stage, "design");
    assert.equal(app.state().understanding, UNDERSTANDING);
  }
});

test("an understanding that is not confirmed keeps the task in discuss", async () => {
  for (const answer of ["No, needs changes", undefined]) {
    const app = harness({
      state: { stage: "discuss", taskName: "T" },
      select: () => answer,
    });
    const before = stateText(app.root);
    const reply = await app.call("set_stage", {
      stage: "design",
      change: "x",
      understanding: UNDERSTANDING,
    });
    assert.match(reply, /Stage stays discuss/);
    assert.match(reply, /act on it/);
    assert.match(reply, /call set_stage again with the new "understanding"/);
    assert.equal(stateText(app.root), before);
  }
});

test("the designer's system prompt carries the confirmed understanding word for word", async () => {
  const app = harness({
    role: "designer",
    state: { stage: "design", taskName: "T", change: "x", understanding: UNDERSTANDING },
  });
  const { systemPrompt } = await app.beforeAgentStart();
  assert.ok(systemPrompt);
  const heading = systemPrompt.indexOf("# The user's confirmed understanding");
  assert.ok(heading >= 0);
  assert.ok(systemPrompt.indexOf(UNDERSTANDING, heading) > heading);
  const SECOND =
    "**Here's my understanding of what you want:**\nFor the designer.\n- Second summary.";
  writeState(app.root, { ...app.state()!, understanding: SECOND });
  const again = (await app.beforeAgentStart()).systemPrompt ?? "";
  const heading2 = again.indexOf("# The user's confirmed understanding");
  assert.ok(heading2 >= 0);
  assert.ok(again.indexOf(SECOND, heading2) > heading2);
  assert.ok(!again.includes(UNDERSTANDING));
});
