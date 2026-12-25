import { execFile } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  fireDueScheduledTasks,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  runScheduledTaskRuntimeTool,
  type DesktopHarness,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedOpenAiServer,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";
import { answerCard } from "../helpers/question-cards";
import { startStopWorkRig } from "../helpers/stop-work-rig";
import { parseThreadMessage } from "../../contracts/thread-message";

process.env.PI_APP_TEST_LANE ??= "core";
process.env.PI_APP_REAL_AUTH ??= "0";
process.env.PI_APP_TEST_MODE ??= "background";

const DISK_NOTE =
  "Resumed after the disk was almost full: the current step was stopped before it finished.";
const GB = 1_000_000_000;

type Reply = ScriptedReply | Promise<ScriptedReply>;
type ChatScript = (request: ScriptedChatRequest) => Reply | undefined;

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const body = (content: string) => parseThreadMessage(content)?.body ?? content;
const userMessages = (request: ScriptedChatRequest) =>
  request.messages.filter((message) => message.role === "user").map((m) => body(m.content));
const firstUser = (request: ScriptedChatRequest) => userMessages(request)[0] ?? "";
const lastUser = (request: ScriptedChatRequest) => userMessages(request).at(-1) ?? "";
const countOf = (request: ScriptedChatRequest, text: string) =>
  request.messages.filter((message) => body(message.content) === text).length;

interface Rig {
  harness: DesktopHarness;
  window: Page;
  server: ScriptedOpenAiServer;
  userDataDir: string;
  workspacePath: string;
  relaunch(): Promise<void>;
  close(): Promise<void>;
}

async function startRig(script: ChatScript): Promise<Rig> {
  const server = await startScriptedOpenAiServer((request) => {
    if (!request.toolNames.includes("send_message_to_thread")) return { text: "Thread title" };
    return script(request) ?? { text: "ok" };
  });
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("disk-space");
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
    });
  const rig: Rig = {
    harness: await launch(),
    window: undefined as unknown as Page,
    server,
    userDataDir,
    workspacePath,
    async relaunch() {
      await rig.harness.close();
      rig.harness = await launch();
      rig.window = await rig.harness.firstWindow();
    },
    close: async () => {
      await rig.harness.close().catch(() => undefined);
      await server.close();
    },
  };
  rig.window = await rig.harness.firstWindow();
  return rig;
}

async function feedDisk(rig: Rig, gb: number): Promise<void> {
  await rig.harness.electronApp.evaluate(
    (_, bytes) => {
      const hooks = (
        globalThis as { __PI_APP_TEST_HOOKS?: { feedDiskFree?: (bytes: number) => void } }
      ).__PI_APP_TEST_HOOKS;
      hooks?.feedDiskFree?.(bytes);
    },
    Math.round(gb * GB),
  );
}

