import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Exec } from "../src/exec.ts";
import { checksOf, isCiPending, isMergeReady, refreshMergeReady } from "../src/merge-ready.ts";
import { readState, writeState } from "../src/state.ts";
import { graphqlAnswer } from "./support/checks.ts";

function pr(over: Record<string, unknown> = {}, checks: unknown[] = []): string {
  return graphqlAnswer(
    JSON.stringify({
      state: "OPEN",
      isDraft: false,
      mergeable: "MERGEABLE",
      statusCheckRollup: checks,
      ...over,
    }),
  );
}
const run = (conclusion: string, status = "COMPLETED") => ({
  __typename: "CheckRun",
  status,
  conclusion,
});
const status = (state: string) => ({ __typename: "StatusContext", state });
const optional = <T extends object>(check: T) => ({ ...check, isRequired: false });

/** An answer whose base requires `required`, with the checks as given. */
function answer(checks: unknown[], required: readonly string[], over: object = {}) {
  return graphqlAnswer(
    JSON.stringify({
      state: "OPEN",
      isDraft: false,
      mergeable: "MERGEABLE",
      statusCheckRollup: checks,
      ...over,
    }),
    required,
  );
}

test("pull request readiness", () => {
  assert.equal(isMergeReady(pr()), true);
  assert.equal(isMergeReady(answer([optional(status("FAILURE"))], [])), true);
  assert.equal(isMergeReady(answer([optional(run("", "IN_PROGRESS"))], [])), true);
  assert.equal(isMergeReady(pr({}, [run("SUCCESS"), run("NEUTRAL"), run("SKIPPED")])), true);
  assert.equal(
    isMergeReady(
      pr({}, [
        run("SUCCESS"),
        optional(run("FAILURE")),
        optional({ ...run("", "IN_PROGRESS"), name: "other" }),
      ]),
    ),
    true,
  );
  assert.equal(isMergeReady(pr({ mergeable: "CONFLICTING" }, [run("SUCCESS")])), true);
  assert.equal(isMergeReady(pr({ mergeable: "UNKNOWN" }, [run("SUCCESS")])), true);
  assert.equal(isMergeReady(pr({ mergeable: undefined }, [run("SUCCESS")])), true);
  assert.equal(isMergeReady(pr({ isDraft: true })), false);
  assert.equal(isMergeReady(pr({ state: "CLOSED" })), false);
  assert.equal(isMergeReady(pr({ state: "MERGED" })), false);
  assert.equal(isMergeReady(pr({}, [run("FAILURE")])), false);
  assert.equal(isMergeReady(pr({}, [run("", "IN_PROGRESS")])), false);
  assert.equal(isMergeReady(pr({}, [status("PENDING")])), false);
  assert.equal(isMergeReady("not json"), false);
  assert.equal(
    isMergeReady(JSON.stringify([{ data: { repository: { pullRequest: null } } }])),
    false,
  );
  assert.equal(isMergeReady(pr({ baseRefName: "" })), false);
});

const RULE = (contexts: string[]) => ({
  nodes: [
    {
      type: "REQUIRED_STATUS_CHECKS",
      parameters: { requiredStatusChecks: contexts.map((context) => ({ context })) },
    },
  ],
});

