import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionPlanLimit } from "@pi-gui/session-driver";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  startThreadFromSurface,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";

const DAY = 24 * 60 * 60 * 1000;
const WEEK_MINUTES = 7 * 24 * 60;

async function showPlanLimits(
  harness: DesktopHarness,
  window: Page,
  options: { readonly usedPercent: number; readonly elapsedMs: number },
): Promise<void> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  const session = workspace?.sessions.find((entry) => entry.id === state.selectedSessionId);
  if (!workspace || !session) throw new Error("Expected a selected session");
  const sessionRef = { workspaceId: workspace.id, sessionId: session.id };
  const now = Date.now();
  const limit: SessionPlanLimit = {
    windowMinutes: WEEK_MINUTES,
    usedPercent: options.usedPercent,
    resetsAt: new Date(now - options.elapsedMs + 7 * DAY).toISOString(),
  };
  const timestamp = new Date(now).toISOString();
  await emitTestSessionEvent(harness, {
    type: "sessionUpdated",
    sessionRef,
    timestamp,
    snapshot: {
      ref: sessionRef,
      workspace: { workspaceId: workspace.id, path: workspace.path, displayName: workspace.name },
      title: session.title,
      status: "idle",
      updatedAt: timestamp,
      usage: {
        context: { tokens: 1000, contextWindow: 200_000 },
        cache: {},
        totals: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, cost: 0 },
        subscription: true,
        planLimits: { provider: "anthropic", limits: [limit], reportedAt: timestamp },
      },
    },
  });
}

async function openCard(harness: DesktopHarness, options: Parameters<typeof showPlanLimits>[2]) {
  const window = await harness.firstWindow();
  await createNamedThread(window, "Plan limits session");
  await showPlanLimits(harness, window, options);
  await window.locator(".context-meter__ring").hover();
  const card = window.locator(".context-meter__card");
  await expect(card).toContainText("of weekly limit");
  return card;
}

async function withHarness(run: (harness: DesktopHarness) => Promise<void>): Promise<void> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("context-meter-plan-limits");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    await run(harness);
  } finally {
    await harness.close();
  }
}

test("the card warns when a plan limit runs out before reset", async () => {
  await withHarness(async (harness) => {
    const card = await openCard(harness, { usedPercent: 60, elapsedMs: 3 * DAY });
    const note = card.locator(".context-meter__note", { hasText: "At this pace" });
    await expect(note).toHaveText(
      /^At this pace: out in (1 d 23 h|2 d 0 h), (1 d 23 h|2 d 0 h) before reset$/,
    );
    await expect(note).toHaveAttribute("data-tone", "warning");
  });
});

test("the card says when a plan limit lasts until reset", async () => {
  await withHarness(async (harness) => {
    const card = await openCard(harness, { usedPercent: 22, elapsedMs: 3 * DAY });
    const note = card.locator(".context-meter__note", { hasText: "At this pace" });
    await expect(note).toHaveText("At this pace: lasts until reset");
    await expect(note).not.toHaveAttribute("data-tone", "warning");
  });
});

test("the card says when a plan limit is reached", async () => {
  await withHarness(async (harness) => {
    const card = await openCard(harness, { usedPercent: 100, elapsedMs: 3 * DAY });
    await expect(card.locator(".context-meter__note", { hasText: "Limit reached" })).toBeVisible();
    await expect(card).not.toContainText("At this pace");
  });
});

test("the card shows no estimate early in a window", async () => {
  await withHarness(async (harness) => {
    const card = await openCard(harness, { usedPercent: 5, elapsedMs: 10 * 60 * 60 * 1000 });
    await expect(card).toContainText("5% of weekly limit");
    await expect(card).not.toContainText("At this pace");
    await expect(card).not.toContainText("Limit reached");
  });
});

const refusingProviderSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

let calls = 0;

export default function refusingProvider(pi) {
  pi.registerProvider("plan-limit-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "plan-limit-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, _context, options) {
      calls += 1;
      const refused = calls > 1;
      const nowSeconds = Math.floor(Date.now() / 1000);
      const headers = refused
        ? {
            "anthropic-ratelimit-unified-status": "rejected",
            "anthropic-ratelimit-unified-representative-claim": "seven_day",
            "anthropic-ratelimit-unified-reset": String(nowSeconds + 3 * 3600),
            "anthropic-ratelimit-unified-7d-utilization": "0.99",
          }
        : {
            "anthropic-ratelimit-unified-status": "allowed",
            "anthropic-ratelimit-unified-representative-claim": "seven_day",
            "anthropic-ratelimit-unified-7d-utilization": "0.4",
            "anthropic-ratelimit-unified-7d-reset": String(nowSeconds + 3 * 86400),
          };
      options?.onResponse?.({ status: refused ? 429 : 200, headers }, model);
      const text = "Done.";
      const message = {
        role: "assistant",
        content: refused ? [] : [{ type: "text", text }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: refused ? "error" : "stop",
        ...(refused ? { errorMessage: "429 rate_limit_error" } : {}),
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      if (refused) {
        stream.push({ type: "error", reason: "error", error: message });
      } else {
        stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
        stream.push({ type: "done", reason: "stop", message });
      }
      return stream;
    },
  });
}
`;

test("a refused request shows its plan limit as reached", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("context-meter-refused");
  await writeProjectExtension(workspacePath, "a-provider.ts", refusingProviderSource);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "plan-limit-test",
      defaultModel: "scripted",
      enabledModels: ["plan-limit-test/scripted"],
      packages: [],
      retry: { enabled: false },
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await startThreadFromSurface(window, { prompt: "first request" });
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(1, { timeout: 60_000 });
    await window.locator(".context-meter__ring").hover();
    const weeklyRow = window
      .locator(".context-meter__card")
      .locator(".context-meter__row", { hasText: "of weekly limit" });
    await expect(weeklyRow.locator("span").first()).toHaveText("40% of weekly limit");

    await window.getByTestId("composer").click();
    await window.keyboard.type("second request");
    await window.keyboard.press("Enter");

    const card = window.locator(".context-meter__card");
    await expect(async () => {
      await window.locator(".context-meter__ring").hover();
      await expect(weeklyRow.locator("span").first()).toHaveText("100% of weekly limit", {
        timeout: 1_000,
      });
    }).toPass({ timeout: 60_000 });
    await expect(weeklyRow).toHaveCount(1);
    await expect(weeklyRow.locator(".context-meter__value")).toHaveText(
      /^resets in (2 hr 59|3 hr 0) min$/,
    );
    await expect(card.locator(".context-meter__note", { hasText: "Limit reached" })).toBeVisible();
    await expect(card).not.toContainText("At this pace");
  } finally {
    await harness.close();
  }
});
