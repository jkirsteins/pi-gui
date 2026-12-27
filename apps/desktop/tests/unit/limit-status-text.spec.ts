import { expect, test } from "@playwright/test";
import { limitStatusLines, type ProviderLimitStatus } from "../../contracts/limit-status";

test("the status lines read plainly", () => {
  const now = Date.parse("2026-12-14T14:45:00.000Z");
  const statuses: ProviderLimitStatus[] = [
    {
      provider: "claude-bridge",
      kind: "refused",
      billing: "plan",
      resetsAt: "2026-12-14T17:00:00.000Z",
      stoppedThreads: 3,
    },
    {
      provider: "openai-codex",
      kind: "refused",
      billing: "plan",
      resetsAt: "2026-12-16T09:00:00.000Z",
      stoppedThreads: 1,
    },
    { provider: "openai", kind: "refused", billing: "apiKey", stoppedThreads: 0 },
    { provider: "my-provider", kind: "refused", stoppedThreads: 0 },
    {
      provider: "anthropic",
      kind: "extraUsage",
      billing: "plan",
      modelName: "Claude Opus 5.5",
      stoppedThreads: 0,
    },
  ];
  expect(limitStatusLines(statuses, now, "en-GB", "UTC")).toEqual([
    {
      tone: "error",
      title: "Anthropic plan limit reached",
      detail: "Back at 17:00 (in 2 hr 15 min). 3 threads stopped.",
    },
    { tone: "error", title: "my-provider limit reached", detail: "Back time unknown." },
    { tone: "error", title: "OpenAI API key limit reached", detail: "Back time unknown." },
    {
      tone: "error",
      title: "OpenAI plan limit reached",
      detail: "Back on Wednesday at 09:00 (in 1 d 18 h). 1 thread stopped.",
    },
    {
      tone: "warning",
      title: "Anthropic extra usage is billed",
      detail: "Model: Claude Opus 5.5. Responses cost money beyond your plan.",
    },
  ]);
});
