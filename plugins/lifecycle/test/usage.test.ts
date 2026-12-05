import assert from "node:assert/strict";
import { test } from "node:test";
import { readUsage } from "../src/usage.ts";

const P = "anthropic-ratelimit-unified";
// Captured from real responses on 2026-12-05 (bridge and native provider, plan window, no credits).
const planBridge = {
  [`${P}-status`]: "allowed",
  [`${P}-representative-claim`]: "seven_day",
  [`${P}-overage-status`]: "rejected",
  [`${P}-7d-utilization`]: "0.07",
};
const planNative = {
  ...planBridge,
  [`${P}-overage-disabled-reason`]: "out_of_credits",
  [`${P}-7d-status`]: "allowed",
};

test("a response counted against the plan is not extra usage", () => {
  for (const headers of [planBridge, planNative]) {
    const u = readUsage(headers);
    assert.equal(u?.extraUsage, false);
    assert.equal(u?.claim, "seven_day");
  }
});

test("a response whose claim is overage is extra usage", () => {
  const u = readUsage({
    ...planBridge,
    [`${P}-representative-claim`]: "overage",
    [`${P}-overage-status`]: "allowed",
  });
  assert.equal(u?.extraUsage, true);
  assert.match(u?.reason ?? "", /extra usage/i);
});

test("a plan limit that is reached while extra usage is allowed means extra usage is paying", () => {
  for (const overage of ["allowed", "allowed_warning"]) {
    const u = readUsage({
      [`${P}-status`]: "rejected",
      [`${P}-representative-claim`]: "five_hour",
      [`${P}-overage-status`]: overage,
    });
    assert.equal(u?.extraUsage, true, overage);
  }
});

test("a plan limit that is reached with extra usage off is not extra usage", () => {
  const u = readUsage({
    [`${P}-status`]: "rejected",
    [`${P}-representative-claim`]: "five_hour",
    [`${P}-overage-status`]: "rejected",
  });
  assert.equal(u?.extraUsage, false);
});

test("extra usage being available is reported separately from being used", () => {
  assert.equal(
    readUsage({ ...planBridge, [`${P}-overage-status`]: "allowed" })?.extraUsageAvailable,
    true,
  );
  assert.equal(readUsage(planNative)?.extraUsageAvailable, false);
});

test("header names are matched whatever their letter case", () => {
  const u = readUsage({ "Anthropic-RateLimit-Unified-Representative-Claim": "overage" });
  assert.equal(u?.extraUsage, true);
});

test("a response without plan-usage headers says nothing", () => {
  assert.equal(readUsage({ "content-type": "application/json" }), undefined);
  assert.equal(readUsage(undefined), undefined);
});
