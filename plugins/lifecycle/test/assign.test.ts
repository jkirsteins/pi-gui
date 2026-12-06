import assert from "node:assert/strict";
import { test } from "node:test";
import { changeLockError, nextAssignment, toAssignment, type Assignment } from "../src/assign.ts";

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
