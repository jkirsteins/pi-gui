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

test("the design checklist asks about redundant scenarios and scope beyond the proposal's why", () => {
  const prompt = buildGatePrompt("design", files);
  const checklist = prompt.slice(
    prompt.indexOf("Checklist:\n"),
    prompt.indexOf("\nReply with one JSON object"),
  );
  for (const item of [
    "No two scenarios prove the same behaviour. A scenario whose WHEN and THEN only repeat another scenario's behaviour with different input fails this item.",
    "Every requirement serves the why the proposal states. A requirement or scenario added for later, for a hypothetical need, or as an extension point fails this item.",
  ]) {
    assert.ok(
      checklist.split("\n").some((l) => /^\d+\. /.test(l) && l.replace(/^\d+\. /, "") === item),
      `missing checklist item: ${item.slice(0, 40)}`,
    );
  }
});

test("the design checklist asks that matrix, pixel and full UI suite checks are marked expensive", () => {
  const prompt = buildGatePrompt("design", files);
  const checklist = prompt.slice(
    prompt.indexOf("Checklist:\n"),
    prompt.indexOf("\nReply with one JSON object"),
  );
  const item =
    "Every check that runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite says `expensive: <why>` in its cost line in the `## Scenario checks` section of tasks.md.";
  assert.ok(
    checklist.split("\n").some((l) => /^\d+\. /.test(l) && l.replace(/^\d+\. /, "") === item),
  );
});

test("an independent check that times out or is stopped fails", async () => {
  const seen: AbortSignal[] = [];
  const never = (_prompt: string, signal: AbortSignal) => {
    seen.push(signal);
    return new Promise<string>(() => {});
  };
  const t0 = Date.now();
  const timedOut = await runGateCheck("design", files, never, { timeoutMs: 100 });
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(timedOut.pass, false);
  assert.match(JSON.stringify(timedOut.failures), /timed out/);
  assert.equal(seen[0].aborted, true);

  const controller = new AbortController();
  setTimeout(() => controller.abort(), 100);
  const t1 = Date.now();
  const stopped = await runGateCheck("design", files, never, {
    timeoutMs: 60_000,
    signal: controller.signal,
  });
  assert.ok(Date.now() - t1 < 1000);
  assert.equal(stopped.pass, false);
  assert.match(JSON.stringify(stopped.failures), /stopped/);
  assert.equal(seen[1].aborted, true);
});

test("both checklists reject scenarios that read as tests", () => {
  for (const [kind, scenarios] of [
    ["design", "the scenarios that new-scenarios.md lists"],
    ["amendment", "the added or changed scenarios"],
  ] as const) {
    const prompt = buildGatePrompt(kind, files);
    const items = prompt
      .slice(prompt.indexOf("Checklist:\n"), prompt.indexOf("\nReply with one JSON object"))
      .split("\n")
      .filter((l) => /^\d+\. /.test(l))
      .map((l) => l.replace(/^\d+\. /, ""));
    for (const item of [
      `None of ${scenarios} reads as a test description instead of one behavioural case. A scenario fails this item when it sets up arbitrary fixture values, lists input variants one by one, asserts internal calls or code structure, or uses AND to add an unrelated case. An exact value that is itself a product or protocol rule passes, and so does an important edge case. Name the scenario in the reason.`,
      `None of ${scenarios} is a regression test added for a bug fix in place of an amended rule. It fails this item when it replays how a bug happened and no requirement text states the corrected rule. Name the scenario in the reason.`,
    ]) {
      assert.ok(items.includes(item), `missing checklist item in ${kind}: ${item.slice(0, 80)}`);
    }
  }
});

const items = (kind: "design" | "amendment") =>
  buildGatePrompt(kind, files)
    .split("\n")
    .filter((l) => /^\d+\. /.test(l))
    .map((l) => l.replace(/^\d+\. /, ""));

test("both checklists keep one-off work out of the scenarios", () => {
  for (const [kind, scenarios] of [
    ["design", "the scenarios that new-scenarios.md lists"],
    ["amendment", "the added or changed scenarios"],
  ] as const) {
    assert.ok(
      items(kind).includes(
        `None of ${scenarios}, and none of their requirements, describes one-off work instead of lasting product behaviour. It fails this item when it describes something that is done once and is then over, such as publishing a release, deploying, editing documentation or getting a person's confirmation. A rule that the product follows every time passes, also when the product itself handles releases, deployments or documents. Name the scenario in the reason.`,
      ),
    );
  }
});

test("the design checklist asks for a scenario for every behaviour change, also without specs", () => {
  assert.ok(
    items("design").includes(
      "Every change to product behaviour that the proposal, design.md or tasks.md describes is covered by at least one scenario. Product behaviour is what a user or another system can observe when the product runs. This holds also when the proposal says that the change has no specs: the stated reason does not excuse a behaviour change. Work that changes no product behaviour, such as a release, a deployment, a documentation edit, a refactor or a one-time confirmation, needs no scenario and passes this item.",
    ),
  );
});
