import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { nextAssignment } from "../src/assign.ts";
import { parseBrief, resolveRole, ROLES, sessionName, type RoleTable } from "../src/roles.ts";

const table = JSON.parse(
  readFileSync(new URL("../roles.json", import.meta.url), "utf8"),
) as RoleTable;

test("a brief header on the first line gives role, effort and task", () => {
  assert.deepEqual(parseBrief("Role: implementer | Effort: low | Task: bump pi to 1.8\n\nDo it."), {
    role: "implementer",
    effort: "low",
    task: "bump pi to 1.8",
  });
});

test("effort is optional in the header", () => {
  assert.deepEqual(parseBrief("Role: reviewer | Task: bump pi"), {
    role: "reviewer",
    task: "bump pi",
  });
});

test("text without a header is not a brief", () => {
  assert.equal(parseBrief("Please fix the login bug"), undefined);
});

test("a header that is not on the first line is ignored", () => {
  assert.equal(
    parseBrief("Start a child with:\nRole: reviewer | Effort: low | Task: x"),
    undefined,
  );
});

test("an unknown role is an error, not a silent fallback", () => {
  const r = parseBrief("Role: wizard | Effort: low | Task: x");
  assert.ok(r && "error" in r);
  assert.match(r.error, /wizard/);
});

test("an unknown effort is an error", () => {
  const r = parseBrief("Role: reviewer | Effort: enormous | Task: x");
  assert.ok(r && "error" in r);
  assert.match(r.error, /enormous/);
});

test("a malformed header is an error", () => {
  const r = parseBrief("Role: reviewer, Task: x");
  assert.ok(r && "error" in r);
});

test("no role runs on the Claude Code bridge", () => {
  assert.doesNotMatch(JSON.stringify(table), /claude-bridge/);
});

test("only the reviewer has a fallback model, and it is Opus on anthropic", () => {
  for (const role of ["lead", "designer", "implementer", "babysitter", "gate"] as const) {
    assert.equal(resolveRole(role, table).fallback, undefined, role);
  }
  assert.deepEqual(resolveRole("reviewer", table).fallback, {
    provider: "anthropic",
    modelId: "claude-opus-5-6",
  });
});

test("the designer and the lead run on Opus at medium by default", () => {
  for (const role of ["designer", "lead"] as const) {
    const r = resolveRole(role, table);
    assert.equal(r.provider, "anthropic", role);
    assert.equal(r.modelId, "claude-opus-5-6", role);
    assert.equal(r.effort, "medium", role);
  }
  const high = resolveRole("designer", table, "high");
  assert.equal(high.modelId, "claude-opus-5-6");
  assert.equal(high.effort, "high");
});

test("the babysitter runs on Sonnet at medium and the other roles keep their models", () => {
  assert.deepEqual(Object.keys(table).sort(), [
    "babysitter",
    "designer",
    "gate",
    "implementer",
    "lead",
    "reviewer",
  ]);
  for (const entry of Object.values(table)) {
    assert.deepEqual(
      Object.keys(entry).filter((key) => !["model", "effort", "fallback"].includes(key)),
      [],
    );
  }
  for (const role of ["babysitter", "implementer"] as const) {
    const r = resolveRole(role, table);
    assert.deepEqual(
      [r.provider, r.modelId, r.effort],
      ["anthropic", "claude-sonnet-5-6", role === "implementer" ? "low" : "medium"],
      role,
    );
  }
  const gate = resolveRole("gate", table);
  assert.deepEqual(
    [gate.provider, gate.modelId, gate.effort],
    ["anthropic", "claude-sonnet-5-6", "low"],
  );
  const reviewer = resolveRole("reviewer", table);
  assert.deepEqual(
    [reviewer.provider, reviewer.modelId, reviewer.effort],
    ["openai-codex", "gpt-6.2-sol", "high"],
  );
});

test("a brief's effort replaces the table default but never the model", () => {
  const r = resolveRole("implementer", table, "xhigh");
  assert.equal(r.effort, "xhigh");
  assert.equal(r.modelId, "claude-sonnet-5-6");
});

test("worker threads are named by role and task", () => {
  assert.equal(sessionName("reviewer", "bump pi"), "Reviewer: bump pi");
  assert.equal(sessionName("babysitter", "bump pi"), "PR Babysitter: bump pi");
});

test("the lead thread is named by stage and task", () => {
  assert.equal(sessionName("lead", "bump pi", "design"), "[Design] bump pi");
  assert.equal(sessionName("lead", "bump pi", "pr"), "[PR] bump pi");
});

test("the lead at done is named by how the task ended", () => {
  assert.equal(sessionName("lead", "bump pi", "done"), "[Merged] bump pi");
  assert.equal(
    sessionName("lead", "bump pi", "done", undefined, false, "completed"),
    "[Done] bump pi",
  );
  assert.equal(
    sessionName("lead", "bump pi", "done", undefined, false, "closed"),
    "[Closed] bump pi",
  );
  assert.equal(sessionName("lead", "bump pi", "done", "TASK-9"), "[Merged] TASK-9: bump pi");
});

test("a merge-ready lead is named Ready", () => {
  assert.equal(sessionName("lead", "bump pi", "monitor", undefined, true), "[Ready] bump pi");
  assert.equal(sessionName("lead", "bump pi", "monitor", undefined, false), "[Merge] bump pi");
  assert.equal(sessionName("lead", "bump pi", "monitor"), "[Merge] bump pi");
  assert.equal(sessionName("lead", "bump pi", "review", undefined, true), "[Review] bump pi");
  assert.equal(sessionName("lead", "bump pi", "review", undefined, false), "[Review] bump pi");
});

test("a header wrapped in backticks or bold is still read", () => {
  const want = { role: "reviewer", effort: "low", task: "bump pi" };
  assert.deepEqual(parseBrief("`Role: reviewer | Effort: low | Task: bump pi`\n\nGo."), want);
  assert.deepEqual(parseBrief("**Role: reviewer | Effort: low | Task: bump pi**"), want);
  assert.deepEqual(parseBrief("> Role: reviewer | Effort: low | Task: bump pi"), want);
});

test("the roles are lead, designer, implementer, reviewer and babysitter, with no verifier", () => {
  assert.deepEqual([...ROLES], ["lead", "designer", "implementer", "reviewer", "babysitter"]);
  assert.deepEqual(Object.keys(table).sort(), [...ROLES, "gate"].sort());
});

test("a verifier brief is refused as an unknown role", () => {
  const r = parseBrief("Role: verifier | Effort: medium | Task: x");
  assert.ok(r && "error" in r);
  assert.match(r.error, /verifier/);
  const a = nextAssignment({ kind: "none" }, "Role: verifier | Effort: medium | Task: x", table);
  assert.equal(a.assignment.kind, "blocked");
});
