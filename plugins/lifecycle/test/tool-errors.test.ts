import assert from "node:assert/strict";
import { test } from "node:test";
import { writeState } from "../src/state.ts";
import { harness, PASS } from "./support/harness.ts";

const SPEC_PATH = "openspec/changes/greeting/specs/greeting/spec.md";
const spec = (when: string) =>
  `## ADDED Requirements\n\n### Requirement: Greet\n\nThe system SHALL greet.\n\n#### Scenario: Hello\n\n- **WHEN** ${when}\n- **THEN** it works\n- **Verified by:** \`true\`\n`;

test("lifecycle tools mark a refused call", async () => {
  const answers = [false, true, false, true];
  const h = harness({
    state: { stage: "design", taskName: "Greeting", change: "greeting" },
    files: {
      "openspec/changes/greeting/proposal.md":
        "## Why\n\nGreet.\n\n## What Changes\n\n- Greeting\n",
    },
    confirm: () => answers.shift() ?? true,
    gate: () => PASS,
  });
  const run = async (name: string, params: unknown) => {
    const result = await h.result(name, params);
    return {
      text: result.content.map((part) => part.text).join("\n"),
      error: result.details?.error,
    };
  };
  const refused = async (name: string, params: unknown) => {
    const { text, error } = await run(name, params);
    assert.equal(error, text);
  };
  const worked = async (name: string, params: unknown) =>
    assert.equal((await run(name, params)).error, undefined);

  await refused("set_stage", { stage: "build" });
  assert.equal(h.asked.length, 0);
  h.write(SPEC_PATH, spec("a guest arrives"));
  await refused("set_stage", { stage: "build" });
  assert.equal(h.asked.length, 1);
  await worked("set_stage", { stage: "build" });
  assert.equal(h.state()!.stage, "build");

  writeState(h.root, { ...h.state()!, stage: "review" });
  h.write(SPEC_PATH, spec("a guest comes"));
  await refused("amend_contract", { reason: "Reworded" });
  assert.equal(h.asked.length, 3);
  await worked("amend_contract", { reason: "Reworded" });
  assert.equal(h.asked.length, 4);
});
