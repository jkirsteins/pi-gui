import { expect, test } from "@playwright/test";
import type { ResponseBilling } from "@pi-gui/session-driver";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  type DesktopHarness,
} from "../helpers/electron-app";

async function showUsage(
  harness: DesktopHarness,
  options: { readonly billing?: ResponseBilling; readonly subscription: boolean },
): Promise<void> {
  const window = await harness.firstWindow();
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  const session = workspace?.sessions.find((entry) => entry.id === state.selectedSessionId);
  if (!workspace || !session) throw new Error("Expected a selected session");
  const sessionRef = { workspaceId: workspace.id, sessionId: session.id };
  const timestamp = new Date().toISOString();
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
        totals: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, cost: 1.5 },
        subscription: options.subscription,
        ...(options.billing ? { billing: options.billing } : {}),
      },
    },
  });
}

async function withHarness(run: (harness: DesktopHarness) => Promise<void>): Promise<void> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("context-meter-billing");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    await createNamedThread(await harness.firstWindow(), "Billing session");
    await run(harness);
  } finally {
    await harness.close();
  }
}

async function rowValue(harness: DesktopHarness, label: string) {
  const window = await harness.firstWindow();
  await window.locator(".context-meter__ring").hover();
  return window
    .locator(".context-meter__card .context-meter__row", { hasText: new RegExp(`^${label}`) })
    .locator(".context-meter__value");
}

test("the card shows the billing type and its cost", async () => {
  await withHarness(async (harness) => {
    const cases: Array<[ResponseBilling, string, string]> = [
      ["plan", "Plan", "Included in plan"],
      ["extra_usage", "Extra usage", "Extra usage"],
      ["api_key", "API key", "$1.50"],
      ["unknown", "Unknown until the next reply", "Unknown"],
    ];
    for (const [billing, billedTo, cost] of cases) {
      await showUsage(harness, { billing, subscription: true });
      await expect(await rowValue(harness, "Billed to")).toHaveText(billedTo);
      await expect(await rowValue(harness, "Cost")).toHaveText(cost);
    }
  });
});

test("a thread without a billing type keeps today's cost row", async () => {
  await withHarness(async (harness) => {
    await showUsage(harness, { subscription: true });
    await expect(await rowValue(harness, "Cost")).toHaveText("Subscription");
    const window = await harness.firstWindow();
    await expect(window.locator(".context-meter__card")).not.toContainText("Billed to");
    await showUsage(harness, { subscription: false });
    await expect(await rowValue(harness, "Cost")).toHaveText("$1.50");
    await expect(window.locator(".context-meter__card")).not.toContainText("Billed to");
  });
});
