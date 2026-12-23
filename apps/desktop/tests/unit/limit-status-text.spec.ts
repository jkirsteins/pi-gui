import { expect, test } from "@playwright/test";
import { limitStatusLines, type ProviderLimitStatus } from "../../contracts/limit-status";

test("the status lines read plainly", () => {
  const now = Date.parse("2026-12-14T14:45:00.000Z");
  const statuses: ProviderLimitStatus[] = [
    {
      provider: "anthropic",
      kind: "extraUsage",
      model: "claude-opus-5-5",
      stoppedThreads: 0,
    },
    { provider: "my-provider", kind: "refused", stoppedThreads: 0 },
    {
      provider: "openai-codex",
      kind: "refused",
      resetsAt: "2026-12-16T09:00:00.000Z",
      stoppedThreads: 1,
    },
    {
      provider: "claude-bridge",
      kind: "refused",
      resetsAt: "2026-12-14T17:00:00.000Z",
      stoppedThreads: 3,
    },
  ];
  expect(limitStatusLines(statuses, now, "en-GB", "UTC")).toEqual([
    {
      tone: "error",
      title: "ChatGPT limit reached",
      detail: "Back on Wednesday at 09:00 (in 1 d 18 h). 1 thread stopped.",
    },
    {
      tone: "error",
      title: "Claude limit reached",
      detail: "Back at 17:00 (in 2 hr 15 min). 3 threads stopped.",
    },
    { tone: "error", title: "my-provider limit reached", detail: "Back time unknown." },
    {
      tone: "warning",
      title: "Claude extra usage is billed",
      detail: "Model: claude-opus-5-5. Responses cost money beyond your plan.",
    },
  ]);
});
