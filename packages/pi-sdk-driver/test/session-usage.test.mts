import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";
import {
  classifyProviderResponse,
  createPlanLimitsExtension,
  parsePlanLimitHeaders,
} from "../dist/session-usage.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

const REQUEST_STARTED_AT = Date.parse("2026-09-24T12:00:00.000Z");

const reply: StreamFunction = (model) => {
  const stream = createAssistantMessageEventStream();
  const message: AssistantMessage = {
    role: "assistant",
    content: [{ type: "text", text: "done" }],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 200,
      output: 50,
      cacheRead: 9000,
      cacheWrite: 800,
      totalTokens: 10050,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0.25 },
    },
    stopReason: "stop",
    timestamp: REQUEST_STARTED_AT,
  };
  stream.push({ type: "start", partial: { ...message, content: [] } });
  stream.push({ type: "done", reason: "stop", message });
  return stream;
};

async function runOneTurn(t: TestContext, promptCache: Record<string, number> | undefined) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-session-usage-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(cwd);
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  const previousRetention = process.env.PI_CACHE_RETENTION;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  delete process.env.PI_CACHE_RETENTION;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    if (previousRetention !== undefined) process.env.PI_CACHE_RETENTION = previousRetention;
  });
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("session usage tests must never use the network");
  });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], cacheWarming: "off", compaction: { reserveTokens: 16000 } }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "usage-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [
            {
              id: "scripted",
              input: ["text"],
              contextWindow: 128000,
              maxTokens: 4096,
              ...(promptCache ? { promptCache } : {}),
            },
            {
              id: "other",
              input: ["text"],
              contextWindow: 64000,
              maxTokens: 4096,
              ...(promptCache ? { promptCache } : {}),
            },
          ],
        },
      },
    }),
  );

  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (options) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback({ ...options, tools: [] });
      runtime.session.agent.streamFunction = reply;
      return runtime;
    },
  });
  const snapshot = await driver.createSession(
    { workspaceId: "usage-workspace", path: cwd },
    { initialModel: { provider: "usage-test", modelId: "scripted" } },
  );
  const events: SessionDriverEvent[] = [];
  const completed = new Promise<Extract<SessionDriverEvent, { type: "runCompleted" }>>(
    (resolve) => {
      const unsubscribe = driver.subscribe(snapshot.ref, (event) => {
        events.push(event);
        if (event.type === "runCompleted") resolve(event);
      });
      t.after(async () => {
        unsubscribe();
        await driver.closeSession(snapshot.ref);
      });
    },
  );
  await driver.sendUserMessage(snapshot.ref, { text: "hello" });
  return { driver, opened: snapshot, completed: await completed, events };
}

await test("a fresh session reports its context window before any turn", async (t) => {
  const { opened } = await runOneTurn(t, undefined);
  assert.equal(opened.usage?.context?.contextWindow, 128000);
  assert.equal(opened.usage?.lastTurn, undefined);
  assert.deepEqual(opened.usage?.cache, {});
});

await test("a completed turn reports pi's context, cache and totals", async (t) => {
  const { completed } = await runOneTurn(t, { short: 300 });
  const usage = completed.snapshot.usage;
  assert.ok(usage);
  assert.ok(usage.context);
  // pi counts the last reply's input + output + cache read + cache write.
  assert.equal(usage.context.tokens, 10050);
  assert.equal(usage.context.contextWindow, 128000);
  assert.equal(usage.context.compactAtTokens, 128000 - 16000);
  assert.deepEqual(usage.lastTurn, { input: 200, output: 50, cacheRead: 9000, cacheWrite: 800 });
  assert.deepEqual(usage.totals, {
    input: 200,
    output: 50,
    cacheRead: 9000,
    cacheWrite: 800,
    cost: 0.25,
  });
  assert.equal(usage.subscription, false);
  // The cache entry lapses one lifetime after the request that last touched it.
  assert.deepEqual(usage.cache, {
    lifetimeSeconds: 300,
    expiresAt: new Date(REQUEST_STARTED_AT + 300_000).toISOString(),
  });
});

