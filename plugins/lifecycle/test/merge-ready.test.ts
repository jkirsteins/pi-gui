import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Exec } from "../src/exec.ts";
import { checksOf, isCiPending, isMergeReady, refreshMergeReady } from "../src/merge-ready.ts";
import { readState, writeState } from "../src/state.ts";

function pr(over: Record<string, unknown> = {}, checks: unknown[] = []): string {
  return JSON.stringify({
    state: "OPEN",
    isDraft: false,
    mergeable: "MERGEABLE",
    statusCheckRollup: checks,
    ...over,
  });
}
const run = (conclusion: string, status = "COMPLETED") => ({
  __typename: "CheckRun",
  status,
  conclusion,
});

test("pull request readiness", () => {
  assert.equal(isMergeReady(pr()), true);
  assert.equal(
    isMergeReady(
      pr({}, [
        run("SUCCESS"),
        run("NEUTRAL"),
        run("SKIPPED"),
        { __typename: "StatusContext", state: "SUCCESS" },
      ]),
    ),
    true,
  );
  assert.equal(isMergeReady(pr({ mergeStateStatus: "CLEAN" })), true);
  assert.equal(isMergeReady(pr({ mergeStateStatus: "BEHIND" })), true);
  assert.equal(isMergeReady(pr({ isDraft: true })), false);
  assert.equal(isMergeReady(pr({ state: "CLOSED" })), false);
  assert.equal(isMergeReady(pr({ state: "MERGED" })), false);
  // A conflict with the base is the merge queue's to fix, at the head.
  assert.equal(isMergeReady(pr({ mergeable: "CONFLICTING" }, [run("SUCCESS")])), true);
  assert.equal(isMergeReady(pr({ mergeable: "UNKNOWN" }, [run("SUCCESS")])), true);
  assert.equal(isMergeReady(pr({ mergeable: undefined }, [run("SUCCESS")])), true);
  assert.equal(isMergeReady(pr({ mergeable: "CONFLICTING" }, [run("FAILURE")])), false);
  assert.equal(isMergeReady(pr({ mergeable: "CONFLICTING", isDraft: true })), false);
  assert.equal(isMergeReady(pr({}, [run("FAILURE")])), false);
  assert.equal(isMergeReady(pr({}, [run("", "IN_PROGRESS")])), false);
  assert.equal(isMergeReady(pr({}, [{ __typename: "StatusContext", state: "PENDING" }])), false);
  assert.equal(isMergeReady("not json"), false);
});

test("the checks outcome names the failed checks and their runs", () => {
  const failedRun = {
    ...run("FAILURE"),
    name: "lint",
    detailsUrl: "https://github.com/acme/widgets/actions/runs/555/job/1",
  };
  assert.deepEqual(checksOf(pr()), { result: "passed", failed: [], total: 0, done: 0 });
  assert.deepEqual(checksOf(pr({}, [run("SUCCESS"), run("SKIPPED")])), {
    result: "passed",
    failed: [],
    total: 2,
    done: 2,
  });
  assert.deepEqual(checksOf(pr({}, [run("", "IN_PROGRESS")])), {
    result: "pending",
    failed: [],
    total: 1,
    done: 0,
  });
  assert.deepEqual(checksOf(pr({}, [failedRun, run("", "QUEUED")])), {
    result: "failed",
    failed: [
      {
        name: "lint",
        runId: "555",
        url: "https://github.com/acme/widgets/actions/runs/555/job/1",
      },
    ],
    total: 2,
    done: 1,
  });
  assert.deepEqual(
    checksOf(pr({}, [{ __typename: "StatusContext", state: "FAILURE", context: "deploy" }])),
    { result: "failed", failed: [{ name: "deploy" }], total: 1, done: 1 },
  );
  assert.deepEqual(checksOf(pr({}, [status("PENDING"), status("SUCCESS")])), {
    result: "pending",
    failed: [],
    total: 2,
    done: 1,
  });
  assert.equal(checksOf("not json").result, "pending");
});

const status = (state: string) => ({ __typename: "StatusContext", state });

