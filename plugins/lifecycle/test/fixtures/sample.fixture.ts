import assert from "node:assert/strict";
import { test } from "node:test";

test("a passing sample", () => {
  assert.equal(1, 1);
});

test("a failing sample", () => {
  assert.equal(1, 2);
});