await test("switching models drops the old model's cache expiry", async (t) => {
  const { driver, completed, events } = await runOneTurn(t, { short: 300 });
  await driver.setSessionModel(completed.sessionRef, { provider: "usage-test", modelId: "other" });
  const latest = events.filter((event) => event.type === "sessionUpdated").at(-1);
  assert.ok(latest?.type === "sessionUpdated");
  assert.equal(latest.snapshot.usage?.context?.contextWindow, 64000);
  // The last reply was the other model's, so nothing is cached for this one.
  assert.deepEqual(latest.snapshot.usage?.cache, { lifetimeSeconds: 300 });
});

await test("a model without a declared cache lifetime reports unknown expiry", async (t) => {
  const { completed } = await runOneTurn(t, undefined);
  assert.deepEqual(completed.snapshot.usage?.cache, {});
});

await test("Codex plan-limit headers parse into windows", () => {
  // Shape captured from a live ChatGPT-subscription Codex response.
  const limits = parsePlanLimitHeaders({
    "x-codex-plan-type": "pro",
    "x-codex-primary-used-percent": "72",
    "x-codex-primary-window-minutes": "10080",
    "x-codex-primary-reset-at": "1790416878",
    "x-codex-primary-reset-after-seconds": "144545",
    "x-codex-secondary-used-percent": "0",
    "x-codex-secondary-window-minutes": "0",
    "x-codex-secondary-reset-at": "",
  });
  assert.deepEqual(limits, [
    {
      windowMinutes: 10080,
      usedPercent: 72,
      resetsAt: new Date(1790416878 * 1000).toISOString(),
    },
  ]);
});

await test("Claude unified limit headers parse as percentages", () => {
  const limits = parsePlanLimitHeaders({
    "Anthropic-Ratelimit-Unified-5h-Utilization": "0.41",
    "anthropic-ratelimit-unified-5h-reset": "1790416878",
  });
  assert.equal(limits.length, 1);
  assert.equal(limits[0]?.windowMinutes, 300);
  assert.ok(Math.abs((limits[0]?.usedPercent ?? 0) - 41) < 1e-9);
});

await test("responses without plan headers report nothing", () => {
  assert.deepEqual(parsePlanLimitHeaders({ "content-type": "text/event-stream" }), []);
});

await test("a rejected status marks the claimed window as reached", () => {
  const limits = parsePlanLimitHeaders({
    "anthropic-ratelimit-unified-status": "rejected",
    "anthropic-ratelimit-unified-representative-claim": "seven_day",
    "anthropic-ratelimit-unified-reset": "1790500000",
    "anthropic-ratelimit-unified-5h-utilization": "0.4",
    "anthropic-ratelimit-unified-5h-reset": "1790416878",
  });
  assert.equal(limits.length, 2);
  assert.equal(limits[0]?.windowMinutes, 300);
  assert.ok(Math.abs((limits[0]?.usedPercent ?? 0) - 40) < 1e-9);
  assert.equal(limits[0]?.resetsAt, new Date(1790416878 * 1000).toISOString());
  assert.deepEqual(limits[1], {
    windowMinutes: 10080,
    usedPercent: 100,
    resetsAt: new Date(1790500000 * 1000).toISOString(),
  });
});

await test("a rejected claim without a usable unified reset uses the window's own reset", () => {
  const base = {
    "anthropic-ratelimit-unified-status": "rejected",
    "anthropic-ratelimit-unified-representative-claim": "five_hour",
    "anthropic-ratelimit-unified-5h-reset": "1790500000",
  };
  const expected = [
    { windowMinutes: 300, usedPercent: 100, resetsAt: new Date(1790500000 * 1000).toISOString() },
  ];
  assert.deepEqual(parsePlanLimitHeaders(base), expected);
  assert.deepEqual(
    parsePlanLimitHeaders({
      ...base,
      "anthropic-ratelimit-unified-reset": "1e20",
      "anthropic-ratelimit-unified-5h-utilization": "0.99",
    }),
    expected,
  );
});

async function driveExtension() {
  const readings = new Map<string, import("@pi-gui/session-driver").SessionPlanLimits[]>();
  const published: import("@pi-gui/session-driver").SessionPlanLimits[] = [];
  const reports: import("../dist/session-usage.js").ProviderLimitReport[] = [];
  let nowMs = 0;
  let respond: (event: unknown, context: unknown) => void = () => {};
  await createPlanLimitsExtension({
    workspace: { workspaceId: "w", path: "/w", displayName: "w" },
    readings,
    onPlanLimits: (limits) => published.push(limits),
    onProviderLimit: (_ref, _provider, report) => {
      if (report) reports.push(report);
    },
    onResponseBilling: () => {},
    now: () => nowMs,
  })({ on: (_event: string, handler: typeof respond) => (respond = handler) } as never);
  return {
    readings,
    published,
    reports,
    send(
      at: number,
      status: number,
      headers: Record<string, string>,
      model: { provider: string; id: string; name?: string } = { provider: "anthropic", id: "m" },
      oauth = false,
    ) {
      nowMs = at;
      respond(
        { type: "after_provider_response", status, headers },
        {
          model,
          modelRegistry: { isUsingOAuth: () => oauth },
          sessionManager: { getSessionId: () => "s" },
        },
      );
    },
  };
}

