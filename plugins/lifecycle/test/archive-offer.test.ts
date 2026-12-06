import assert from "node:assert/strict";
import { test } from "node:test";
import type { Assignment } from "../src/assign.ts";
import { shouldOfferArchive, type ArchiveOfferInput } from "../src/archive-offer.ts";
import { STAGES } from "../src/stages.ts";

const lead: Assignment = { kind: "role", role: "lead" };

function input(overrides: Partial<ArchiveOfferInput> = {}): ArchiveOfferInput {
  return {
    aborted: false,
    hasUI: true,
    active: true,
    assignment: lead,
    state: { stage: "done" },
    cardOpen: false,
    ...overrides,
  };
}

test("only a lead whose task is at Done is offered the archive", () => {
  for (const stage of STAGES) {
    assert.equal(
      shouldOfferArchive(input({ state: { stage } })),
      stage === "done",
      `lead at ${stage}`,
    );
  }
  const notLeads: [string, Assignment][] = [
    ["a worker", { kind: "role", role: "implementer", task: "x" }],
    ["a thread whose brief could not be read", { kind: "blocked", error: "bad brief" }],
    ["a thread with no role", { kind: "none" }],
  ];
  for (const [name, assignment] of notLeads) {
    assert.equal(shouldOfferArchive(input({ assignment })), false, name);
  }
  assert.equal(shouldOfferArchive(input({ active: false })), false, "outside a task worktree");
  assert.equal(shouldOfferArchive(input()), true);
});

test("a stopped run or a thread without cards gets no archive offer", () => {
  assert.equal(shouldOfferArchive(input({ aborted: true })), false);
  assert.equal(shouldOfferArchive(input({ hasUI: false })), false);
});

test("no second archive offer while one is open", () => {
  assert.equal(shouldOfferArchive(input({ cardOpen: true })), false);
  assert.equal(shouldOfferArchive(input({ cardOpen: false })), true);
});

test("a task kept open is not offered the archive again", () => {
  assert.equal(
    shouldOfferArchive(input({ state: { stage: "done", archiveOffer: "kept" } })),
    false,
  );
});
