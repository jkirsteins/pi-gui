import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { harness } from "./support/harness.ts";

const FILES = { "backlog/config.yml": "project_name: x\n" };

test("a Freeform worktree and the primary checkout run with no lifecycle, also after a restart", async () => {
  let repository = "";
  for (const options of [{ freeform: true }, { inPrimary: true }]) {
    const thread = harness({ ...options, role: "none", hasUI: true });
    repository ||= thread.main;
    thread.writePrimary("backlog/config.yml", FILES["backlog/config.yml"]);
    for (const [index, text] of ["Fix the typo", "More"].entries()) {
      if (index === 1) thread.restart();
      await thread.input(text);
      const { systemPrompt = "", message } = await thread.beforeAgentStart(text);
      const lines = systemPrompt.split("\n");
      for (const heading of ["# Asking the user", "# Backlog", "# Out-of-scope findings"])
        assert.ok(lines.includes(heading), `${heading} in ${systemPrompt}`);
      for (const text of [
        "# Backlog (not set up in this project)",
        "`set_stage`",
        "`backlog_task`",
        "OpenSpec change",
      ])
        assert.ok(!systemPrompt.includes(text), text);
      for (const heading of [
        "# Task lifecycle",
        "# Your role",
        "# Primary checkout",
        "# Task lifecycle is off",
      ])
        assert.ok(!systemPrompt.includes(heading), heading);
      assert.equal(message, undefined);
      if (index === 0) {
        assert.equal(await thread.toolCall("write", { path: "src/a.ts" }), undefined);
        assert.equal(
          await thread.toolCall("create_child_thread", { prompt: "Look at the logs" }),
          undefined,
        );
        assert.match(
          await thread.call("set_stage", { stage: "design" }),
          /The task lifecycle is not active in this folder\./,
        );
      }
    }
    assert.deepEqual(thread.messages, []);
    assert.deepEqual(thread.taskStates, []);
    assert.deepEqual(thread.statuses.filter(Boolean), []);
    assert.deepEqual(thread.selected, []);
    assert.deepEqual(thread.asked, []);
    assert.equal(
      existsSync(join(thread.root, ".pi-gui/bundled-plugins/lifecycle/state.json")),
      false,
    );
  }

  const lifecycleThread = harness({ role: "none", files: FILES, repository });
  await lifecycleThread.input("Fix the typo");
  const { systemPrompt = "" } = await lifecycleThread.beforeAgentStart("Fix the typo");
  assert.match(systemPrompt, /# Your role: task lead/);
  assert.equal(lifecycleThread.state()?.stage, "discuss");
});
