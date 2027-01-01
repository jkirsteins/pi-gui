import assert from "node:assert/strict";
import { test } from "node:test";
import { missingCredentialMessage } from "../../../packages/session-driver/src/billing.ts";
import { missingSignIn } from "../src/billing.ts";

test("the plugin says what is missing in the driver's words", () => {
  const cases = [
    ["anthropic", "plan"],
    ["anthropic", "extra_usage"],
    ["anthropic", "api"],
    ["openai", "api"],
    ["openai-codex", "plan"],
  ] as const;
  for (const [provider, billing] of cases) {
    assert.equal(missingSignIn(provider, billing), missingCredentialMessage(provider, billing));
  }
});
