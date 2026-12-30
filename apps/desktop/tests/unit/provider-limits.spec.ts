import { expect, test } from "@playwright/test";
import type { LimitBilling, ProviderLimitState, SessionPlanLimit } from "@pi-gui/session-driver";
import { limitStatusLines, type ProviderLimitStatus } from "../../contracts/limit-status";
import { ProviderLimitTracker } from "../../electron/conversation/provider-limits";

const HOUR = 3_600_000;
const sessionRef = { workspaceId: "w", sessionId: "s" };
const iso = (ms: number) => new Date(ms).toISOString();

function tracked(now: () => number = Date.now) {
  const started: ProviderLimitStatus[] = [];
  const tracker = new ProviderLimitTracker({
    changed: () => undefined,
    started: (status) => started.push(status),
    now,
  });
  const send = (
    provider: string,
    state: ProviderLimitState,
    extra: {
      readonly billing?: LimitBilling;
      readonly resetsAt?: string;
      readonly limits?: readonly SessionPlanLimit[];
    } = { billing: "plan" },
  ) =>
    tracker.handle({
      type: "providerLimit",
      sessionRef,
      timestamp: iso(Date.now()),
      provider,
      model: "m",
      modelName: "M",
      state,
      ...extra,
    });
  const titles = () => limitStatusLines(tracker.statuses(), Date.now()).map((line) => line.title);
  return { tracker, started, send, titles };
}

const fiveHour = (usedPercent: number, resetMs?: number): SessionPlanLimit => ({
  windowMinutes: 300,
  usedPercent,
  ...(resetMs === undefined ? {} : { resetsAt: iso(resetMs) }),
});
const weekly = (usedPercent: number, resetMs: number): SessionPlanLimit => ({
  windowMinutes: 7 * 24 * 60,
  usedPercent,
  resetsAt: iso(resetMs),
});
const approaching = (percent: number) => `Anthropic plan: ${percent}% of 5-hour limit used`;
const approachingWeekly = (percent: number) => `Anthropic plan: ${percent}% of weekly limit used`;

test("the bridge and the built-in provider share one plan status", () => {
  const { tracker, started, send, titles } = tracked();
  const resetsAt = iso(Date.now() + 3 * HOUR);
  send("claude-bridge", "refused", { billing: "plan", resetsAt });
  send("anthropic", "refused", { billing: "plan", resetsAt });
  send("anthropic", "refused", { billing: "apiKey" });
  for (const [sessionId, limitProvider] of [
    ["one", "claude-bridge"],
    ["two", "anthropic"],
  ] as const) {
    tracker.handle({
      type: "runFailed",
      sessionRef: { workspaceId: "w", sessionId },
      timestamp: iso(Date.now()),
      error: { message: "429" },
      limitProvider,
    });
  }
  expect(titles()).toEqual(["Anthropic API key limit reached", "Anthropic plan limit reached"]);
  const lines = limitStatusLines(tracker.statuses(), Date.now());
  expect(lines[0]!.detail).not.toContain("stopped");
  expect(lines[1]!.detail).toContain("2 threads stopped.");
  expect(started).toHaveLength(2);

  send("anthropic", "plan");
  expect(titles()).toEqual(["Anthropic API key limit reached"]);
  tracker.dispose();
});

