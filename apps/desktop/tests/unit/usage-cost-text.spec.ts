import { expect, test } from "@playwright/test";
import type { SessionUsageSnapshot } from "@pi-gui/session-driver";
import { threadCostRows, usageCostText } from "../../contracts/client-core";

const CASES: ReadonlyArray<readonly [number, string]> = [
  [0.125, "$0.13"],
  [0.625, "$0.63"],
  [0.375, "$0.38"],
  [1.005, "$1.00"],
  [2.675, "$2.67"],
  [0.135, "$0.14"],
  [0, "$0.00"],
  [1234.5, "$1234.50"],
];

test("the cost keeps today's toFixed(2) rounding", () => {
  for (const [cost, expected] of CASES) {
    const plain: SessionUsageSnapshot = {
      cache: {},
      totals: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost },
      subscription: false,
    };
    for (const usage of [plain, { ...plain, billing: "api_key" as const }]) {
      expect(usageCostText(usage)).toBe(expected);
      expect(threadCostRows(usage).find((row) => row.label === "Cost")?.value).toBe(expected);
    }
  }
});
