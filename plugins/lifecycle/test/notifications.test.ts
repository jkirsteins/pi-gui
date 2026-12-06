import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLES } from "../src/roles.ts";
import { notificationDecision } from "../src/notifications.ts";

test("notification decision covers every role", () => {
  for (const role of ROLES) {
    assert.deepEqual(
      notificationDecision({ kind: "role", role }),
      { muted: role !== "lead" },
      role,
    );
  }
  assert.deepEqual(notificationDecision({ kind: "none" }), { muted: false });
});