test("checks pending rule", () => {
  const inProgress = run("", "IN_PROGRESS");
  assert.equal(isCiPending(pr({}, [inProgress])), true);
  assert.equal(isCiPending(pr({}, [run("", "QUEUED")])), true);
  assert.equal(isCiPending(pr({}, [run("SUCCESS"), inProgress])), true);
  assert.equal(isCiPending(pr({}, [status("PENDING")])), true);
  assert.equal(isCiPending(pr({}, [status("EXPECTED")])), true);
  assert.equal(isCiPending(pr({ isDraft: true }, [inProgress])), true);
  assert.equal(isCiPending(pr()), false);
  assert.equal(isCiPending(pr({}, [run("SUCCESS"), status("SUCCESS")])), false);
  assert.equal(isCiPending(pr({}, [run("FAILURE"), inProgress])), false);
  assert.equal(isCiPending(pr({}, [status("ERROR"), inProgress])), false);
  assert.equal(isCiPending(pr({}, [status("FAILURE"), inProgress])), false);
  assert.equal(isCiPending(pr({ state: "CLOSED" }, [inProgress])), false);
  assert.equal(isCiPending(pr({ state: "MERGED" }, [inProgress])), false);
  assert.equal(isCiPending("not json"), false);
});

function taskRoot(stage: "monitor" | "review"): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-ready-")));
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
  writeFileSync(join(dir, "x"), "x");
  writeState(dir, { stage, taskName: "ship it" });
  return dir;
}

function fakeExec(result: { code: number; stdout: string }) {
  const calls: string[][] = [];
  const exec: Exec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    return { ...result, stderr: "" };
  };
  return { exec, calls };
}

test("merge readiness is refreshed only in monitor", async () => {
  const root = taskRoot("monitor");
  const ready = fakeExec({ code: 0, stdout: pr() });
  assert.deepEqual(await refreshMergeReady(root, "ship it", "monitor", ready.exec), {
    name: "[Ready] ship it",
    ready: true,
    open: true,
  });
  assert.equal(readState(root)?.mergeReady, true);
  assert.deepEqual(ready.calls[0].slice(0, 3), ["gh", "pr", "view"]);
  assert.ok(
    ready.calls[0][ready.calls[0].indexOf("--json") + 1].split(",").includes("mergeStateStatus"),
  );

  const numbered = fakeExec({ code: 0, stdout: pr({ number: 21 }) });
  assert.equal((await refreshMergeReady(root, "ship it", "monitor", numbered.exec)).number, 21);

  const located = fakeExec({
    code: 0,
    stdout: pr({ number: 21, url: "https://github.com/acme/widgets/pull/21", baseRefName: "jk" }),
  });
  const found = await refreshMergeReady(root, "ship it", "monitor", located.exec);
  assert.equal(found.url, "https://github.com/acme/widgets/pull/21");
  assert.equal(found.base, "jk");
  const wanted = located.calls[0][located.calls[0].indexOf("--json") + 1].split(",");
  assert.ok(wanted.includes("url") && wanted.includes("baseRefName"));

  const broken = fakeExec({ code: 1, stdout: pr() });
  assert.equal(
    (await refreshMergeReady(root, "ship it", "monitor", broken.exec)).name,
    "[Merge] ship it",
  );
  assert.equal(readState(root)?.mergeReady, false);

  const review = fakeExec({ code: 0, stdout: pr() });
  assert.equal(
    (await refreshMergeReady(root, "ship it", "review", review.exec)).name,
    "[Review] ship it",
  );
  assert.equal(review.calls.length, 0);
});

test("the readiness check keeps a summary written while it runs", async () => {
  const root = taskRoot("monitor");
  writeState(root, { stage: "monitor", taskName: "ship it", summary: "old" });
  const exec: Exec = async () => {
    writeState(root, { ...readState(root)!, summary: "new" });
    return { code: 0, stdout: pr({ number: 21 }), stderr: "" };
  };
  await refreshMergeReady(root, "ship it", "monitor", exec);
  assert.equal(readState(root)?.summary, "new");
  assert.equal(readState(root)?.mergeReady, true);
});

test("the readiness check drops its result when the task left monitor", async () => {
  const cases = [
    {
      saved: { stage: "done" as const, taskName: "renamed task", summary: "Merged." },
      name: "[Merged] renamed task",
    },
    { saved: { stage: "review" as const, taskName: "ship it" }, name: "[Review] ship it" },
  ];
  for (const c of cases) {
    const root = taskRoot("monitor");
    let calls = 0;
    const exec: Exec = async () => {
      calls += 1;
      writeState(root, c.saved);
      return { code: 0, stdout: pr({ number: 21 }), stderr: "" };
    };
    const result = await refreshMergeReady(root, "ship it", "monitor", exec);
    assert.equal(calls, 1);
    assert.deepEqual(result, { name: c.name, ready: false, open: false });
    assert.deepEqual(readState(root), c.saved);
  }
});
