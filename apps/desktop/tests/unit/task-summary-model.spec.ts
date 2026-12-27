import { expect, test } from "@playwright/test";
import type { ResponseBilling, SessionUsageSnapshot } from "@pi-gui/session-driver";
import type { SessionRecord, WorkspaceRecord } from "../../contracts/desktop-state";
import {
  deriveTaskSummary,
  taskFilesLabel,
} from "../../src/features/task-summary/task-summary-model";

test("the files label says when the count is a lower bound", () => {
  expect(taskFilesLabel(1, true)).toBe("1 file");
  expect(taskFilesLabel(2, true)).toBe("2 files");
  expect(taskFilesLabel(2000, false)).toBe("More than 2000 files");
});

test("the task summary cost follows the billing type", () => {
  const usage = (billing?: ResponseBilling): SessionUsageSnapshot => ({
    cache: {},
    totals: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, cost: 1.5 },
    subscription: true,
    ...(billing ? { billing } : {}),
  });
  const cost = (billing?: ResponseBilling) =>
    deriveTaskSummary({
      selectedWorkspace: { id: "w", name: "w", kind: "primary" } as WorkspaceRecord,
      selectedWorktree: undefined,
      session: { id: "s", title: "t" } as SessionRecord,
      workspaces: [],
      childThreadLinks: [],
      transcript: [],
      usage: usage(billing),
    }).cost;
  expect(cost("plan")).toBe("Included in plan");
  expect(cost("api_key")).toBe("$1.50");
  expect(cost()).toBe("Subscription");
});
