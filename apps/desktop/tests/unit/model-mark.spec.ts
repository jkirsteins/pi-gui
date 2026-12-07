import { expect, test } from "@playwright/test";
import { modelMark } from "../../src/features/threads/model-mark";

test("providers map to the Claude mark, the OpenAI mark or none", () => {
  expect(
    ["anthropic", "claude-bridge", "openai", "openai-codex", "kimi-coding", undefined].map(
      modelMark,
    ),
  ).toEqual(["claude", "claude", "openai", "openai", undefined, undefined]);
});