await test("a rejected status without a claim gives no reading", async () => {
  assert.deepEqual(parsePlanLimitHeaders({ "anthropic-ratelimit-unified-status": "rejected" }), []);
  const driver = await driveExtension();
  driver.send(Date.parse("2026-09-24T13:00:00.000Z"), 200, {
    "anthropic-ratelimit-unified-7d-utilization": "0.4",
  });
  driver.send(Date.parse("2026-09-24T13:01:00.000Z"), 429, {
    "anthropic-ratelimit-unified-status": "rejected",
  });
  assert.equal(driver.published.length, 1);
  assert.equal(driver.readings.get("anthropic")?.length, 1);
});

await test("each limit carries the oldest reading of the last hour", async () => {
  const base = Date.parse("2026-09-24T13:00:00.000Z");
  const driver = await driveExtension();
  for (const [minutesAgo, utilization] of [
    [70, "0.90"],
    [50, "0.96"],
    [10, "0.98"],
  ] as const) {
    driver.send(base - minutesAgo * 60_000, 200, {
      "anthropic-ratelimit-unified-7d-utilization": utilization,
    });
  }
  driver.send(base, 200, {
    "anthropic-ratelimit-unified-5h-utilization": "0.10",
    "anthropic-ratelimit-unified-7d-utilization": "0.99",
  });
  const latest = driver.published.at(-1);
  const five = latest?.limits.find((limit) => limit.windowMinutes === 300);
  const week = latest?.limits.find((limit) => limit.windowMinutes === 10080);
  assert.deepEqual(
    latest?.limits.map((limit) => limit.windowMinutes),
    [300, 10080],
  );
  assert.ok(five);
  assert.ok(week);
  assert.ok(Math.abs(five.usedPercent - 10) < 1e-9);
  assert.ok(Math.abs(week.usedPercent - 99) < 1e-9);
  assert.equal(five.earlier, undefined);
  assert.equal(week.earlier?.reportedAt, new Date(base - 50 * 60_000).toISOString());
  assert.ok(Math.abs((week.earlier?.usedPercent ?? 0) - 96) < 1e-9);
});

await test("a built-in anthropic plan thread reports limits and readings", async () => {
  const P = "anthropic-ratelimit-unified-";
  const base = Date.parse("2026-12-14T14:45:00.000Z");
  const resetSeconds = Math.floor(base / 1000) + 3 * 3600;
  const model = { provider: "anthropic", id: "claude-opus-5-5", name: "Claude Opus 5.5" };
  const driver = await driveExtension();
  driver.send(
    base,
    200,
    {
      [`${P}status`]: "allowed",
      [`${P}representative-claim`]: "seven_day",
      [`${P}7d-utilization`]: "0.4",
      [`${P}7d-reset`]: String(resetSeconds + 86400),
    },
    model,
    true,
  );
  driver.send(
    base + 1000,
    200,
    { [`${P}status`]: "allowed", [`${P}representative-claim`]: "overage" },
    model,
    true,
  );
  driver.send(
    base + 2000,
    429,
    {
      [`${P}status`]: "rejected",
      [`${P}representative-claim`]: "seven_day",
      [`${P}reset`]: String(resetSeconds),
      [`${P}7d-utilization`]: "0.99",
    },
    model,
    true,
  );
  const resetIso = new Date(resetSeconds * 1000).toISOString();
  assert.deepEqual(driver.reports, [
    {
      provider: "anthropic",
      model: model.id,
      modelName: model.name,
      billing: "plan",
      state: "plan",
      limits: [
        {
          windowMinutes: 10080,
          usedPercent: 40,
          resetsAt: new Date((resetSeconds + 86400) * 1000).toISOString(),
        },
      ],
    },
    {
      provider: "anthropic",
      model: model.id,
      modelName: model.name,
      billing: "plan",
      state: "extraUsage",
    },
    {
      provider: "anthropic",
      model: model.id,
      modelName: model.name,
      billing: "plan",
      state: "refused",
      resetsAt: resetIso,
      limits: [{ windowMinutes: 10080, usedPercent: 100, resetsAt: resetIso }],
    },
  ]);
  const weekly = driver.published.map((entry) =>
    entry.limits.filter((limit) => limit.windowMinutes === 10080).map((limit) => limit.usedPercent),
  );
  assert.ok(Math.abs((weekly[0]?.[0] ?? 0) - 40) < 1e-9);
  assert.equal(weekly.at(-1)?.[0], 100);
  assert.equal(
    driver.published.at(-1)?.limits.find((l) => l.windowMinutes === 10080)?.resetsAt,
    resetIso,
  );
});

