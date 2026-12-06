import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLES } from "../src/roles.ts";
import { STAGES } from "../src/stages.ts";
import { notificationDecision } from "../src/notifications.ts";

test("notification decision covers every role and stage", () => {
  for (const role of ROLES) {
    for (const stage of STAGES) {
      for (const notified of [undefined, "monitor" as const]) {
        const decision = notificationDecision(
          { kind: "role", role },
          { stage, taskName: "Quiet task", ...(notified ? { notified } : {}) },
        );
        assert.equal(decision.muted, role !== "lead", `${role} ${stage}`);
        const wantsBody = role === "lead" && stage === "monitor" && !notified;
        assert.equal(decision.body !== undefined, wantsBody, `${role} ${stage} ${notified}`);
        if (decision.body) assert.match(decision.body, /Quiet task/);
      }
    }
  }
  assert.deepEqual(notificationDecision({ kind: "none" }, { stage: "monitor", taskName: "T" }), {
    muted: false,
  });
});
