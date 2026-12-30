import assert from "node:assert/strict";
import { test } from "node:test";
import { ANSWER_FIRST_RULE } from "../src/ask.ts";
import { harness } from "./support/harness.ts";

const FLAG = "pi-gui-workflow-lead";

async function run(flags: Record<string, unknown>) {
  const h = harness({ flags, select: () => "Lazy picker" });
  const { systemPrompt = "" } = await h.beforeAgentStart();
  const reply = await h.call("ask_user", {
    question: "Which way?",
    context: "Two ways.",
    options: ["Lazy picker", "Eager picker"],
  });
  return { systemPrompt, taskState: h.taskState(), reply, selected: h.selected };
}

test("a workflow lead gets the workflow rules, and other leads do not", async () => {
  const withFlag = await run({ [FLAG]: "wf-1" });
  for (const text of [
    "You lead a subtask of an epic workflow",
    "counts as the user's answer",
    "Your merge card is one of these cards",
    "merge queue",
    "send_message_to_thread",
  ]) {
    assert.ok(withFlag.systemPrompt.includes(text), `system prompt has: ${text}`);
  }
  assert.ok(!withFlag.systemPrompt.includes("merge-approved"));
  assert.ok(!withFlag.systemPrompt.includes("standing approval"));
  assert.ok(withFlag.taskState.includes("- Workflow thread: session id wf-1"));
  assert.equal(
    withFlag.reply,
    `The workflow thread answered "Which way?" with: Lazy picker. For this task this counts as the user's answer.`,
  );
  assert.equal(withFlag.selected[0]?.opts?.askUser, true);

  const without = await run({});
  assert.ok(!without.systemPrompt.includes("You lead a subtask of an epic workflow"));
  assert.ok(!without.taskState.includes("Workflow thread: session id"));
  assert.ok(!without.systemPrompt.includes("Workflow thread: session id"));
  assert.equal(
    without.reply,
    `The user answered "Which way?" with: Lazy picker. ${ANSWER_FIRST_RULE}`,
  );
  assert.equal(without.selected[0]?.opts?.askUser, true);
});
