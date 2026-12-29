import { expect, test } from "@playwright/test";
import type { SessionPlanLimit } from "@pi-gui/session-driver";
import { estimatePlanLimit } from "../../src/features/conversation/plan-limit-estimate";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEK_MINUTES = 7 * 24 * 60;
const resetsAtMs = Date.UTC(2026, 0, 15, 12);
const windowStartMs = resetsAtMs - 7 * DAY;

function weekly(usedPercent: number, withReset = true): SessionPlanLimit {
  return {
    windowMinutes: WEEK_MINUTES,
    usedPercent,
    ...(withReset ? { resetsAt: new Date(resetsAtMs).toISOString() } : {}),
  };
}

test("a limit used faster than its window passes runs out before reset", () => {
  const reportedAt = windowStartMs + 3 * DAY;
  expect(estimatePlanLimit(weekly(60), reportedAt, reportedAt)).toEqual({
    kind: "runs-out",
    runsOutAt: reportedAt + 2 * DAY,
    resetsAt: resetsAtMs,
  });
});

test("a limit used slower than its window passes lasts until reset", () => {
  const reportedAt = windowStartMs + 2 * DAY + 21 * HOUR;
  expect(estimatePlanLimit(weekly(22), reportedAt, reportedAt)).toEqual({ kind: "lasts" });
});

test("an unused limit lasts until reset", () => {
  const reportedAt = windowStartMs + DAY;
  expect(estimatePlanLimit(weekly(0), reportedAt, reportedAt)).toEqual({ kind: "lasts" });
});

test("an older reading keeps the pace it was reported at", () => {
  const reportedAt = windowStartMs + 3 * DAY;
  const now = reportedAt + DAY;
  expect(estimatePlanLimit(weekly(60), reportedAt, now)).toEqual({
    kind: "runs-out",
    runsOutAt: reportedAt + 2 * DAY,
    resetsAt: resetsAtMs,
  });
});

test("a reading early in the window gives no estimate", () => {
  const reportedAt = windowStartMs + 10 * HOUR;
  expect(estimatePlanLimit(weekly(5), reportedAt, reportedAt)).toBeUndefined();
});

test("a limit without a reset time gives no estimate", () => {
  const reportedAt = windowStartMs + 3 * DAY;
  expect(estimatePlanLimit(weekly(60, false), reportedAt, reportedAt)).toBeUndefined();
});

test("a limit past its reset gives no estimate", () => {
  const reportedAt = windowStartMs + 3 * DAY;
  expect(estimatePlanLimit(weekly(60), reportedAt, resetsAtMs + 1)).toBeUndefined();
});

test("a reading from an earlier window gives no estimate", () => {
  const reportedAt = windowStartMs - HOUR;
  expect(estimatePlanLimit(weekly(100), reportedAt, windowStartMs + DAY)).toBeUndefined();
});

test("a fully used limit is reported as reached", () => {
  const reportedAt = windowStartMs + 3 * DAY;
  expect(estimatePlanLimit(weekly(100), reportedAt, reportedAt)).toEqual({ kind: "reached" });
});

test("a faster recent pace sets the run-out time", () => {
  const reportedAt = resetsAtMs - 3 * HOUR - 16 * 60_000;
  const limit = {
    ...weekly(99),
    earlier: { usedPercent: 96, reportedAt: new Date(reportedAt - HOUR).toISOString() },
  };
  expect(estimatePlanLimit(limit, reportedAt, reportedAt)).toEqual({
    kind: "runs-out",
    runsOutAt: reportedAt + 30 * 60_000,
    resetsAt: resetsAtMs,
  });
});

test("a one-point rise keeps the average pace", () => {
  const reportedAt = resetsAtMs - 3 * HOUR - 16 * 60_000;
  const limit = {
    ...weekly(99),
    earlier: { usedPercent: 98, reportedAt: new Date(reportedAt - HOUR).toISOString() },
  };
  expect(estimatePlanLimit(limit, reportedAt, reportedAt)).toEqual(
    estimatePlanLimit(weekly(99), reportedAt, reportedAt),
  );
});
