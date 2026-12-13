import { execFile } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

const run = promisify(execFile);
const QUESTION = "Task done. Archive this thread?";

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in the thread.
// Loading the plugin again as a project extension would show two archive cards.
const providerSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

let replies = 0;

export default function scriptedProvider(pi) {
  pi.registerProvider("archive-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "archive-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model) {
      replies += 1;
      const text = "Merged, reply " + replies + ".";
      const message = {
        role: "assistant",
        content: [{ type: "text", text }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
      stream.push({ type: "done", reason: "stop", message });
      return stream;
    },
  });
}
`;

// Loaded after the lifecycle plugin, so once it has logged a settled run the plugin has handled it.
const settledLogSource = (logPath: string) => `
import { appendFileSync } from "node:fs";
export default function settledLog(pi) {
  pi.on("agent_settled", () => appendFileSync(${JSON.stringify(logPath)}, "settled\\n"));
}
`;

async function launchFinishedTask(outcome?: "closed") {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const repo = await makeGitWorkspace("archive-finished-task");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "task", worktree], { cwd: repo });
  const stateFile = join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json");
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    stateFile,
    JSON.stringify({
      stage: "done",
      taskName: "Finished task",
      change: "finished-task",
      ...(outcome ? { outcome } : {}),
    }),
  );
  const settledLog = join(userDataDir, "settled.log");
  await writeProjectExtension(worktree, "a-provider.ts", providerSource);
  await writeProjectExtension(worktree, "c-settled-log.ts", settledLogSource(settledLog));
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "archive-test",
      defaultModel: "scripted",
      enabledModels: ["archive-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [worktree],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, worktree);
  await startThreadFromSurface(window, { prompt: "The pull request is merged." });
  const card = window.getByRole("region", { name: QUESTION });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const state = await getDesktopState(window);
  const lead: SessionRef = {
    workspaceId: state.selectedWorkspaceId,
    sessionId: state.selectedSessionId,
  };
  const settledCount = async () => {
    const log = await readFile(settledLog, "utf8").catch(() => "");
    return log.split("\n").filter(Boolean).length;
  };
  const readTaskState = async () => JSON.parse(await readFile(stateFile, "utf8")) as unknown;
  return { harness, window, card, lead, settledCount, readTaskState };
}

async function sendMessage(window: Page, text: string): Promise<void> {
  await window.getByTestId("composer").click();
  await window.keyboard.type(text);
  await window.keyboard.press("Enter");
}

async function archivedSessionIds(window: Page): Promise<string[]> {
  const state = await getDesktopState(window);
  return state.workspaces.flatMap((workspace) =>
    workspace.sessions.filter((session) => session.archivedAt).map((session) => session.id),
  );
}

async function pendingQuestionCount(window: Page): Promise<number> {
  const state = await getDesktopState(window);
  return Object.values(state.sessionExtensionUiBySession).reduce(
    (total, ui) => total + ui.pendingDialogs.length,
    0,
  );
}

test("a finished task's lead offers to archive the task", async () => {
  test.setTimeout(120_000);
  const { harness, window, card } = await launchFinishedTask();
  try {
    await expect(card.getByRole("button", { name: "Archive task", exact: true })).toBeVisible();
    await expect(card.getByRole("button", { name: "Keep open", exact: true })).toBeVisible();

    const composerBox = await window.getByTestId("composer").boundingBox();
    const cardBox = await card.boundingBox();
    expect(cardBox && composerBox && cardBox.y + cardBox.height <= composerBox.y).toBe(true);

    await expect(window.locator(".session-row--active")).not.toHaveAttribute(
      "data-sidebar-indicator",
      "waiting",
    );
    await expect(window.getByTestId("send")).toHaveAttribute("aria-label", "Send message");
  } finally {
    await harness.close();
  }
});

test("a closed task's lead offers to archive the task", async () => {
  test.setTimeout(120_000);
  const { harness, window, card } = await launchFinishedTask("closed");
  try {
    await expect(card.getByRole("button", { name: "Archive task", exact: true })).toBeVisible();
    await expect(card.getByRole("button", { name: "Keep open", exact: true })).toBeVisible();
    const composerBox = await window.getByTestId("composer").boundingBox();
    const cardBox = await card.boundingBox();
    expect(cardBox && composerBox && cardBox.y + cardBox.height <= composerBox.y).toBe(true);
    const row = window.locator(".session-row--active");
    await expect(row.locator(".session-row__stage--closed")).toHaveText("Closed");
    await expect(row).not.toHaveAttribute("data-sidebar-indicator", "waiting");
    await expect(window.getByTestId("send")).toHaveAttribute("aria-label", "Send message");
  } finally {
    await harness.close();
  }
});

test("archive task archives the lead and its workers and shows New thread", async () => {
  test.setTimeout(120_000);
  const { harness, window, card, lead } = await launchFinishedTask();
  try {
    await runOrchestrationRuntimeTool(harness, {
      sessionRef: lead,
      toolName: "create_child_thread",
      toolCallId: "worker",
      params: { prompt: "Role: implementer | Effort: low | Task: Finished task\nSay hello." },
    });
    let workerId = "";
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        workerId = state.childThreadLinks[0]?.childSessionId ?? "";
        const worker = state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === workerId);
        return worker?.status;
      })
      .toBe("idle");

    await card.getByRole("button", { name: "Archive task", exact: true }).click();

    await expect
      .poll(async () => (await archivedSessionIds(window)).sort())
      .toEqual([lead.sessionId, workerId].sort());
    const state = await getDesktopState(window);
    expect(state.activeView).toBe("new-thread");
    const sessions = state.workspaces.flatMap((workspace) => workspace.sessions);
    expect(sessions.filter((session) => session.status === "running")).toEqual([]);
    await expect.poll(() => pendingQuestionCount(window)).toBe(0);
  } finally {
    await harness.close();
  }
});

test("keep open is remembered and the card is not shown again", async () => {
  test.setTimeout(120_000);
  const { harness, window, card, settledCount, readTaskState } = await launchFinishedTask();
  try {
    await card.getByRole("button", { name: "Keep open", exact: true }).click();
    await expect(card).toHaveCount(0);
    await expect
      .poll(readTaskState)
      .toMatchObject({ stage: "done", taskName: "Finished task", archiveOffer: "kept" });

    const settledBefore = await settledCount();
    await sendMessage(window, "Anything else?");
    await expect(window.locator(".timeline-item--assistant .message__content")).toHaveText([
      "Merged, reply 1.",
      "Merged, reply 2.",
    ]);
    await expect.poll(settledCount).toBeGreaterThan(settledBefore);
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingQuestionCount(window)).toBe(0);
    expect(await archivedSessionIds(window)).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("dismissing the archive card offers it again after the next reply", async () => {
  test.setTimeout(120_000);
  const { harness, window, card, settledCount, readTaskState } = await launchFinishedTask();
  try {
    await card.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(card).toHaveCount(0);

    const settledBefore = await settledCount();
    await sendMessage(window, "Anything else?");
    await expect(window.locator(".timeline-item--assistant .message__content")).toHaveText([
      "Merged, reply 1.",
      "Merged, reply 2.",
    ]);
    await expect.poll(settledCount).toBeGreaterThan(settledBefore);
    await expect(card).toBeVisible();
    expect(await archivedSessionIds(window)).toEqual([]);
    expect(await readTaskState()).toEqual({
      stage: "done",
      taskName: "Finished task",
      change: "finished-task",
    });
  } finally {
    await harness.close();
  }
});
