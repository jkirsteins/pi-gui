import assert from "node:assert/strict";
import { test } from "node:test";
import { readPullRequest, recapBody } from "../src/recap.ts";

test("the recap lists the known facts and then the summary", () => {
  assert.equal(
    recapBody(
      {
        stage: "monitor",
        taskName: "ship it",
        backlogTask: "TASK-77",
        change: "ship-it",
        summary: "Ships it.",
      },
      { number: 21, title: "Ship it", url: "https://github.com/o/r/pull/21" },
    ),
    [
      "- **Task:** ship it",
      "- **Pull request:** [#21 Ship it](https://github.com/o/r/pull/21)",
      "- **Backlog task:** TASK-77",
      "- **Contract:** OpenSpec change `ship-it`",
      "",
      "Ships it.",
    ].join("\n"),
  );
  assert.equal(
    recapBody({ stage: "done", kind: "plan", outcome: "closed", taskName: "drop it" }, undefined),
    ["- **Task:** drop it", "- **Contract:** Plan", "- **Ended as:** Closed"].join("\n"),
  );
  assert.equal(
    recapBody({ stage: "done", taskName: "ship it" }, { number: 7, title: "Ship it" }),
    ["- **Task:** ship it", "- **Pull request:** #7", "- **Ended as:** Merged"].join("\n"),
  );
  assert.match(
    recapBody({ stage: "done", outcome: "completed", taskName: "x" }, undefined),
    /- \*\*Ended as:\*\* Completed/,
  );
  const escaped = recapBody(
    { stage: "monitor", taskName: "Fix *x*" },
    { number: 21, title: "**x** [y](https://e.example)", url: "https://github.com/o/r/pull/21" },
  ).split("\n");
  assert.ok(escaped.includes("- **Task:** Fix \\*x\\*"), escaped.join("\n"));
  assert.ok(
    escaped.includes(
      "- **Pull request:** [#21 \\*\\*x\\*\\* \\[y\\]\\(https\\:\\/\\/e\\.example\\)](https://github.com/o/r/pull/21)",
    ),
    escaped.join("\n"),
  );
});

test("pull request facts are read from gh output", () => {
  assert.deepEqual(
    readPullRequest(
      '{"number":21,"title":" Ship it ","url":"https://github.com/o/r/pull/21","state":"OPEN"}',
    ),
    { number: 21, title: "Ship it", url: "https://github.com/o/r/pull/21" },
  );
  assert.deepEqual(readPullRequest('{"number":21,"title":"   ","url":"javascript:alert(1)"}'), {
    number: 21,
  });
  assert.deepEqual(
    readPullRequest('{"number":21,"title":"x","url":"https://github.com/o/r/pull/21)y"}'),
    { number: 21, title: "x" },
  );
  assert.equal(readPullRequest('{"number":0,"title":"x"}'), undefined);
  assert.equal(readPullRequest('{"title":"x"}'), undefined);
  assert.equal(readPullRequest("not json"), undefined);
});
