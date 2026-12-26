import assert from "node:assert/strict";
import { test } from "node:test";
import { crateErrors } from "./check-client-core-owner.mjs";

test("the shared core sits under both surfaces and depends on neither", () => {
  assert.deepEqual(crateErrors(process.cwd()), []);
});
