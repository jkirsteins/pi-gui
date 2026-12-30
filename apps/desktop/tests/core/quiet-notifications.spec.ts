import { execFile } from "node:child_process";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";
import {
  emitTestSessionEvent,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  emitAttentionRequest,
  emitCompletedEvent,
  emitFailedEvent,
  emitRunningEvent,
  readOptionalLog,
} from "../helpers/notification-events";
import { answerCard } from "../helpers/question-cards";
import {
  createThread,
  selectSessionByTitle,
  setSessionVisibilityOverride,
} from "../helpers/session-event-test-helpers";

const run = promisify(execFile);
const QUIET_MS = 5_000;

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in the thread. The role table
// names claude-bridge models, so this provider answers to that name.
const providerSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

let replies = 0;

function userText(messages) {
  return messages
    .filter((message) => message.role === "user")
    .map((message) =>
      typeof message.content === "string"
        ? message.content
        : message.content.filter((part) => part.type === "text").map((part) => part.text).join("\n"),
    )
    .join("\n");
}

export default function scriptedProvider(pi) {
  const model = (id) => ({
    id,
    name: id,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128000,
    maxTokens: 4096,
  });
  pi.registerProvider("claude-bridge", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "quiet-test",
    models: [model("claude-opus-5-5"), model("claude-sonnet-5-5")],
    streamSimple(model, context) {
      replies += 1;
      const text = userText(context.messages);
      const answered = context.messages[context.messages.length - 1]?.role === "toolResult";
      const ask = /^ASK (.+)$/m.exec(text);
      const usage = {
        input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      };
      const base = { api: model.api, provider: model.provider, model: model.id, usage, timestamp: Date.now() };
      const stream = createAssistantMessageEventStream();
      if (/^FAIL\b/m.test(text)) {
        const failed = { ...base, role: "assistant", content: [], stopReason: "error", errorMessage: "Scripted failure 9M" };
        queueMicrotask(() => stream.push({ type: "error", reason: "error", error: failed }));
        return stream;
      }
      const toolUse = ask && !answered;
      const content = toolUse
        ? [{ type: "toolCall", id: "ask-" + replies, name: "ask_user", arguments: { question: ask[1], context: "Test context.", options: ["Yes", "No"] } }]
        : [{ type: "text", text: "Done, reply " + replies + "." }];
      const message = { ...base, role: "assistant", content, stopReason: toolUse ? "toolUse" : "stop" };
      queueMicrotask(() => {
        stream.push({ type: "start", partial: { ...message, content: [] } });
        if (!toolUse) stream.push({ type: "text_delta", contentIndex: 0, delta: content[0].text, partial: message });
        stream.push({ type: "done", reason: message.stopReason, message });
      });
      return stream;
    },
  });
}
`;

// A line "NOTICE <text>" shows an error notice and "CONFIRM <title>" opens a confirm dialog.
const directivesSource = String.raw`
export default function directives(pi) {
  pi.on("before_agent_start", async (event, ctx) => {
    const text = event.prompt ?? "";
    const notice = /^NOTICE (.+)$/m.exec(text);
    if (notice) ctx.ui.notify(notice[1], "error");
    const confirm = /^CONFIRM (.+)$/m.exec(text);
    if (confirm) void ctx.ui.confirm(confirm[1], "Please confirm").catch(() => undefined);
  });
}
`;

interface LogEntry {
  readonly sessionRef: SessionRef;
  readonly title: string;
  readonly body: string;
}

async function readLog(path: string): Promise<LogEntry[]> {
  return (await readOptionalLog(path))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as LogEntry);
}

async function entriesFor(path: string, sessionId: string): Promise<LogEntry[]> {
  return (await readLog(path)).filter((entry) => entry.sessionRef.sessionId === sessionId);
}

async function quietPeriod(window: Page): Promise<void> {
  await window.waitForTimeout(QUIET_MS);
}

async function sendMessage(window: Page, text: string): Promise<void> {
  await window.getByTestId("composer").click();
  await window.keyboard.type(text);
  await window.keyboard.press("Enter");
}

async function selectSessionById(window: Page, ref: SessionRef): Promise<void> {
  await window.evaluate(async (target) => {
    await globalThis.window.piApp!.selectSession(target);
  }, ref);
  await expect
    .poll(async () => (await getDesktopState(window)).selectedSessionId)
    .toBe(ref.sessionId);
}

async function sessionStatus(window: Page, sessionId: string): Promise<string | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === sessionId)?.status;
}

interface TaskFixture {
  readonly userDataDir: string;
  readonly worktree: string;
  readonly notificationLogPath: string;
  /** Folder with a fake `gh` that goes first on PATH. */
  readonly bin?: string;
}

async function makeTask(
  stage: string,
  taskName = "Quiet task",
  gh?: "ready" | "none",
): Promise<TaskFixture> {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const repo = await makeGitWorkspace("quiet-notifications");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "task", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage, taskName, change: "quiet-task" }),
  );
  let bin: string | undefined;
  if (gh) {
    bin = join(userDataDir, "bin");
    await mkdir(bin, { recursive: true });
    const url = "https://github.com/acme/widgets/pull/21";
    const pr = { number: 21, url, state: "OPEN", isDraft: false, mergeable: "MERGEABLE" };
    const reply = JSON.stringify({ ...pr, statusCheckRollup: [] });
    await writeFile(
      join(bin, "gh"),
      gh === "ready"
        ? `#!/bin/sh\nif [ "$1" = api ]; then echo '${graphqlAnswer(reply)}'; else echo '${reply}'; fi\n`
        : "#!/bin/sh\nexit 1\n",
    );
    await chmod(join(bin, "gh"), 0o755);
  }
  await writeProjectExtension(worktree, "a-provider.ts", providerSource);
  await writeProjectExtension(worktree, "c-directives.ts", directivesSource);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "claude-bridge",
      defaultModel: "claude-opus-5-5",
      enabledModels: ["claude-bridge/claude-opus-5-5", "claude-bridge/claude-sonnet-5-5"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
      retry: { enabled: false },
    }),
  );
  return {
    userDataDir,
    worktree,
    notificationLogPath: join(userDataDir, "notifications.jsonl"),
    ...(bin ? { bin } : {}),
  };
}