async function newThread(rig: Rig, title: string): Promise<SessionRef> {
  await createNamedThread(rig.window, title);
  const state = await getDesktopState(rig.window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function sessionOf(rig: Rig, ref: SessionRef) {
  const state = await getDesktopState(rig.window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === ref.sessionId);
}

async function select(rig: Rig, ref: SessionRef): Promise<void> {
  await rig.window.evaluate(async (target) => {
    await globalThis.window.piApp?.selectSession(target);
  }, ref);
  const title = (await sessionOf(rig, ref))?.title ?? "";
  await expect(rig.window.locator(".chat-header__title")).toHaveText(title);
}

async function userSend(rig: Rig, ref: SessionRef, text: string): Promise<void> {
  await select(rig, ref);
  await rig.window.getByTestId("composer").fill(text);
  await rig.window.getByTestId("composer").press("Enter");
}

async function messagesOf(rig: Rig, ref: SessionRef, role: "user" | "assistant") {
  await select(rig, ref);
  const record = await getSelectedTranscript(rig.window);
  return (record?.transcript ?? []).flatMap((item) =>
    item.kind === "message" && item.role === role ? [item.text] : [],
  );
}

const statusOf = async (rig: Rig, ref: SessionRef) => (await sessionOf(rig, ref))?.status;
const requestsOf = (rig: Rig, first: string) =>
  rig.server.requests.filter((request) => firstUser(request) === first);
const agentRequestCount = (rig: Rig) =>
  rig.server.requests.filter((request) => request.toolNames.includes("send_message_to_thread"))
    .length;

function sidebarRow(rig: Rig, title: string) {
  return rig.window.locator("[data-sidebar-indicator]").filter({ hasText: title });
}

async function expectQuiet(rig: Rig, ms = 3000): Promise<void> {
  const before = agentRequestCount(rig);
  await rig.window.waitForTimeout(ms);
  expect(agentRequestCount(rig)).toBe(before);
}

async function expectPausedFor(rig: Rig, ref: SessionRef, mark: string): Promise<void> {
  const title = (await sessionOf(rig, ref))?.title ?? "";
  const row = sidebarRow(rig, title);
  await expect(row).toHaveAttribute("data-sidebar-indicator", "paused");
  await expect(row.locator(`[title="${mark}"]`)).toHaveCount(1);
  await select(rig, ref);
}

test("a full disk stops a running turn and holds new messages; the messages go on when space returns, the stopped thread on Resume", async () => {
  test.setTimeout(180_000);
  const hold = deferred();
  const rig = await startRig((request) => {
    if (firstUser(request) === "Ask A") {
      if (request.messages.some((message) => message.role === "tool") === false) {
        if (userMessages(request).length === 1) {
          return { tool: "list_threads", args: {}, hold: hold.promise };
        }
      }
      return { text: "A reply" };
    }
    if (firstUser(request) === "hello B 2") return { text: "B reply" };
    if (firstUser(request) === "hello C 3") return { text: "C reply" };
    return undefined;
  });
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");
    const c = await newThread(rig, "Thread C");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => requestsOf(rig, "Ask A").length).toBe(1);
    await userSend(rig, a, "queued A 1");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(1);

    await feedDisk(rig, 8);
    await expectPausedFor(rig, a, "Paused - disk almost full");
    await expect(rig.window.getByTestId("thread-pause")).toContainText("Paused - disk almost full");
    await expect(rig.window.getByRole("button", { name: "Resume anyway" })).toBeVisible();
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(1);
    await expect(rig.window.getByTestId("queued-composer-message")).toContainText("queued A 1");

    await userSend(rig, b, "hello B 2");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(1);
    await expect(rig.window.getByTestId("turn-wait")).toContainText("Paused - disk almost full");
    await expect(rig.window.getByRole("button", { name: "Resume anyway" })).toBeVisible();
    await userSend(rig, c, "hello C 3");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(1);
    await expect(rig.window.getByTestId("turn-wait")).toContainText("Paused - disk almost full");
    await expectQuiet(rig);
    expect(requestsOf(rig, "hello B 2")).toHaveLength(0);
    expect(requestsOf(rig, "hello C 3")).toHaveLength(0);

    await rig.window.getByRole("button", { name: "Resume anyway" }).click();
    await expect
      .poll(async () => (await messagesOf(rig, c, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("C reply");
    const cRequests = requestsOf(rig, "hello C 3");
    expect(cRequests.flatMap((request) => countOf(request, "hello C 3"))).toEqual(
      cRequests.map(() => 1),
    );

    await feedDisk(rig, 11);
    await expectQuiet(rig);
    expect(requestsOf(rig, "hello B 2")).toHaveLength(0);
    expect(requestsOf(rig, "Ask A")).toHaveLength(1);

    await feedDisk(rig, 13);
    await expect
      .poll(async () => (await messagesOf(rig, b, "assistant")).join("|"), { timeout: 60_000 })
      .toContain("B reply");
    for (const request of requestsOf(rig, "hello B 2")) {
      expect(countOf(request, "hello B 2")).toBe(1);
    }
    const aTitle = (await sessionOf(rig, a))?.title ?? "";
    const aRow = sidebarRow(rig, aTitle);
    await expect(aRow).toHaveAttribute("data-sidebar-indicator", "user-paused");
    await expect(aRow.locator('[title="Paused - disk was almost full"]')).toHaveCount(1);
    await select(rig, a);
    await expect(rig.window.getByTestId("thread-pause")).toContainText(
      "Paused - disk was almost full",
    );
    await expect(rig.window.getByTestId("thread-resume")).toHaveText("Resume");
    const aBefore = requestsOf(rig, "Ask A").length;
    await rig.window.waitForTimeout(3000);
    expect(requestsOf(rig, "Ask A")).toHaveLength(aBefore);

    await rig.window.getByTestId("thread-resume").click();
    await expect
      .poll(async () => (await messagesOf(rig, a, "assistant")).join("|"), { timeout: 60_000 })
      .toContain("A reply");
    const aRequests = requestsOf(rig, "Ask A");
    const holding = (text: string) => aRequests.filter((request) => countOf(request, text) > 0);
    expect(holding(DISK_NOTE).length).toBeGreaterThan(0);
    expect(holding("queued A 1").length).toBeGreaterThan(0);
    for (const request of aRequests) {
      expect(countOf(request, DISK_NOTE)).toBeLessThanOrEqual(1);
      expect(countOf(request, "queued A 1")).toBeLessThanOrEqual(1);
    }
    await expect(aRow).not.toHaveAttribute("data-sidebar-indicator", /^(paused|user-paused)$/);
  } finally {
    hold.resolve();
    await rig.close();
  }
});

test("a disk-paused thread stays paused after a restart and continues on Resume", async () => {
  test.setTimeout(180_000);
  const hold = deferred();
  const rig = await startRig((request) => {
    if (firstUser(request) !== "Ask A") return undefined;
    if (userMessages(request).length === 1) {
      return { tool: "list_threads", args: {}, hold: hold.promise };
    }
    return { text: "A reply" };
  });
  try {
    const a = await newThread(rig, "Thread A");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => requestsOf(rig, "Ask A").length).toBe(1);
    await feedDisk(rig, 8);
    await expectPausedFor(rig, a, "Paused - disk almost full");
    await rig.relaunch();
    await select(rig, a);
    await expect(rig.window.getByTestId("thread-pause")).toContainText(
      "Paused - disk was almost full",
    );
    await expect(rig.window.getByTestId("thread-resume")).toHaveText("Resume");
    const before = requestsOf(rig, "Ask A").length;
    await rig.window.waitForTimeout(3000);
    expect(requestsOf(rig, "Ask A")).toHaveLength(before);
    await rig.window.getByTestId("thread-resume").click();
    await expect
      .poll(() => requestsOf(rig, "Ask A").filter((r) => countOf(r, DISK_NOTE) > 0).length, {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    for (const request of requestsOf(rig, "Ask A")) {
      expect(countOf(request, DISK_NOTE)).toBeLessThanOrEqual(1);
    }
    await expect
      .poll(async () => (await messagesOf(rig, a, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("A reply");
  } finally {
    hold.resolve();
    await rig.close();
  }
});

test("low disk pauses a scheduled run and the banner shows in every view", async () => {
  test.setTimeout(180_000);
  const rig = await startRig((request) =>
    firstUser(request) === "Ping SCHED" ? { text: "Sched reply" } : undefined,
  );
  try {
    const caller = await newThread(rig, "Thread V");
    await feedDisk(rig, 40);
    const before = new Set(
      (await getDesktopState(rig.window)).workspaces.flatMap((w) => w.sessions.map((s) => s.id)),
    );
    const created = await runScheduledTaskRuntimeTool(rig.harness, {
      toolName: "create_scheduled_task",
      sessionRef: caller,
      params: {
        title: "Sched ping",
        instruction: "Ping SCHED",
        repeat: "interval",
        every_minutes: 15,
      },
    });
    expect(created.details?.error).toBeUndefined();
    const fired = fireDueScheduledTasks(
      rig.harness,
      new Date(Date.now() + 20 * 60_000).toISOString(),
    );
    fired.catch(() => undefined);

    const banner = rig.window.getByTestId("disk-space-banner");
    await expect(banner).toHaveAttribute("data-level", "low");
    await expect(rig.window.getByTestId("disk-space-banner-title")).toHaveText(
      "Low disk space: 40 GB free",
    );
    await expect(rig.window.getByTestId("disk-space-banner-detail")).toHaveText(
      "Scheduled runs, reviewers and babysitters wait until 52 GB is free.",
    );

    let runRef: SessionRef | undefined;
    await expect
      .poll(async () => {
        const state = await getDesktopState(rig.window);
        const found = state.workspaces
          .flatMap((w) => w.sessions.map((s) => ({ w, s })))
          .find(({ s }) => !before.has(s.id) && s.turnWait === "disk-low");
        runRef = found ? { workspaceId: found.w.id, sessionId: found.s.id } : undefined;
        return runRef !== undefined;
      })
      .toBe(true);
    await expectPausedFor(rig, runRef!, "Paused - low disk space");
    await expect(rig.window.getByTestId("turn-wait")).toContainText("Paused - low disk space");
    await expect(rig.window.getByRole("button", { name: "Resume anyway" })).toBeVisible();
    await expectQuiet(rig, 1500);
    expect(requestsOf(rig, "Ping SCHED")).toHaveLength(0);

    await feedDisk(rig, 8);
    await expect(banner).toHaveAttribute("data-level", "critical");
    await expect(rig.window.getByTestId("disk-space-banner-title")).toHaveText(
      "Disk almost full: 8.0 GB free",
    );
    await expect(rig.window.getByTestId("disk-space-banner-detail")).toHaveText(
      "Running threads were stopped. Nothing new starts until 12 GB is free. Free up space on your Mac.",
    );

    await rig.window.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(rig.window.getByTestId("settings-surface")).toBeVisible();
    await expect(rig.window.getByTestId("disk-space-banner-title")).toHaveText(
      "Disk almost full: 8.0 GB free",
    );
    await rig.window.getByRole("button", { name: "Back to app" }).click();

    await feedDisk(rig, 60);
    await expect(rig.window.getByTestId("disk-space-banner")).toHaveCount(0);
    await expect
      .poll(async () => (await messagesOf(rig, runRef!, "assistant")).join("|"), {
        timeout: 60_000,
      })
      .toContain("Sched reply");
    const runRequests = requestsOf(rig, "Ping SCHED");
    expect(runRequests.length).toBeGreaterThan(0);
    for (const request of runRequests) expect(countOf(request, "Ping SCHED")).toBe(1);
    await fired;
  } finally {
    await rig.close();
  }
});

test("the disk banner follows new readings and new marks", async () => {
  test.setTimeout(120_000);
  const rig = await startRig(() => undefined);
  try {
    const title = rig.window.getByTestId("disk-space-banner-title");
    await feedDisk(rig, 40);
    await expect(title).toHaveText("Low disk space: 40 GB free");
    await feedDisk(rig, 45);
    await expect(title).toHaveText("Low disk space: 45 GB free", { timeout: 5000 });
    await rig.window.getByRole("button", { name: "Settings", exact: true }).click();
    await rig.window.getByRole("button", { name: "Agent turns", exact: true }).click();
    const low = rig.window.getByTestId("settings-surface").getByLabel("Low disk space below", {
      exact: true,
    });
    await low.fill("55");
    await low.press("Enter");
    await expect(rig.window.getByTestId("disk-space-banner-detail")).toHaveText(
      "Scheduled runs, reviewers and babysitters wait until 57 GB is free.",
      { timeout: 5000 },
    );
  } finally {
    await rig.close();
  }
});

test("the disk settings default, refuse a bad value and survive a restart", async () => {
  test.setTimeout(180_000);
  const rig = await startRig(() => undefined);
  try {
    const open = async () => {
      const settings = rig.window.getByRole("button", { name: "Settings", exact: true });
      if (await settings.count()) await settings.click();
      await rig.window.getByRole("button", { name: "Agent turns", exact: true }).click();
      return rig.window.getByTestId("settings-surface");
    };
    let surface = await open();
    const enabled = () => surface.getByLabel("Pause when disk space is low", { exact: true });
    const low = () => surface.getByLabel("Low disk space below", { exact: true });
    const critical = () => surface.getByLabel("Disk almost full below", { exact: true });
    await expect(enabled()).toBeChecked();
    await expect(low()).toHaveValue("50");
    await expect(critical()).toHaveValue("10");

    await critical().fill("60");
    await critical().press("Enter");
    await expect(
      surface.getByText("Disk almost full below must be lower than Low disk space below"),
    ).toBeVisible();
    await low().fill("0");
    await low().press("Enter");
    await expect(
      surface.getByText("Low disk space below must be a whole number of GB from 1 to 10000"),
    ).toBeVisible();

    await low().fill("80");
    await low().press("Enter");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings.diskLowGb)
      .toBe(80);
    await critical().fill("20");
    await critical().press("Enter");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings.diskCriticalGb)
      .toBe(20);
    await enabled().click();
    await expect
      .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings.diskPauseEnabled)
      .toBe(false);

    await rig.relaunch();
    surface = await open();
    await expect(enabled()).not.toBeChecked();
    await expect(low()).toHaveValue("80");
    await expect(critical()).toHaveValue("20");
  } finally {
    await rig.close();
  }
});

const execFileAsync = promisify(execFile);

test("a worktree start waits for disk space and goes on when space returns", async () => {
  test.setTimeout(180_000);
  const workspace = await makeGitWorkspace("disk-space-start");
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    reply: () => ({ text: "Start reply" }),
  });
  const asRig = { harness: rig.harness } as Rig;
  try {
    const { window } = rig;
    await feedDisk(asRig, 8);
    await openNewThread(window);
    await waitForWorkspaceByPath(window, workspace);
    const worktree = window.getByRole("button", { name: "Worktree", exact: true });
    await expect(worktree).toBeEnabled();
    await worktree.click();
    await window.getByLabel("New thread prompt").fill("Say hello");
    await window.getByRole("button", { name: "Start thread", exact: true }).click();

    const startView = window.getByTestId("thread-start");
    await expect(startView).toContainText("Say hello", { timeout: 30_000 });
    const steps = startView.getByTestId("thread-start-step");
    await expect(steps).toHaveCount(1);
    await expect(steps.first()).toHaveText(/Waiting for disk space/);
    await expect(steps.first()).toHaveAttribute("data-state", "running");
    const listed = async () =>
      (await execFileAsync("git", ["worktree", "list", "--porcelain"], { cwd: workspace })).stdout
        .split("\n")
        .filter((line) => line.startsWith("worktree "));
    expect(await listed()).toHaveLength(1);

    await feedDisk(asRig, 60);
    await expect(
      startView.locator('[data-testid="thread-start-step"][data-step="disk"]'),
    ).toHaveAttribute("data-state", "done", { timeout: 30_000 });
    const reply = window.getByText("Start reply");
    const question = window.locator("[data-question-card]");
    await expect(reply.or(question).first()).toBeVisible({ timeout: 60_000 });
    if (await question.isVisible()) await answerCard(window, "Continue without the lifecycle");
    await expect(reply).toBeVisible({ timeout: 30_000 });
    await expect(window.locator(".timeline-item--user")).toHaveCount(1);
    await expect(window.locator(".timeline-item--user")).toContainText("Say hello");
    expect(
      rig.server.requests.filter(
        (request) =>
          request.toolNames.includes("send_message_to_thread") &&
          request.messages.some((message) => message.content.includes("Say hello")),
      ).length,
    ).toBeGreaterThan(0);
  } finally {
    await rig.close();
  }
});

test("a start whose disk turns critical during setup queues its first message", async () => {
  test.setTimeout(180_000);
  const workspace = await makeGitWorkspace("disk-space-first-message");
  const gate = join(workspace, "..", "held-start-gate");
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    reply: () => ({ text: "Start reply" }),
    envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: gate },
  });
  const asRig = { harness: rig.harness } as Rig;
  const holding = () =>
    rig.server.requests.filter(
      (request) =>
        request.toolNames.includes("send_message_to_thread") &&
        request.messages.some((message) => message.content.includes("Say hello")),
    );
  try {
    const { window } = rig;
    await startThreadFromSurface(window, { prompt: "Warm up" });
    await expect(window.getByText("Start reply")).toBeVisible({ timeout: 60_000 });
    await openNewThread(window);
    await waitForWorkspaceByPath(window, workspace);
    await window.getByLabel("New thread prompt").fill("Say hello");
    await writeFile(gate, "");
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    const startView = window.getByTestId("thread-start");
    await expect(
      startView.locator('[data-testid="thread-start-step"][data-step="session"]'),
    ).toHaveAttribute("data-state", "running", { timeout: 30_000 });
    await feedDisk(asRig, 8);
    await rm(gate);
    await expect(window.getByTestId("composer")).toBeVisible({ timeout: 30_000 });
    await expect(window.getByTestId("queued-composer-message")).toHaveCount(1);
    await expect(window.getByTestId("queued-composer-message")).toContainText("Say hello");
    await expect(window.getByTestId("turn-wait")).toContainText("Paused - disk almost full");
    await window.waitForTimeout(3000);
    expect(holding()).toHaveLength(0);

    await feedDisk(asRig, 60);
    const question = window.locator("[data-question-card]");
    const reply = window.getByText("Start reply").last();
    await expect(reply.or(question).first()).toBeVisible({ timeout: 60_000 });
    if (await question.isVisible()) await answerCard(window, "Continue without the lifecycle");
    await expect(reply).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => holding().length, { timeout: 30_000 }).toBeGreaterThan(0);
    for (const request of holding()) {
      expect(countOf(request, "Say hello")).toBe(1);
    }
  } finally {
    await rm(gate, { force: true });
    await rig.close();
  }
});