test("old and repeated readings do not warn again and a new period does", async () => {
  const { tracker, started, send, titles } = tracked();
  const reset = Date.now() + 4_000;
  const read = (provider: string, limit: SessionPlanLimit) =>
    send(provider, "plan", { billing: "plan", limits: [limit] });

  read("claude-bridge", fiveHour(79, reset));
  expect(titles()).toEqual([]);
  read("claude-bridge", fiveHour(80, reset));
  expect(titles()).toEqual([approaching(80)]);
  read("anthropic", fiveHour(85, reset + 120_000));
  expect(titles()).toEqual([approaching(85)]);
  read("claude-bridge", fiveHour(81, reset));
  expect(titles()).toEqual([approaching(85)]);
  read("claude-bridge", fiveHour(90, Date.now() - HOUR));
  expect(titles()).toEqual([approaching(85)]);
  read("claude-bridge", fiveHour(95));
  expect(titles()).toEqual([approaching(95)]);

  await expect.poll(titles, { timeout: reset - Date.now() + 3_000 }).toEqual([]);
  read("anthropic", fiveHour(86, reset + 120_000));
  read("claude-bridge", fiveHour(97));
  expect(titles()).toEqual([]);
  read("claude-bridge", fiveHour(10, reset + 5 * HOUR));
  expect(titles()).toEqual([]);
  read("claude-bridge", fiveHour(83, reset + 5 * HOUR));
  expect(titles()).toEqual([approaching(83)]);
  expect(started.map((status) => status.usedPercent)).toEqual([80, 83]);
  tracker.dispose();

  const both = tracked();
  both.send("anthropic", "plan", {
    billing: "plan",
    limits: [fiveHour(80, Date.now() + HOUR), weekly(80, Date.now() + 48 * HOUR)],
  });
  expect(both.titles()).toEqual([approaching(80), approachingWeekly(80)]);
  expect(both.started).toHaveLength(2);
  both.tracker.dispose();
});

test("a limit that other threads clear and reach again notifies once", () => {
  const { tracker, started, send, titles } = tracked();
  const reset = Date.now() + 3 * HOUR;
  const limits = (percent: number) => [
    fiveHour(percent, reset),
    weekly(85, Date.now() + 48 * HOUR),
  ];
  const plan = (percent: number) =>
    send("claude-bridge", "plan", { billing: "plan", limits: limits(percent) });
  const refused = () =>
    send("claude-bridge", "refused", {
      billing: "plan",
      resetsAt: iso(reset),
      limits: limits(100),
    });
  const extraUsage = () =>
    send("claude-bridge", "extraUsage", { billing: "plan", limits: limits(100) });
  const reached = ["Anthropic plan limit reached", approachingWeekly(85)];
  const extra = ["Anthropic extra usage is billed", approachingWeekly(85)];

  plan(90);
  refused();
  expect(titles()).toEqual(reached);
  plan(90);
  refused();
  expect(titles()).toEqual(reached);
  extraUsage();
  expect(titles()).toEqual(extra);
  plan(100);
  extraUsage();
  expect(titles()).toEqual(extra);
  expect(started.map((status) => `${status.kind}:${status.windowMinutes ?? ""}`)).toEqual([
    "approaching:300",
    "approaching:10080",
    "refused:",
    "extraUsage:",
  ]);
  tracker.dispose();
});

test("a late refusal of a period that ended does not notify again", () => {
  let now = Date.now();
  const { tracker, started, send } = tracked(() => now);
  const reset = now + HOUR;
  send("claude-bridge", "refused", { billing: "plan", resetsAt: iso(reset) });
  send("claude-bridge", "plan");
  now = reset + 1_000;
  send("claude-bridge", "refused", { billing: "plan", resetsAt: iso(reset + 60_000) });
  expect(started).toHaveLength(1);
  tracker.dispose();
});

test("only a refusal with a new and later reset replaces the reached line and notifies", () => {
  const { tracker, started, send } = tracked();
  const reset = Date.now() + HOUR;
  const refuse = (resetMs: number) =>
    send("claude-bridge", "refused", { billing: "plan", resetsAt: iso(resetMs) });
  const week = reset + 48 * HOUR;
  refuse(reset);
  refuse(week);
  refuse(Date.now() - HOUR);
  refuse(reset);
  expect(tracker.statuses().map((status) => status.resetsAt)).toEqual([iso(week)]);
  expect(started.map((status) => status.resetsAt)).toEqual([iso(reset), iso(week)]);
  tracker.dispose();
});

test("a provider named like the old plan key is its own account", () => {
  const { tracker, send, titles } = tracked();
  send("claude-bridge", "refused", { billing: "plan", resetsAt: iso(Date.now() + HOUR) });
  send("anthropic-plan", "plan", {});
  expect(titles()).toEqual(["Anthropic plan limit reached"]);
  tracker.dispose();
});
