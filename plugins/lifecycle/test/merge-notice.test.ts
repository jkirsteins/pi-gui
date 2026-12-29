import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeLine, NOTICE_BODY_CHARS } from "../src/merge-notice.ts";

test("a merge line with the Done question fits the phone body limit", () => {
  const long = mergeLine({
    pr: 266,
    base: "jk",
    workflow: false,
    summary: "x".repeat(200),
    doneTask: "Improve failure reporting",
  });
  assert.ok(long.length <= NOTICE_BODY_CHARS, String(long.length));
  assert.ok(long.startsWith("PR #266 merged into jk by the lead's decision. "), long);
  assert.ok(long.endsWith("... Mark Improve failure reporting done?"), long);
  assert.equal(
    mergeLine({
      pr: 21,
      base: "main",
      workflow: false,
      summary: "Ships it.",
      doneTask: "ship it",
    }),
    "PR #21 merged into main by the lead's decision. Ships it. Mark ship it done?",
  );
});

test("a merge line fits the phone body limit for any task name, base and summary", () => {
  const probe = mergeLine({
    pr: 266,
    base: "jk",
    workflow: false,
    summary: "s".repeat(160),
    doneTask: "Improve failure reporting and recovery across background tasks. ".repeat(4).trim(),
  });
  assert.ok(probe.length <= NOTICE_BODY_CHARS, String(probe.length));
  assert.ok(probe.startsWith("PR #266 merged into jk by the lead's decision."), probe);
  assert.ok(probe.includes(" Mark Improve failure reporting"), probe);
  assert.ok(probe.endsWith("... done?"), probe);

  for (const task of [0, 1, 20, 100, 250, 400])
    for (const base of [2, 50, 300])
      for (const summary of [0, 10, 160, 300])
        for (const workflow of [true, false]) {
          const text = mergeLine({
            pr: 266,
            base: "b".repeat(base),
            workflow,
            summary: "s".repeat(summary),
            doneTask: task === 0 ? undefined : "t".repeat(task),
          });
          const label = `task ${task} base ${base} summary ${summary} workflow ${workflow}`;
          assert.ok(text.length <= NOTICE_BODY_CHARS, `${label}: ${text.length}`);
          if (task > 0 && base <= 50) assert.ok(text.endsWith(" done?"), label);
        }
});