test("required checks come from every source, and a missing one is pending", () => {
  const protection = { requiredStatusCheckContexts: ["build"] };
  const sources = {
    rules: { rules: RULE(["build"]) },
    branchProtectionRule: { branchProtectionRule: protection, rules: { nodes: [] } },
    refUpdateRule: { refUpdateRule: protection, rules: { nodes: [] } },
    all: { branchProtectionRule: protection, refUpdateRule: protection, rules: RULE(["build"]) },
  };
  const passed = { ...run("SUCCESS"), name: "build", isRequired: true };
  for (const [source, baseRef] of Object.entries(sources)) {
    const given = (nodes: unknown[]) => {
      const pages = JSON.parse(answer([], [])) as {
        data: { repository: { pullRequest: Record<string, unknown> } };
      }[];
      Object.assign(pages[0]!.data.repository.pullRequest, {
        baseRef,
        statusCheckRollup: { contexts: { nodes } },
      });
      return JSON.stringify(pages);
    };
    assert.equal(isMergeReady(given([passed])), true, source);
    assert.equal(checksOf(given([passed])).total, 1, source);
    for (const nodes of [[], [{ ...passed, isRequired: false }]]) {
      assert.equal(isMergeReady(given(nodes)), false, source);
      assert.equal(isCiPending(given(nodes)), true, source);
      assert.deepEqual(checksOf(given(nodes)).missing, ["build"], source);
    }
  }

  const pages = [
    ...(JSON.parse(answer([passed], ["build"])) as unknown[]),
    ...(JSON.parse(
      answer([{ ...run("FAILURE"), name: "second", isRequired: true }], ["build"]),
    ) as unknown[]),
  ];
  assert.equal(isMergeReady(JSON.stringify(pages)), false);
  assert.deepEqual(
    checksOf(JSON.stringify(pages)).failed.map((check) => check.name),
    ["second"],
  );
});

test("the checks outcome names the failed checks and their runs", () => {
  const failedRun = {
    ...run("FAILURE"),
    name: "lint",
    detailsUrl: "https://github.com/acme/widgets/actions/runs/555/job/1",
  };
  const none = { failed: [], missing: [], unfinished: [] };
  assert.deepEqual(checksOf(pr()), { result: "passed", ...none, total: 0, done: 0 });
  assert.deepEqual(checksOf(pr({}, [run("SUCCESS"), run("SKIPPED")])), {
    result: "passed",
    ...none,
    total: 2,
    done: 2,
  });
  assert.deepEqual(checksOf(pr({}, [run("", "IN_PROGRESS")])), {
    result: "pending",
    ...none,
    unfinished: ["check"],
    total: 1,
    done: 0,
  });
  assert.deepEqual(checksOf(pr({}, [failedRun, run("", "QUEUED")])), {
    result: "failed",
    failed: [
      { name: "lint", runId: "555", url: "https://github.com/acme/widgets/actions/runs/555/job/1" },
    ],
    missing: [],
    unfinished: ["check"],
    total: 2,
    done: 1,
  });
  assert.deepEqual(
    checksOf(pr({}, [{ __typename: "StatusContext", state: "FAILURE", context: "deploy" }])),
    { result: "failed", ...none, failed: [{ name: "deploy" }], total: 1, done: 1 },
  );
  assert.equal(checksOf("not json").result, "pending");
});

test("required checks that cannot be read in full never pass", () => {
  const withBase = (checks: unknown[], required: string[], baseRef: object) => {
    const pages = JSON.parse(answer(checks, required)) as {
      data: { repository: { pullRequest: { baseRef: object } } };
    }[];
    Object.assign(pages[0]!.data.repository.pullRequest.baseRef, baseRef);
    return JSON.stringify(pages);
  };

  const truncated = withBase([{ ...run("SUCCESS"), name: "build" }], ["build"], {
    rules: { pageInfo: { hasNextPage: true }, nodes: [] },
  });
  assert.equal(isMergeReady(truncated), false);
  assert.equal(checksOf(truncated).result, "pending");

  const noParameters = withBase([], [], {
    refUpdateRule: null,
    rules: { nodes: [{ type: "REQUIRED_STATUS_CHECKS", parameters: null }] },
  });
  assert.equal(isMergeReady(noParameters), false);
});

test("checks from pages of different head commits never pass", () => {
  const page = (checks: unknown[], headRefOid: string) =>
    (JSON.parse(answer(checks, ["build"], { headRefOid })) as unknown[])[0];
  const pages = JSON.stringify([
    page([], "a1"),
    page([{ ...run("SUCCESS"), name: "build" }], "a2"),
  ]);
  assert.equal(isMergeReady(pages), false);
  assert.equal(checksOf(pages).result, "pending");
});