await test("limit reports take the billing type from the response, else from the sign-in", async () => {
  const driver = await driveExtension();
  const cases: [string, Record<string, string>, boolean][] = [
    ["openai", { "x-ratelimit-limit-requests": "100" }, true],
    ["anthropic", {}, false],
    ["anthropic", {}, true],
    ["openai-codex", {}, true],
    ["claude-bridge", {}, false],
    ["my-provider", {}, false],
  ];
  cases.forEach(([provider, headers, oauth], index) =>
    driver.send(index * 1000, 429, headers, { provider, id: "m1", name: "" }, oauth),
  );
  assert.deepEqual(
    driver.reports.map((report) => report.billing),
    ["apiKey", "apiKey", "plan", "plan", "plan", undefined],
  );
  assert.ok(driver.reports.every((report) => report.modelName === "m1"));
});

await test("provider responses are classified for limits", () => {
  const P = "anthropic-ratelimit-unified-";
  const now = Date.parse("2026-12-14T14:45:00.000Z");
  const resetSeconds = Math.floor(now / 1000) + 3 * 3600;
  const resetIso = new Date(resetSeconds * 1000).toISOString();
  const reset = String(resetSeconds);
  const cases: [number, Record<string, string>, unknown][] = [
    [429, { [`${P}reset`]: reset }, { state: "refused", resetsAt: resetIso }],
    [
      429,
      { "Retry-After": "120" },
      { state: "refused", resetsAt: new Date(now + 120_000).toISOString() },
    ],
    [
      200,
      {
        [`${P}status`]: "rejected",
        [`${P}representative-claim`]: "five_hour",
        [`${P}reset`]: reset,
        [`${P}overage-status`]: "rejected",
      },
      { state: "refused", resetsAt: resetIso },
    ],
    [
      200,
      { [`${P}status`]: "rejected", [`${P}overage-status`]: "allowed" },
      { state: "extraUsage" },
    ],
    [200, { [`${P}representative-claim`]: "overage" }, { state: "extraUsage" }],
    [
      200,
      { [`${P}status`]: "allowed", [`${P}representative-claim`]: "seven_day" },
      { state: "plan" },
    ],
    [200, { "content-type": "application/json" }, { state: "served" }],
    [500, {}, undefined],
  ];
  for (const [status, headers, expected] of cases) {
    assert.deepEqual(classifyProviderResponse(status, headers, now), expected);
  }
});

await test("a model's weekly limit is not reported as the plan's weekly window", async () => {
  const P = "anthropic-ratelimit-unified-";
  const base = Date.parse("2026-12-14T14:45:00.000Z");
  const week = base / 1000 + 86400;
  const opus = base / 1000 + 2 * 86400;
  const driver = await driveExtension();
  driver.send(
    base,
    200,
    {
      [`${P}status`]: "rejected",
      [`${P}representative-claim`]: "seven_day_opus",
      [`${P}reset`]: String(opus),
      [`${P}7d-utilization`]: "0.85",
      [`${P}7d-reset`]: String(week),
    },
    { provider: "claude-bridge", id: "opus" },
  );
  assert.deepEqual(driver.reports[0]?.limits, [
    { windowMinutes: 10080, usedPercent: 85, resetsAt: new Date(week * 1000).toISOString() },
  ]);
  assert.deepEqual(driver.published[0]?.limits, [
    { windowMinutes: 10080, usedPercent: 100, resetsAt: new Date(opus * 1000).toISOString() },
  ]);
});
