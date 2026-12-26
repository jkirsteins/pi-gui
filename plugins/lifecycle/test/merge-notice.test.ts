import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeLine, NOTICE_BODY_CHARS } from "../src/merge-notice.ts";

test("a merge line with the Done question fits the phone body limit", () => {
  const long = mergeLine({
    pr: 266,
    base: "jk",
    workflow: false,
    summary: "x".repeat(200),
    question: "Mark Improve failure reporting done?",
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
      question: "Mark ship it done?",
    }),
    "PR #21 merged into main by the lead's decision. Ships it. Mark ship it done?",
  );
});