test("a check required on any page counts", () => {
  const page = (checks: unknown[], required: string[]) =>
    (JSON.parse(answer(checks, required, { headRefOid: "a1" })) as unknown[])[0];
  const pages = JSON.stringify([
    page([{ ...run("SUCCESS"), name: "lint" }], ["lint"]),
    page([], ["lint", "build"]),
  ]);
  assert.equal(isMergeReady(pages), false);
  assert.equal(checksOf(pages).result, "pending");
  assert.deepEqual(checksOf(pages).missing, ["build"]);
});

test("checks pending rule", () => {
  const inProgress = run("", "IN_PROGRESS");
  assert.equal(isCiPending(pr({}, [inProgress])), true);
  assert.equal(isCiPending(pr({}, [run("", "QUEUED")])), true);
  assert.equal(isCiPending(pr({}, [run("SUCCESS"), inProgress])), true);
  assert.equal(isCiPending(pr({}, [status("PENDING")])), true);
  assert.equal(isCiPending(pr({}, [status("EXPECTED")])), true);
  assert.equal(isCiPending(pr({ isDraft: true }, [inProgress])), true);
  assert.equal(isCiPending(answer([], ["build"])), true);
  assert.equal(
    isCiPending(pr({}, [inProgress, optional({ ...run("FAILURE"), name: "other" })])),
    true,
  );
  assert.equal(isCiPending(pr()), false);
  assert.equal(isCiPending(answer([optional(inProgress)], [])), false);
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

const view = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    number: 21,
    state: "OPEN",
    isDraft: false,
    url: "https://github.com/acme/widgets/pull/21",
    baseRefName: "jk",
    ...over,
  });

function fakeExec(codes: { view?: number; query?: number } = {}, over = {}) {
  const calls: string[][] = [];
  const exec: Exec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    return args[0] === "api"
      ? { code: codes.query ?? 0, stdout: pr(), stderr: "" }
      : { code: codes.view ?? 0, stdout: view(over), stderr: "" };
  };
  return { exec, calls };
}

test("merge readiness is refreshed only in monitor", async () => {
  const root = taskRoot("monitor");
  const ready = fakeExec();
  assert.deepEqual(await refreshMergeReady(root, "ship it", "monitor", ready.exec), {
    name: "[Ready] ship it",
    ready: true,
    open: true,
    number: 21,
    url: "https://github.com/acme/widgets/pull/21",
    base: "jk",
  });
  assert.equal(readState(root)?.mergeReady, true);
  assert.deepEqual(ready.calls[0]!.slice(0, 3), ["gh", "pr", "view"]);
  const queries = ready.calls.filter((call) => call[1] === "api");
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0]!.slice(1, 3), ["api", "graphql"]);
  for (const field of ["owner=acme", "name=widgets", "number=21"])
    assert.ok(queries[0]!.includes(field), field);

  const broken = fakeExec({ view: 1 });
  assert.equal(
    (await refreshMergeReady(root, "ship it", "monitor", broken.exec)).name,
    "[Merge] ship it",
  );
  assert.equal(readState(root)?.mergeReady, false);

  const unread = fakeExec({ query: 1 });
  const result = await refreshMergeReady(root, "ship it", "monitor", unread.exec);
  assert.equal(result.name, "[Merge] ship it");
  assert.equal(result.open, true);
  assert.equal(result.ready, false);

  const review = fakeExec();
  assert.equal(
    (await refreshMergeReady(root, "ship it", "review", review.exec)).name,
    "[Review] ship it",
  );
  assert.equal(review.calls.length, 0);
});

test("the readiness check keeps a summary written while it runs", async () => {
  const root = taskRoot("monitor");
  writeState(root, { stage: "monitor", taskName: "ship it", summary: "old" });
  const fake = fakeExec();
  const exec: Exec = async (cmd, args, options) => {
    writeState(root, { ...readState(root)!, summary: "new" });
    return fake.exec(cmd, args, options);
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
    const fake = fakeExec();
    const exec: Exec = async (cmd, args, options) => {
      calls += 1;
      writeState(root, c.saved);
      return fake.exec(cmd, args, options);
    };
    const result = await refreshMergeReady(root, "ship it", "monitor", exec);
    assert.equal(calls, 2);
    assert.deepEqual(result, { name: c.name, ready: false, open: false });
    assert.deepEqual(readState(root), c.saved);
  }
});