async function launchTask(
  task: TaskFixture,
  visibility: "active" | "inactive",
): Promise<{ harness: DesktopHarness; window: Page }> {
  const harness = await launchDesktop(task.userDataDir, {
    agentDir: join(task.userDataDir, "agent"),
    initialWorkspaces: [task.worktree],
    notificationLogPath: task.notificationLogPath,
    scrubProviderEnv: true,
    testMode: "background",
    ...(task.bin
      ? { envOverrides: { PATH: `${task.bin}${delimiter}${process.env.PATH ?? ""}` } }
      : {}),
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, task.worktree);
  await setSessionVisibilityOverride(harness, visibility);
  return { harness, window };
}

/** Starts the lead thread with `prompt` and waits for its first run to end. */
async function startLead(window: Page, prompt: string): Promise<SessionRef> {
  await startThreadFromSurface(window, { prompt });
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function startWorker(
  harness: DesktopHarness,
  window: Page,
  lead: SessionRef,
  role: string,
  body: string,
): Promise<string> {
  await runOrchestrationRuntimeTool(harness, {
    sessionRef: lead,
    toolName: "create_child_thread",
    toolCallId: "worker",
    params: { prompt: `Role: ${role} | Effort: low | Task: Quiet task\n${body}` },
  });
  let workerId = "";
  await expect
    .poll(async () => {
      const state = await getDesktopState(window);
      workerId = state.childThreadLinks[0]?.childSessionId ?? "";
      return workerId;
    })
    .not.toBe("");
  return workerId;
}

async function launchPlainWorkspace(name: string) {
  const userDataDir = await makeUserDataDir();
  const notificationLogPath = join(userDataDir, "notifications.jsonl");
  const workspacePath = await makeWorkspace(name);
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    notificationLogPath,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  const sessionA = await createThread(window, "Thread A");
  await createThread(window, "Thread B");
  await setSessionVisibilityOverride(harness, "active");
  await selectSessionByTitle(window, "Thread A");
  await selectSessionByTitle(window, "Thread B");
  return { harness, window, sessionA, notificationLogPath };
}

test("a finished run in a background thread without a role sends nothing", async () => {
  test.setTimeout(90_000);
  const { harness, window, sessionA, notificationLogPath } =
    await launchPlainWorkspace("quiet-plain-finished");
  try {
    const runId = await emitRunningEvent(harness, sessionA, "Finished");
    await emitCompletedEvent(harness, sessionA, "Finished", runId);
    await expect.poll(() => sessionStatus(window, sessionA.sessionRef.sessionId)).toBe("idle");
    await quietPeriod(window);
    expect(await entriesFor(notificationLogPath, sessionA.sessionRef.sessionId)).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("a failed run without a role notifies", async () => {
  test.setTimeout(90_000);
  const { harness, window, sessionA, notificationLogPath } =
    await launchPlainWorkspace("quiet-plain-failed");
  try {
    await emitFailedEvent(harness, sessionA, "Failure", "Plain failure 3C");
    await expect.poll(() => sessionStatus(window, sessionA.sessionRef.sessionId)).toBe("failed");
    await quietPeriod(window);
    const entries = await entriesFor(notificationLogPath, sessionA.sessionRef.sessionId);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.body).toContain("Plain failure 3C");
  } finally {
    await harness.close();
  }
});

test("a dialog without a role notifies", async () => {
  test.setTimeout(90_000);
  const { harness, window, sessionA, notificationLogPath } =
    await launchPlainWorkspace("quiet-plain-dialog");
  try {
    await emitAttentionRequest(harness, sessionA, "Dialog", "Needs your approval 4D");
    await quietPeriod(window);
    const entries = await entriesFor(notificationLogPath, sessionA.sessionRef.sessionId);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.body).toContain("Needs your approval 4D");
  } finally {
    await harness.close();
  }
});

test("a signed-out or failed MCP server that nobody waits for sends nothing", async () => {
  test.setTimeout(90_000);
  const { harness, window, sessionA, notificationLogPath } =
    await launchPlainWorkspace("quiet-plain-mcp");
  const notify = (level: "warning" | "error", message: string) =>
    emitTestSessionEvent(harness, {
      type: "hostUiRequest",
      sessionRef: sessionA.sessionRef,
      timestamp: new Date().toISOString(),
      request: { kind: "notify", requestId: `mcp-${message.length}`, level, message },
    });
  try {
    await notify(
      "warning",
      "MCP servers need attention:\n  srv: needs sign-in\n  down: failed: refused\nRun /mcp to fix.",
    );
    // pi answers this for real, with an error: the thread has no server of that name configured.
    await window.evaluate(
      (target) =>
        globalThis.window.piApp!.runMcpCardAction({
          target,
          server: "down",
          action: "check-again",
        }),
      sessionA.sessionRef,
    );
    await notify("warning", "Disk almost full 7M");
    await quietPeriod(window);
    const entries = await entriesFor(notificationLogPath, sessionA.sessionRef.sessionId);
    expect(entries.map((entry) => entry.body)).toEqual(["Warning: Disk almost full 7M"]);

    await selectSessionById(window, sessionA.sessionRef);
    const card = window.getByTestId("transcript").getByTestId("mcp-card");
    await expect(card.getByTestId("mcp-card-row")).toHaveCount(2);
    for (const name of ["srv", "down"]) {
      await expect(card.locator(`[data-server-name="${name}"]`)).toBeVisible();
    }
    const downError = card.locator('[data-server-name="down"]').getByTestId("mcp-card-row-error");
    await expect(downError).not.toHaveText("refused");
    await expect(downError).not.toHaveText("pi did not say whether it reconnected.");
  } finally {
    await harness.close();
  }
});

test("a worker's finished run sends nothing", async () => {
  test.setTimeout(120_000);
  const task = await makeTask("build");
  const { harness, window } = await launchTask(task, "active");
  try {
    const lead = await startLead(window, "Hello lead.");
    const workerId = await startWorker(harness, window, lead, "implementer", "Say hello.");
    await selectSessionById(window, lead);
    await expect.poll(() => sessionStatus(window, workerId), { timeout: 30_000 }).toBe("idle");
    await quietPeriod(window);
    expect(await entriesFor(task.notificationLogPath, workerId)).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("a worker's failed run sends nothing", async () => {
  test.setTimeout(120_000);
  const task = await makeTask("build");
  const { harness, window } = await launchTask(task, "active");
  try {
    const lead = await startLead(window, "Hello lead.");
    const workerId = await startWorker(harness, window, lead, "implementer", "Say hello.");
    await expect.poll(() => sessionStatus(window, workerId), { timeout: 30_000 }).toBe("idle");
    await runOrchestrationRuntimeTool(harness, {
      sessionRef: lead,
      toolName: "send_message_to_thread",
      toolCallId: "make-it-fail",
      params: { thread_id: workerId, message: "FAIL" },
    });
    await selectSessionById(window, lead);
    await expect.poll(() => sessionStatus(window, workerId), { timeout: 30_000 }).toBe("failed");
    await quietPeriod(window);
    expect(await entriesFor(task.notificationLogPath, workerId)).toEqual([]);
    await expect
      .poll(async () => JSON.stringify((await getSelectedTranscript(window))?.transcript ?? []), {
        timeout: 30_000,
      })
      .toMatch(/\[Worker run ended\][\s\S]*Status: failed/);
  } finally {
    await harness.close();
  }
});

test("a worker's dialog sends nothing but stays in the worker thread", async () => {
  test.setTimeout(120_000);
  const task = await makeTask("build");
  const { harness, window } = await launchTask(task, "active");
  try {
    const lead = await startLead(window, "Hello lead.");
    const workerId = await startWorker(
      harness,
      window,
      lead,
      "reviewer",
      "CONFIRM Worker dialog 6H",
    );
    await selectSessionById(window, lead);
    await quietPeriod(window);
    expect(await entriesFor(task.notificationLogPath, workerId)).toEqual([]);
    const state = await getDesktopState(window);
    const key = `${lead.workspaceId}:${workerId}`;
    const titles = (state.sessionExtensionUiBySession[key]?.pendingDialogs ?? []).map((dialog) =>
      "title" in dialog ? dialog.title : undefined,
    );
    expect(titles).toContain("Worker dialog 6H");
  } finally {
    await harness.close();
  }
});

test("a worker stays silent after a restart", async () => {
  test.setTimeout(180_000);
  const task = await makeTask("build");
  const first = await launchTask(task, "active");
  let lead: SessionRef;
  let workerId: string;
  try {
    lead = await startLead(first.window, "Hello lead.");
    workerId = await startWorker(first.harness, first.window, lead, "implementer", "Say hello.");
    await expect
      .poll(() => sessionStatus(first.window, workerId), { timeout: 30_000 })
      .toBe("idle");
  } finally {
    await first.harness.close();
  }
  const second = await launchTask(task, "active");
  try {
    await selectSessionById(second.window, lead);
    await runOrchestrationRuntimeTool(second.harness, {
      sessionRef: lead,
      toolName: "send_message_to_thread",
      toolCallId: "after-restart",
      params: { thread_id: workerId, message: "NOTICE Worker notice 8J" },
    });
    await quietPeriod(second.window);
    expect(await entriesFor(task.notificationLogPath, workerId)).toEqual([]);
    const worker = (await getDesktopState(second.window)).workspaces
      .flatMap((workspace) => workspace.sessions)
      .find((session) => session.id === workerId);
    expect(worker?.status).not.toBe("failed");
  } finally {
    await second.harness.close();
  }
});

test("a lead turn that ends sends nothing", async () => {
  test.setTimeout(90_000);
  const task = await makeTask("build");
  const { harness, window } = await launchTask(task, "inactive");
  try {
    const lead = await startLead(window, "Hello lead.");
    await expect.poll(() => sessionStatus(window, lead.sessionId)).toBe("idle");
    await quietPeriod(window);
    expect(await entriesFor(task.notificationLogPath, lead.sessionId)).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("a lead question notifies once", async () => {
  test.setTimeout(90_000);
  const task = await makeTask("discuss");
  const { harness, window } = await launchTask(task, "inactive");
  try {
    const lead = await startLead(window, "ASK Pick one 2F?");
    const card = window.getByTestId("extension-dialog").filter({ hasText: "Pick one 2F?" });
    await expect(card).toBeVisible({
      timeout: 30_000,
    });
    await quietPeriod(window);
    const entries = await entriesFor(task.notificationLogPath, lead.sessionId);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.body).toContain("Pick one 2F?");
    await answerCard(window, "Yes", undefined, card);
    await expect.poll(() => sessionStatus(window, lead.sessionId)).toBe("idle");
  } finally {
    await harness.close();
  }
});

test("a lead error notice notifies", async () => {
  test.setTimeout(90_000);
  const task = await makeTask("build");
  const { harness, window } = await launchTask(task, "inactive");
  try {
    const lead = await startLead(window, "NOTICE Usage limit 5K");
    await expect.poll(() => sessionStatus(window, lead.sessionId)).toBe("idle");
    await quietPeriod(window);
    const entries = await entriesFor(task.notificationLogPath, lead.sessionId);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.body).toContain("Usage limit 5K");
  } finally {
    await harness.close();
  }
});

test("a lead failure notifies", async () => {
  test.setTimeout(90_000);
  const task = await makeTask("build");
  const { harness, window } = await launchTask(task, "inactive");
  try {
    const lead = await startLead(window, "FAIL");
    await expect.poll(() => sessionStatus(window, lead.sessionId)).toBe("failed");
    await quietPeriod(window);
    const entries = await entriesFor(task.notificationLogPath, lead.sessionId);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.body).toContain("Scripted failure 9M");
  } finally {
    await harness.close();
  }
});

test("a ready pull request notifies once through its merge card", async () => {
  test.setTimeout(120_000);
  const task = await makeTask("monitor", "Quiet task", "ready");
  const { harness, window } = await launchTask(task, "inactive");
  try {
    const lead = await startLead(window, "Hello lead.");
    await expect(window.getByRole("region", { name: "PR #21 is ready. Merge it?" })).toBeVisible({
      timeout: 30_000,
    });
    await quietPeriod(window);
    const entries = await entriesFor(task.notificationLogPath, lead.sessionId);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.body).toContain("PR #21 is ready");
  } finally {
    await harness.close();
  }
});

test("a lead in monitor without a ready pull request sends nothing", async () => {
  test.setTimeout(120_000);
  const task = await makeTask("monitor", "Quiet task", "none");
  const { harness, window } = await launchTask(task, "inactive");
  try {
    const lead = await startLead(window, "Hello lead.");
    await expect.poll(() => sessionStatus(window, lead.sessionId)).toBe("idle");
    await sendMessage(window, "Anything new?");
    await expect(window.locator(".timeline-item--assistant .message__content")).toHaveCount(2, {
      timeout: 30_000,
    });
    await expect.poll(() => sessionStatus(window, lead.sessionId)).toBe("idle");
    await quietPeriod(window);
    expect(await entriesFor(task.notificationLogPath, lead.sessionId)).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("settings show two notification toggles", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("quiet-settings");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await window.getByRole("button", { name: "Settings", exact: true }).click();
    await window.getByRole("button", { name: "Notifications", exact: true }).click();
    await expect(window.getByLabel("Background failures", { exact: true })).toBeVisible();
    await expect(window.getByLabel("Needs input or approval", { exact: true })).toBeVisible();
    await expect(window.getByLabel("Background completion")).toHaveCount(0);
    await expect(window.getByText("Background completion")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
