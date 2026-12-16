import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { taskDir, type TaskState } from "../src/state.ts";
import { harness } from "./support/harness.ts";

const problem = "Parse error on line 1:";
const BROKEN = "```mermaid\nBROKEN\n```";

interface Case {
  readonly name: string;
  readonly tool: string;
  readonly state: TaskState;
  readonly params: Record<string, unknown>;
  readonly field: string;
  readonly text: string;
}

const cases: Case[] = [
  {
    name: "ask_user",
    tool: "ask_user",
    state: { stage: "build", taskName: "Greeting" },
    params: {
      question: "Is this the flow?",
      options: ["Yes", "No"],
      context: `Flow:\n\n${BROKEN}`,
    },
    field: "context",
    text: `Flow:\n\n${BROKEN}`,
  },
  {
    name: "set_stage understanding",
    tool: "set_stage",
    state: { stage: "discuss" },
    params: { stage: "design", task_name: "Greeting", understanding: `Plan:\n\n${BROKEN}` },
    field: "understanding",
    text: `Plan:\n\n${BROKEN}`,
  },
  {
    name: "set_stage summary",
    tool: "set_stage",
    state: { stage: "review", taskName: "Greeting" },
    params: { stage: "monitor", summary: `Done:\n\n${BROKEN}` },
    field: "summary",
    text: `Done:\n\n${BROKEN}`,
  },
  {
    name: "set_stage reason",
    tool: "set_stage",
    state: { stage: "build", taskName: "Greeting" },
    params: { stage: "done", outcome: "closed", reason: `Dropped:\n\n${BROKEN}` },
    field: "reason",
    text: `Dropped:\n\n${BROKEN}`,
  },
  {
    name: "switch_task_kind",
    tool: "switch_task_kind",
    state: { stage: "design", taskName: "Greeting", change: "greeting" },
    params: { kind: "plan", reason: `Why:\n\n${BROKEN}` },
    field: "reason",
    text: `Why:\n\n${BROKEN}`,
  },
  {
    name: "amend_contract",
    tool: "amend_contract",
    state: { stage: "review", taskName: "Greeting", change: "greeting", approvedSpec: "x" },
    params: { reason: `Why:\n\n${BROKEN}` },
    field: "reason",
    text: `Why:\n\n${BROKEN}`,
  },
];

test("every card text of the lifecycle tools is checked before a card shows", async () => {
  for (const c of cases) {
    const seen: string[] = [];
    const h = harness({
      state: c.state,
      checkMermaid: async (markdown) => {
        seen.push(markdown);
        return markdown.includes("BROKEN") ? problem : undefined;
      },
    });
    const bytes = () => readFileSync(join(taskDir(h.root), "state.json"), "utf8");
    const before = bytes();
    const reply = await h.call(c.tool, c.params);
    assert.ok(reply.startsWith(`${c.tool} was refused`), `${c.name}: ${reply}`);
    assert.ok(reply.includes(`In ${c.field}:`), `${c.name}: ${reply}`);
    assert.ok(reply.includes(problem), `${c.name}: ${reply}`);
    assert.deepEqual(seen, [c.text], c.name);
    assert.equal(h.selected.length, 0, c.name);
    assert.equal(h.asked.length, 0, c.name);
    assert.equal(bytes(), before, c.name);
  }
});
