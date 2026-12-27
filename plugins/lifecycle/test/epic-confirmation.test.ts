import assert from "node:assert/strict";
import { test } from "node:test";
import { harness } from "./support/harness.ts";

test("the plan tool is blocked until the understanding is confirmed", async () => {
  const bare = harness({ role: "lead", state: { stage: "discuss" } });
  const blocked = await bare.toolCall("propose_epic_plan", { parent_task: "TASK-1" });
  assert.equal(blocked?.block, true);
  for (const word of ["set_stage", '"discuss"', "understanding"])
    assert.ok(blocked?.reason.includes(word), `reason lacks ${word}`);

  const confirmed = harness({ role: "lead", state: { stage: "discuss", understanding: "U" } });
  assert.equal(await confirmed.toolCall("propose_epic_plan", { parent_task: "TASK-1" }), undefined);

  const outside = harness({ role: "lead", inPrimary: true });
  assert.equal(await outside.toolCall("propose_epic_plan", { parent_task: "TASK-1" }), undefined);
});

const EPIC = {
  stage: "discuss",
  task_name: "Epic X",
  backlog_task: "TASK-470",
  understanding: "The whole epic, summarised.",
};

test("a confirmed understanding in discuss is stored and the stage stays discuss", async () => {
  const yes = harness({ role: "lead", state: { stage: "discuss" } });
  const reply = await yes.call("set_stage", EPIC);
  assert.equal(yes.selected.length, 1);
  const [card] = yes.selected;
  const [first, ...rest] = card.title.split("\n");
  assert.equal(first, "Does this capture what you want?");
  assert.equal(rest.join("\n").trim(), EPIC.understanding);
  assert.deepEqual(card.options, ["Yes, that's right", "No, needs changes"]);
  assert.match(reply, /Stage is now discuss/);
  assert.deepEqual(yes.state(), {
    stage: "discuss",
    taskName: "Epic X",
    backlogTask: "TASK-470",
    understanding: EPIC.understanding,
  });

  const no = harness({
    role: "lead",
    state: { stage: "discuss" },
    select: () => "No, needs changes",
  });
  const refused = await no.call("set_stage", EPIC);
  assert.equal(no.selected.length, 1);
  assert.equal(no.selected[0].title.split("\n")[0], "Does this capture what you want?");
  assert.match(refused, /Stage stays discuss/);
  assert.deepEqual(no.state(), { stage: "discuss" });
});

test("a running workflow thread that confirms is named by its task without a stage tag", async () => {
  const run = async (workflowThread: boolean) => {
    const h = harness({
      role: "lead",
      state: { stage: "discuss" },
      sessionName: "Session Boundary Error Resume",
      decisions: { workflowThread },
    });
    await h.beforeAgentStart();
    const before = h.name();
    await h.call("set_stage", EPIC);
    const after = h.name();
    h.rename("Renamed by hand");
    await h.beforeAgentStart();
    return { before, after, nextRun: h.name(), state: h.state() };
  };
  const workflow = await run(true);
  assert.equal(workflow.before, "[Discuss] Session Boundary Error Resume");
  assert.equal(workflow.after, "TASK-470: Epic X");
  assert.equal(workflow.nextRun, "TASK-470: Epic X");
  assert.equal(workflow.state?.understanding, EPIC.understanding);
  assert.equal((await run(false)).after, "[Discuss] TASK-470: Epic X");
});

test("an approved plan card names the thread by its task without a stage tag", async () => {
  const h = harness({
    role: "lead",
    state: {
      stage: "discuss",
      taskName: "Epic X",
      backlogTask: "TASK-470",
      understanding: "U",
    },
    sessionName: "Whatever",
    decisions: { workflowThread: false },
  });
  await h.beforeAgentStart();
  assert.equal(h.name(), "[Discuss] TASK-470: Epic X");
  h.setWorkflowThread(true);
  await h.toolResult("propose_epic_plan", { parent_task: "TASK-470" });
  assert.equal(h.name(), "TASK-470: Epic X");
});
