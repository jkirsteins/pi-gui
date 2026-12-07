import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGatePrompt, parseVerdict, runGateCheck } from "../src/gate-agent.ts";

const files = [
  { path: "openspec/changes/c1/proposal.md", content: "## What Changes\n- add greeting" },
];

test("the design checklist asks whether each check could fail and needs no human", () => {
  const prompt = buildGatePrompt("design", files);
  assert.match(prompt, /could .*fail/i);
  assert.match(prompt, /without a human/i);
  assert.match(prompt, /openspec\/changes\/c1\/proposal\.md/);
  assert.match(prompt, /add greeting/);
});

test("the scope checklist asks whether the diff stays inside the proposal", () => {
  assert.match(buildGatePrompt("scope", files), /scope/i);
});

test("a passing verdict is read from the reply, even with text around the JSON", () => {
  assert.deepEqual(parseVerdict('Here you go:\n{"pass": true, "failures": []}\nDone.'), {
    pass: true,
    failures: [],
  });
});

test("a failing verdict keeps item, file, line and reason", () => {
  const v = parseVerdict(
    '{"pass": false, "failures": [{"item": "2", "file": "specs/a/spec.md", "line": 9, "reason": "check is `true`"}]}',
  );
  assert.equal(v.pass, false);
  assert.deepEqual(v.failures[0], {
    item: "2",
    file: "specs/a/spec.md",
    line: 9,
    reason: "check is `true`",
  });
});

test("a reply that is not a verdict fails the gate", () => {
  for (const reply of ["looks good to me", "{broken", '{"pass": "yes"}', ""]) {
    const v = parseVerdict(reply);
    assert.equal(v.pass, false, reply);
    assert.equal(v.failures.length, 1, reply);
  }
});

test("a verdict that says pass but lists failures does not pass", () => {
  assert.equal(parseVerdict('{"pass": true, "failures": [{"item":"1","reason":"x"}]}').pass, false);
});

test("the gate check sends the prompt to the model and returns its verdict", async () => {
  let seen = "";
  const v = await runGateCheck("design", files, async (prompt) => {
    seen = prompt;
    return '{"pass": true, "failures": []}';
  });
  assert.equal(v.pass, true);
  assert.equal(seen, buildGatePrompt("design", files));
});

test("a model call that throws fails the gate with the error", async () => {
  const v = await runGateCheck("design", files, async () => {
    throw new Error("network down");
  });
  assert.equal(v.pass, false);
  assert.match(v.failures[0].reason, /network down/);
});

test("the plan checklist asks for failing, unattended checks that cover the goal and never asks for a Spec", () => {
  const plan = [{ path: "plan.md", content: "## Goal\n\nFaster suite." }];
  const prompt = buildGatePrompt("plan", plan);
  assert.match(prompt, /could actually fail/i);
  assert.match(prompt, /without a human/i);
  assert.match(prompt, /goal, its steps and what is out of scope/i);
  assert.match(prompt, /every part of the goal is covered/i);
  assert.match(prompt, /^\d+\. The plan states no assumption as untested \(/m);
  assert.match(prompt, /Faster suite\./);
  const items = prompt.slice(prompt.indexOf("Checklist:"), prompt.indexOf("Reply with"));
  assert.doesNotMatch(items, /spec|behaviou?r/i);
  assert.match(buildGatePrompt("plan-scope", plan), /plan/i);
});
