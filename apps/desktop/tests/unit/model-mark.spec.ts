import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { modelMark } from "../../src/features/threads/model-mark";
import { CLAUDE_LOGO_PATH, OPENAI_LOGO_PATH } from "../../src/features/threads/model-mark-logos";

test("providers map to the Claude mark, the OpenAI mark or the generic mark", () => {
  expect(
    [
      "anthropic",
      "claude-bridge",
      "openai",
      "openai-codex",
      "kimi-coding",
      "openrouter",
      "constructor",
      "__proto__",
      "toString",
      undefined,
    ].map(modelMark),
  ).toEqual([
    "claude",
    "claude",
    "openai",
    "openai",
    "generic",
    "generic",
    "generic",
    "generic",
    "generic",
    "generic",
  ]);
});

test("vendored logo paths are the upstream logos", () => {
  const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
  expect(sha256(CLAUDE_LOGO_PATH)).toBe(
    "7c9c195500ec3caed3a183d8f8758a2252955ee76af691b3fc5c20b3cd8caa58",
  );
  expect(sha256(OPENAI_LOGO_PATH)).toBe(
    "417519aa39cd4e2360a6c20e5ba802c1e3ee6a38eb8220b02ae8523e1897b21f",
  );
});
