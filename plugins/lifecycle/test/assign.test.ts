import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  changeLockError,
  nextAssignment as assign,
  toAssignment,
  type Assignment,
} from "../src/assign.ts";
import type { RoleTable } from "../src/roles.ts";

const table = JSON.parse(
  readFileSync(new URL("../roles.json", import.meta.url), "utf8"),
) as RoleTable;
const nextAssignment = (current: Assignment, input: string) => assign(current, input, table);

const none: Assignment = { kind: "none" };

test("a thread started without a brief leads the task", () => {
  assert.deepEqual(nextAssignment(none, "Please add a greeting").assignment, {
    kind: "role",
    role: "lead",
  });
});

test("a valid brief assigns its role, task and effort", () => {
  const r = nextAssignment(none, "Role: reviewer | Effort: low | Task: bump pi");
  assert.deepEqual(r.assignment, {
    kind: "role",
    role: "reviewer",
    task: "bump pi",
    effort: "low",
  });
  assert.equal(r.brief?.role, "reviewer");
});

test("a bad brief blocks the thread and a later plain message does not make it a lead", () => {
  const blocked = nextAssignment(none, "Role: wizard | Task: x").assignment;
  assert.equal(blocked.kind, "blocked");
  const after = nextAssignment(blocked, "Any update?").assignment;
  assert.equal(after.kind, "blocked");
});

test("a corrected brief clears the block", () => {
  const blocked = nextAssignment(none, "Role: wizard | Task: x").assignment;
  const fixed = nextAssignment(blocked, "Role: reviewer | Effort: low | Task: x").assignment;
  assert.deepEqual(fixed, { kind: "role", role: "reviewer", task: "x", effort: "low" });
});

test("an assigned role never changes, whatever later messages say", () => {
  const lead: Assignment = { kind: "role", role: "lead" };
  assert.equal(nextAssignment(lead, "Role: implementer | Effort: low | Task: x").assignment, lead);
  const worker: Assignment = { kind: "role", role: "reviewer", task: "x" };
  assert.equal(nextAssignment(worker, "hello").assignment, worker);
});

test("a role saved by an older version of the plugin is still understood", () => {
  assert.deepEqual(toAssignment({ role: "implementer", task: "x", effort: "low" }), {
    kind: "role",
    role: "implementer",
    task: "x",
    effort: "low",
  });
  assert.deepEqual(toAssignment({ kind: "blocked", error: "bad" }), {
    kind: "blocked",
    error: "bad",
  });
  assert.deepEqual(toAssignment({ nonsense: true }), { kind: "none" });
});

test("the change cannot be swapped once the design is approved", () => {
  assert.equal(changeLockError({ stage: "design", change: "a" }, "b"), undefined);
  assert.equal(changeLockError({ stage: "build", change: "a" }, "a"), undefined);
  assert.equal(changeLockError({ stage: "build", change: "a" }, undefined), undefined);
  assert.match(changeLockError({ stage: "build", change: "a" }, "b") ?? "", /go back to design/i);
  assert.match(changeLockError({ stage: "review", change: "a" }, "b") ?? "", /go back to design/i);
});

test("a thread that saved a removed role stays blocked and never becomes a lead", () => {
  const restored = toAssignment({ kind: "role", role: "verifier", task: "x" });
  assert.equal(restored.kind, "blocked");
  assert.match(restored.kind === "blocked" ? restored.error : "", /verifier/);
  const after = nextAssignment(restored, "Any update?").assignment;
  assert.equal(after.kind, "blocked");
});

const blockedError = (text: string) => {
  const a = nextAssignment(none, text).assignment;
  assert.equal(a.kind, "blocked");
  return a.kind === "blocked" ? a.error : "";
};

test("a brief that raises effort without a reason is refused and blocks the thread", () => {
  for (const effort of ["high", "medium"]) {
    const error = blockedError(`Role: implementer | Effort: ${effort} | Task: x\n\nDo it.`);
    assert.match(error, new RegExp(effort));
    assert.match(error, /Reason:/);
  }
});

test("a brief that raises effort with a Reason line is accepted", () => {
  const r = nextAssignment(
    none,
    "Role: implementer | Effort: high | Task: x\nReason: the first worker stopped before running the checks\n\nDo it.",
  ).assignment;
  assert.deepEqual(r, { kind: "role", role: "implementer", task: "x", effort: "high" });
});

test("an effort at or below the role's default needs no reason", () => {
  const efforts = [
    ["Role: babysitter | Effort: medium | Task: x", "medium"],
    ["Role: implementer | Effort: low | Task: x", "low"],
    ["Role: implementer | Task: x", undefined],
    ["Role: reviewer | Effort: high | Task: x", "high"],
  ] as const;
  for (const [text, effort] of efforts) {
    const a = nextAssignment(none, text).assignment;
    assert.equal(a.kind, "role", text);
    assert.equal(a.kind === "role" ? a.effort : "?", effort, text);
  }
});

test("the reason is required above each role's own default", () => {
  assert.match(blockedError("Role: reviewer | Effort: xhigh | Task: x"), /xhigh/);
  assert.match(blockedError("Role: babysitter | Effort: high | Task: x"), /high/);
});

test("an empty or misplaced Reason line does not count", () => {
  const header = "Role: implementer | Effort: high | Task: x";
  blockedError(`${header}\nReason:\n\nDo it.`);
  blockedError(`${header}\nReason:   \n`);
  blockedError(`${header}\n\nReason: late`);
  blockedError(`${header}\nDo it.\nReason: late`);
});

test("a Reason line in backticks or bold is still read", () => {
  const header = "Role: implementer | Effort: high | Task: x";
  for (const line of [
    "`Reason: skipped the checks`",
    "**Reason: skipped the checks**",
    "> Reason: skipped the checks",
  ]) {
    const a = nextAssignment(none, `${header}\n${line}\n\nDo it.`).assignment;
    assert.deepEqual(a, { kind: "role", role: "implementer", task: "x", effort: "high" }, line);
  }
});

test("a designer brief at high needs a Reason line and a designer at medium does not", () => {
  const error = blockedError("Role: designer | Effort: high | Task: x");
  assert.match(error, /high/);
  assert.match(error, /Reason:/);
  const withReason = nextAssignment(
    none,
    "Role: designer | Effort: high | Task: x\nReason: the design touches every role and the gate",
  );
  assert.deepEqual(withReason.assignment, {
    kind: "role",
    role: "designer",
    effort: "high",
    task: "x",
  });
  const medium = nextAssignment(none, "Role: designer | Effort: medium | Task: x");
  assert.deepEqual(medium.assignment, {
    kind: "role",
    role: "designer",
    effort: "medium",
    task: "x",
  });
});
