import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionQueuedMessage, SessionRef } from "@pi-gui/session-driver";
import { desktopIpc } from "../../contracts/ipc";
import {
  createNamedThread,
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  getSelectedTranscript,
  getTimelineScrollMetrics,
  installIpcInvokeControl,
  jumpTimelineToBottom,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  reloadDesktopRenderer,
  scrollTimelineAwayFromBottom,
  seedAgentDir,
  seedTranscriptMessages,
  selectSession,
  streamAssistantDeltas,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";
import { answerCard, askWithRecord } from "../helpers/question-cards";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

const longRow = (index: number) => `Jump row ${index} `.repeat(20);

async function remaining(window: Page): Promise<number> {
  return (await getTimelineScrollMetrics(window)).remainingFromBottom;
}

async function seedLongThread(harness: Harness, window: Page, title: string): Promise<void> {
  await createNamedThread(window, title);
  await seedTranscriptMessages(harness, window, { count: 60, textFactory: longRow });
  await jumpTimelineToBottom(window);
  await expect.poll(() => remaining(window), { timeout: 20_000 }).toBeLessThanOrEqual(2);
  await expect
    .poll(async () => (await getTimelineScrollMetrics(window)).scrollHeight)
    .toBeGreaterThan(3000);
}

async function scrollUp(window: Page): Promise<void> {
  await scrollTimelineAwayFromBottom(window, 900);
  await expect.poll(() => remaining(window), { timeout: 20_000 }).toBeGreaterThan(300);
}

async function selectedRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

test("the jump button shows away from the bottom and hides at the bottom", async () => {
  test.setTimeout(300_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("timeline-jump-button")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await seedLongThread(harness, window, "Long jump thread");
    const jump = window.getByTestId("timeline-jump");
    await expect(jump).toHaveCount(0);

    await scrollUp(window);
    await expect(jump).toHaveText("Jump to latest");
    const paneBox = await window.getByTestId("timeline-pane").boundingBox();
    const jumpBox = await jump.boundingBox();
    expect(paneBox && jumpBox).toBeTruthy();
    if (paneBox && jumpBox) {
      expect(jumpBox.x).toBeGreaterThanOrEqual(paneBox.x);
      expect(jumpBox.y).toBeGreaterThanOrEqual(paneBox.y);
      expect(jumpBox.x + jumpBox.width).toBeLessThanOrEqual(paneBox.x + paneBox.width + 1);
      expect(jumpBox.y + jumpBox.height).toBeLessThanOrEqual(paneBox.y + paneBox.height + 1);
    }

    await scrollTimelineAwayFromBottom(window, 20);
    await expect.poll(() => remaining(window), { timeout: 20_000 }).toBeGreaterThan(5);
    expect(await remaining(window)).toBeLessThanOrEqual(40);
    await expect(jump).toHaveCount(0);

    await scrollUp(window);
    const before = (await getTimelineScrollMetrics(window)).scrollTop;
    await streamAssistantDeltas(harness, window, ["first ", "second ", "third "]);
    await expect(jump).toHaveText("New activity below");
    expect(
      Math.abs((await getTimelineScrollMetrics(window)).scrollTop - before),
    ).toBeLessThanOrEqual(12);

    const landed = await jump.evaluate(async (button) => {
      (button as HTMLButtonElement).click();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const pane = document.querySelector<HTMLDivElement>("[data-testid='timeline-pane']");
      return pane ? pane.scrollHeight - pane.scrollTop - pane.clientHeight : -1;
    });
    expect(landed).toBeGreaterThanOrEqual(0);
    expect(landed).toBeLessThanOrEqual(2);
    await expect(jump).toHaveCount(0);

    await createNamedThread(window, "Other jump thread");
    await selectSession(window, "Long jump thread");
    await jumpTimelineToBottom(window);
    await scrollUp(window);
    await selectSession(window, "Other jump thread");
    await selectSession(window, "Long jump thread");
    await expect(jump).toHaveText("Jump to latest");

    await createNamedThread(window, "Short jump thread");
    await seedTranscriptMessages(harness, window, { count: 3 });
    await expect(window.getByTestId("transcript")).toContainText("seeded transcript row 2");
    await expect(jump).toHaveCount(0);
    await createNamedThread(window, "Empty jump thread");
    await expect(jump).toHaveCount(0);

    await installIpcInvokeControl(harness, desktopIpc.selectedTranscriptRequest, {
      mode: "reject",
    });
    await reloadDesktopRenderer(window);
    await expect(window.getByTestId("transcript-hydrate-error")).toBeVisible();
    await expect(jump).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

// A model that never answers, so a reply stays running and sends queue.
const OPEN_REPLY_PROVIDER = "open-reply";
const openReplyProvider = (calledFile: string) => String.raw`
import { writeFileSync } from "node:fs";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function openReplyProvider(pi) {
  pi.registerProvider("${OPEN_REPLY_PROVIDER}", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "${OPEN_REPLY_PROVIDER}",
    models: [{
      id: "open",
      name: "Open reply",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 200000,
      maxTokens: 4096,
    }],
    streamSimple(model, _context, options) {
      const stream = createAssistantMessageEventStream();
      writeFileSync(${JSON.stringify(calledFile)}, "called");
      options?.signal?.addEventListener("abort", () => {
        const aborted = {
          role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id,
          usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
          stopReason: "aborted", timestamp: Date.now(),
        };
        stream.push({ type: "error", reason: "aborted", error: aborted });
      });
      return stream;
    },
  });
}
`;

test.describe.configure({ retries: 2 });
test("an own send, queue, steer or card answer brings the view to the bottom", async () => {
  test.setTimeout(360_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("timeline-jump-sends");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: OPEN_REPLY_PROVIDER,
      defaultModel: "open",
      enabledModels: [`${OPEN_REPLY_PROVIDER}/open`],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  await writeProjectExtension(
    workspacePath,
    "open-reply.ts",
    openReplyProvider(join(userDataDir, "model-called")),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    const jump = window.getByTestId("timeline-jump");
    const composer = window.getByTestId("composer");

    await seedLongThread(harness, window, "Card answer thread");
    {
      const sessionRef = await selectedRef(window);
      // A card answer typed in the composer, on an idle thread.
      await askWithRecord(harness, sessionRef, {
        kind: "confirm",
        requestId: "jump-card",
        title: "Jump card",
        message: "Answer from the composer",
      });
      await expect(window.locator("[data-question-card]")).toBeVisible();
      await scrollUp(window);
      await answerCard(window, undefined, "typed answer");
      await expect.poll(() => remaining(window), { timeout: 20_000 }).toBeLessThanOrEqual(2);
      await expect(window.locator("[data-question-card]")).toHaveCount(0);
    }

    await seedLongThread(harness, window, "Own sends thread");
    const sessionRef = await selectedRef(window);

    // A message from elsewhere does not jump.
    await scrollUp(window);
    const queued: SessionQueuedMessage = {
      id: "elsewhere-1",
      mode: "followUp",
      text: "from elsewhere",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await emitTestSessionEvent(harness, {
      type: "queuedMessageStarted",
      sessionRef,
      timestamp: new Date().toISOString(),
      message: queued,
    });
    await expect
      .poll(async () =>
        (await getSelectedTranscript(window))?.transcript.some(
          (item) => item.kind === "message" && item.text === "from elsewhere",
        ),
      )
      .toBe(true);
    await window.waitForTimeout(500);
    expect(await remaining(window)).toBeGreaterThan(300);

    // Send on an idle thread.
    await scrollUp(window);
    await composer.fill("own send");
    await composer.press("Enter");
    await expect.poll(() => remaining(window), { timeout: 20_000 }).toBeLessThanOrEqual(2);
    const row = window.getByTestId("transcript").getByText("own send", { exact: true });
    await expect(row).toBeVisible();
    const rowBox = await row.boundingBox();
    const composerBox = await window.locator("footer.composer").boundingBox();
    expect(rowBox && composerBox).toBeTruthy();
    if (rowBox && composerBox)
      expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(composerBox.y + 1);
    await expect(jump).toHaveCount(0);

    // Queue while the reply runs.
    await expect
      .poll(async () => (await getDesktopState(window)).queuedComposerMessages)
      .toEqual([]);
    await scrollUp(window);
    await composer.fill("queued one");
    await composer.press("Enter");
    await expect.poll(() => remaining(window), { timeout: 20_000 }).toBeLessThanOrEqual(2);

    // Steer while the reply runs.
    await scrollUp(window);
    await composer.fill("steer one");
    await composer.press(desktopShortcut("Enter"));
    await expect.poll(() => remaining(window), { timeout: 20_000 }).toBeLessThanOrEqual(2);
  } catch (error) {
    const window = await harness.firstWindow().catch(() => undefined);
    const seen = window
      ? await getTimelineScrollMetrics(window).catch(() => "no metrics")
      : "no window";
    console.error("TIMELINE_JUMP_FAILED", String(error).slice(0, 1500), JSON.stringify(seen));
    throw error;
  } finally {
    await harness.close();
  }
});
