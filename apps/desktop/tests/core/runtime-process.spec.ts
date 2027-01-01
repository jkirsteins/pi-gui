import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  commitAllInGitRepo,
  createNamedThread,
  desktopShortcut,
  getDesktopState,
  initGitRepo,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openExtensionsViaPalette,
  openNewThread,
  pasteTinyPng,
  runOrchestrationRuntimeTool,
  selectSession,
  startThreadFromSurface,
  type DesktopHarness,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";
import { createStubBrowser } from "../helpers/stub-browser";
import { installRuntimeFixtureExtension } from "../helpers/runtime-process-fixture";
import { installSendGateExtension } from "../helpers/send-gate-extension";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedOpenAiServer,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";

const INTERRUPTED = "Interrupted: the pi runtime stopped unexpectedly";

interface RuntimeProcess {
  readonly kind: "family" | "workspace";
  readonly family: string;
  readonly pid: number;
  readonly state: string;
  readonly sessionKeys: readonly string[];
}

interface Rig {
  readonly harness: DesktopHarness;
  readonly window: Page;
  readonly dir: string;
  readonly model: ScriptedOpenAiServer;
  readonly workspacePath: string;
  readonly output: string[];
  readonly userDataDir: string;
  readonly agentDir: string;
  /** A file path inside the fixture folder; creating the file closes the gate. */
  file(name: string): string;
}

/** Replies by directive: `tool <name> <json args>`, `say <text>`, `hang`; anything else is a title. */
function directives(request: ScriptedChatRequest): ScriptedReply {
  let asked = -1;
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    if (request.messages[index]?.role === "user") {
      asked = index;
      break;
    }
  }
  const text = request.messages[asked]?.content ?? "";
  const result = request.messages
    .slice(asked + 1)
    .filter((message) => message.role === "tool")
    .at(-1);
  const tool = /^tool (\S+)(?: (.*))?$/s.exec(text);
  if (tool) {
    if (result) return { text: `result: ${result.content}` };
    return {
      tool: tool[1]!,
      args: tool[2] ? (JSON.parse(tool[2]) as Record<string, unknown>) : {},
    };
  }
  if (text.startsWith("say ")) return { text: `said: ${text.slice(4)}` };
  if (text === "hang") return { hang: true };
  return { text: "Thread title" };
}

async function setUp(
  options: {
    readonly env?: Record<string, string>;
    readonly git?: boolean;
    readonly reply?: (request: ScriptedChatRequest) => ScriptedReply;
    readonly userDataDir?: string;
    readonly dir?: string;
    readonly workspacePath?: string;
  } = {},
): Promise<Rig> {
  const userDataDir = options.userDataDir ?? (await makeUserDataDir());
  const workspacePath = options.workspacePath ?? (await makeWorkspace("runtime-process"));
  const dir = options.dir ?? (await makeUserDataDir("pi-gui-runtime-fixture-"));
  const model = await startScriptedOpenAiServer(options.reply ?? directives);
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  if (!options.workspacePath) {
    if (options.git) await initGitRepo(workspacePath);
    await installRuntimeFixtureExtension(
      workspacePath,
      require.resolve("@pi-gui/extension-ui"),
      model.baseUrl,
    );
    if (options.git) await commitAllInGitRepo(workspacePath, "init");
  }
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: {
      RT_FIXTURE_DIR: dir,
      ...options.env,
    },
  });
  const output: string[] = [];
  harness.electronApp
    .process()
    .stdout?.on("data", (chunk: Buffer) => output.push(chunk.toString()));
  harness.electronApp
    .process()
    .stderr?.on("data", (chunk: Buffer) => output.push(chunk.toString()));
  const window = await harness.firstWindow();
  return {
    harness,
    window,
    dir,
    model,
    workspacePath,
    output,
    userDataDir,
    agentDir,
    file: (name) => join(dir, name),
  };
}

async function tearDown(rig: Rig): Promise<void> {
  await rig.harness.close().catch(() => undefined);
  await rig.model.close();
}

async function processes(harness: DesktopHarness): Promise<RuntimeProcess[]> {
  return harness.electronApp.evaluate(
    () =>
      (
        globalThis as {
          __PI_APP_TEST_HOOKS?: { runtimeProcesses(): RuntimeProcess[] };
        }
      ).__PI_APP_TEST_HOOKS?.runtimeProcesses() ?? [],
  );
}

async function sessionIdOf(window: Page, title: string): Promise<string> {
  const state = await getDesktopState(window);
  for (const workspace of state.workspaces) {
    const session = workspace.sessions.find((entry) => entry.title === title);
    if (session) return session.id;
  }
  throw new Error(`No thread titled ${title}`);
}

async function familyPid(rig: Rig, title: string): Promise<number> {
  const id = await sessionIdOf(rig.window, title);
  const found = (await processes(rig.harness)).find((entry) =>
    entry.sessionKeys.some((key) => key.endsWith(`::${id}`)),
  );
  if (!found) throw new Error(`No runtime process holds ${title}`);
  return found.pid;
}

async function send(window: Page, text: string): Promise<void> {
  await window.getByTestId("composer").fill(text);
  await window.getByTestId("send").click();
}

/**
 * With an empty composer, Send reads "Send message" only once the window shows the thread idle.
 * A reply shows, and a message is saved, while the run that did so is still ending.
 */
async function expectIdle(window: Page): Promise<void> {
  await expect(window.getByTestId("send")).toHaveAttribute("aria-label", "Send message", {
    timeout: 30_000,
  });
}

function reply(window: Page, text: string) {
  return window.locator(".timeline-item--assistant .message__content").filter({ hasText: text });
}

async function readLines(file: string): Promise<string[]> {
  try {
    return (await readFile(file, "utf8")).split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

async function toolPids(rig: Rig): Promise<Map<string, number>> {
  const pids = new Map<string, number>();
  for (const line of await readLines(rig.file("tool-pids.log"))) {
    const [, pid, sessionId] = line.split(" ");
    pids.set(sessionId!, Number(pid));
  }
  return pids;
}

async function runTool(rig: Rig, _title: string, tool: string, args = "{}"): Promise<void> {
  await send(rig.window, `tool ${tool} ${args}`);
  await expect(reply(rig.window, "result:").last()).toBeVisible();
}

async function mainPid(harness: DesktopHarness): Promise<number> {
  return harness.electronApp.evaluate(() => process.pid);
}

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("pi extensions load and run only outside the main process", async () => {
  test.setTimeout(120_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Pid thread");
    await runTool(rig, "Pid thread", "report_pid");
    const main = await mainPid(rig.harness);
    // Opening Settings loads the workspace's extensions in the workspace runtime.
    await rig.window.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(rig.window.getByTestId("settings-surface")).toBeVisible();
    const running = await processes(rig.harness);
    const workspacePid = running.find((entry) => entry.kind === "workspace")?.pid;
    const threadPid = await familyPid(rig, "Pid thread");
    expect(workspacePid).toBeDefined();
    expect(workspacePid).not.toBe(threadPid);
    // A load was recorded by each: the workspace runtime for Settings, and the thread's runtime.
    const loadPids = async () =>
      (await readLines(rig.file("loads.log"))).map((line) => Number(line.split(" ")[1]));
    await expect.poll(async () => (await loadPids()).includes(workspacePid!)).toBe(true);
    expect(await loadPids()).toContain(threadPid);
    expect((await loadPids()).every((pid) => pid !== main)).toBe(true);
    for (const pid of await loadPids()) {
      expect(running.some((entry) => entry.pid === pid)).toBe(true);
    }
    const toolPid = [...(await toolPids(rig)).values()][0]!;
    expect(toolPid).toBe(await familyPid(rig, "Pid thread"));
    const metrics = await rig.harness.electronApp.evaluate(({ app }) =>
      app.getAppMetrics().map((metric) => ({ pid: metric.pid, type: metric.type })),
    );
    expect(metrics.find((metric) => metric.pid === toolPid)?.type).toBe("Utility");
  } finally {
    await tearDown(rig);
  }
});

test("pi-gui's built-in tools are offered and answered in a thread's runtime process", async () => {
  test.setTimeout(120_000);
  const rig = await setUp({
    reply: (request) => {
      const last = directives(request);
      const prompt = request.messages.filter((message) => message.role === "user").at(-1)?.content;
      if (prompt === "ask me") {
        const result = request.messages.filter((message) => message.role === "tool").at(-1);
        if (result) return { text: `answer: ${result.content}` };
        return {
          tool: "ask_user",
          args: {
            question: "Which one?",
            context: "A runtime process test question.",
            options: ["first option", "second option"],
          },
        };
      }
      return last;
    },
  });
  try {
    await createNamedThread(rig.window, "Built-in thread");
    await send(rig.window, "ask me");
    await answerCard(rig.window, "first option");
    await expect(reply(rig.window, "first option")).toBeVisible();
    const offered = rig.model.requests.find((request) => request.toolNames.includes("ask_user"));
    expect(offered?.toolNames).toEqual(
      expect.arrayContaining(["create_child_thread", "create_scheduled_task", "ask_user"]),
    );
  } finally {
    await tearDown(rig);
  }
});

test("a lead and its child thread share one runtime process and another thread has its own", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Lead thread");
    await send(
      rig.window,
      `tool create_child_thread ${JSON.stringify({ prompt: "tool report_pid" })}`,
    );
    await expect.poll(async () => (await toolPids(rig)).size).toBe(1);
    await runTool(rig, "Lead thread", "report_pid");
    await createNamedThread(rig.window, "Other thread");
    await runTool(rig, "Other thread", "report_pid");
    const pids = await toolPids(rig);
    const state = await getDesktopState(rig.window);
    const child = state.childThreadLinks[0]!;
    const leadPid = pids.get(await sessionIdOf(rig.window, "Lead thread"));
    expect(pids.get(child.childSessionId)).toBe(leadPid);
    expect(pids.get(await sessionIdOf(rig.window, "Other thread"))).not.toBe(leadPid);
  } finally {
    await tearDown(rig);
  }
});

test("an extension's environment change stays inside its family", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Env lead");
    await send(
      rig.window,
      `tool set_env ${JSON.stringify({ name: "RT_PROBE", value: "from-lead" })}`,
    );
    await expect(reply(rig.window, "result: set")).toBeVisible();
    await send(
      rig.window,
      `tool create_child_thread ${JSON.stringify({ prompt: "tool read_env" })}`,
    );
    await expect.poll(async () => (await sessionChildren(rig.window)).length).toBe(1);
    await createNamedThread(rig.window, "Env other");
    await send(rig.window, "tool read_env");
    // The other family reads no value at all.
    await expect(reply(rig.window, "result: value:")).toHaveText("result: value:");
    await expectRuntimePath(rig, "Env other");
    const child = (await sessionChildren(rig.window))[0]!;
    await selectById(rig.window, child.id);
    await expect(reply(rig.window, "result: value:")).toHaveText("result: value:from-lead");
    await expectRuntimePath(rig, child.title);
    await selectById(rig.window, await sessionIdOf(rig.window, "Env lead"));
    await expectRuntimePath(rig, "Env lead");
  } finally {
    await tearDown(rig);
  }
});

/** The selected thread's runtime reports exactly main's PATH. */
async function expectRuntimePath(rig: Rig, label: string): Promise<void> {
  const mainPath = await rig.harness.electronApp.evaluate(() => process.env.PATH ?? "");
  const before = await reply(rig.window, "result: PATH:").count();
  await send(rig.window, "tool report_path");
  await expect(reply(rig.window, "result: PATH:")).toHaveCount(before + 1);
  await expect(reply(rig.window, "result: PATH:").last(), label).toHaveText(
    `result: PATH:${mainPath}`,
  );
}

async function selectById(window: Page, sessionId: string): Promise<void> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) =>
    entry.sessions.some((session) => session.id === sessionId),
  )!;
  await window.evaluate((target) => globalThis.window.piApp!.selectSession(target), {
    workspaceId: workspace.id,
    sessionId,
  });
}

async function sessionChildren(window: Page) {
  const state = await getDesktopState(window);
  return state.childThreadLinks.map((child) => ({
    id: child.childSessionId,
    title: child.title,
  }));
}

test("archiving a task ends its family's process and the processes its commands started", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  let sleepPid: number | undefined;
  try {
    await createNamedThread(rig.window, "Archive other");
    const otherPid = await familyPid(rig, "Archive other");
    await createNamedThread(rig.window, "Archive lead");
    await send(rig.window, `tool create_child_thread ${JSON.stringify({ prompt: "say child" })}`);
    await expect(reply(rig.window, "result:").last()).toBeVisible();
    const child = (await sessionChildren(rig.window))[0]!;
    const leadId = await sessionIdOf(rig.window, "Archive lead");
    const runtimePid = await familyPid(rig, "Archive lead");
    await selectById(rig.window, child.id);
    await expect(reply(rig.window, "said: child")).toBeVisible();
    sleepPid = await leaveBackgroundSleep(rig, child.title);
    expect(await familyPid(rig, child.title)).toBe(runtimePid);
    const leaseCount = async () =>
      (await leaseFiles(rig.agentDir)).filter(
        (file) => file.includes(leadId) || file.includes(child.id),
      ).length;
    expect(await leaseCount()).toBe(2);

    // Archive the lead with the threads it started, as the sidebar's Archive does.
    await selectById(rig.window, leadId);
    const state = await getDesktopState(rig.window);
    await rig.window.evaluate((target) => globalThis.window.piApp!.archiveSession(target), {
      workspaceId: state.selectedWorkspaceId,
      sessionId: leadId,
    });
    await expect.poll(() => alive(runtimePid)).toBe(false);
    const shutdowns = await readLines(rig.file("shutdowns.log"));
    expect(shutdowns.filter((line) => line === `shutdown ${runtimePid}`)).toHaveLength(2);
    await expect.poll(leaseCount).toBe(0);
    expect(alive(sleepPid)).toBe(false);
    expect(await familyPid(rig, "Archive other")).toBe(otherPid);
  } finally {
    if (sleepPid && alive(sleepPid)) process.kill(sleepPid, "SIGKILL");
    await tearDown(rig);
  }
});

async function leaseFiles(dir: string): Promise<string[]> {
  const { readdir } = await import("node:fs/promises");
  const entries = await readdir(dir, { recursive: true });
  return entries.filter((entry) => entry.endsWith(".jsonl.lease"));
}

test("quitting the app ends every runtime process", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const gate = rig.file("quit-gate");
  const sleeps: number[] = [];
  try {
    await createNamedThread(rig.window, "Quit A");
    sleeps.push(await leaveBackgroundSleep(rig, "Quit A"));
    await createNamedThread(rig.window, "Quit B");
    sleeps.push(await leaveBackgroundSleep(rig, "Quit B"));
    const blockedPid = await familyPid(rig, "Quit B");
    await writeFile(gate, "");
    await send(rig.window, `tool spin_until_released ${JSON.stringify({ gate })}`);
    // B's process is blocked in the busy loop: it no longer answers main.
    await expect(status(rig.window)).toContainText("pi is busy");
    await expect
      .poll(async () => (await processes(rig.harness)).filter((p) => p.kind === "family").length)
      .toBe(2);
    await expect
      .poll(async () => (await processes(rig.harness)).some((p) => p.kind === "workspace"))
      .toBe(true);
    const pids = (await processes(rig.harness)).map((entry) => entry.pid);
    expect(pids).toContain(blockedPid);
    expect(existsSync(gate)).toBe(true);
    await rig.harness.close();
    for (const pid of [...pids, ...sleeps]) await expect.poll(() => alive(pid)).toBe(false);
  } finally {
    for (const pid of sleeps) if (alive(pid)) process.kill(pid, "SIGKILL");
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

function lastRequest(
  requests: readonly ScriptedChatRequest[],
  matches: (request: ScriptedChatRequest) => boolean,
): ScriptedChatRequest | undefined {
  return [...requests].reverse().find(matches);
}

/**
 * `stream <word>` replies "streamed <word> part one", pauses until `release(word)`, then adds
 * " and part two". Everything else goes to `directives`.
 */
function pausedStreams() {
  const gates = new Map<string, { promise: Promise<void>; release: () => void }>();
  const gate = (word: string) => {
    let entry = gates.get(word);
    if (!entry) {
      let release!: () => void;
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      entry = { promise, release };
      gates.set(word, entry);
    }
    return entry;
  };
  return {
    reply: (request: ScriptedChatRequest): ScriptedReply => {
      const last = [...request.messages].reverse().find((message) => message.role === "user");
      const word = /^stream (\S+)$/.exec(last?.content ?? "")?.[1];
      if (!word || request.messages.at(-1)?.role !== "user") return directives(request);
      return {
        chunks: [`streamed ${word} part one`, " and part two"],
        pause: gate(word).promise,
      };
    },
    release: (word: string) => gate(word).release(),
  };
}

/** The reply streams: its first part shows while the turn still runs, then the rest arrives. */
async function expectStreamed(window: Page, word: string, release: () => void): Promise<void> {
  await expect(reply(window, `streamed ${word} part one`)).toHaveText(`streamed ${word} part one`);
  await expect(window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run");
  release();
  await expect(reply(window, `streamed ${word} part one`)).toHaveText(
    `streamed ${word} part one and part two`,
  );
  await expect(window.getByTestId("send")).not.toHaveAttribute("aria-label", "Stop run");
}

function status(window: Page) {
  return window.getByTestId("runtime-status");
}

async function startBlocked(rig: Rig, gate: string): Promise<void> {
  await writeFile(gate, "");
  await send(rig.window, `tool spin_until_released ${JSON.stringify({ gate })}`);
}

test("a blocked family's thread shows pi is busy until the extension lets go", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const gate = rig.file("busy-gate");
  try {
    await createNamedThread(rig.window, "Busy A");
    await createNamedThread(rig.window, "Busy B");
    await selectSession(rig.window, "Busy A");
    await startBlocked(rig, gate);
    await expect(status(rig.window)).toContainText("pi is busy");
    await expect(rig.window.getByRole("button", { name: "Restart pi", exact: true })).toBeVisible();
    await selectSession(rig.window, "Busy B");
    await expect(status(rig.window)).toHaveCount(0);
    await rm(gate);
    await selectSession(rig.window, "Busy A");
    await expect(status(rig.window)).toHaveCount(0);
    await expect(reply(rig.window, "result: released")).toBeVisible();
  } finally {
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

test("the window keeps reacting while an extension blocks its family's process", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const gate = rig.file("react-gate");
  try {
    await createNamedThread(rig.window, "React A");
    await createNamedThread(rig.window, "React B");
    await selectSession(rig.window, "React A");
    await startBlocked(rig, gate);
    await expect(status(rig.window)).toContainText("pi is busy");
    await selectSession(rig.window, "React B");
    await rig.window.getByTestId("composer").fill("typed while A is blocked");
    await expect(rig.window.getByTestId("composer")).toHaveValue("typed while A is blocked");
    expect(existsSync(gate)).toBe(true);
  } finally {
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

test("another family's thread streams a reply while one family is blocked", async () => {
  test.setTimeout(150_000);
  const streams = pausedStreams();
  const rig = await setUp({ reply: streams.reply });
  const gate = rig.file("stream-gate");
  try {
    await createNamedThread(rig.window, "Stream A");
    await createNamedThread(rig.window, "Stream B");
    await selectSession(rig.window, "Stream A");
    await startBlocked(rig, gate);
    await expect(status(rig.window)).toContainText("pi is busy");
    await selectSession(rig.window, "Stream B");
    await send(rig.window, "stream b");
    await expectStreamed(rig.window, "b", () => streams.release("b"));
    expect(existsSync(gate)).toBe(true);
    await selectSession(rig.window, "Stream A");
    await expect(status(rig.window)).toContainText("pi is busy");
  } finally {
    streams.release("b");
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

test("opening a thread shows Starting pi until its runtime is ready", async () => {
  test.setTimeout(150_000);
  const first = await setUp();
  const { userDataDir, dir, workspacePath } = first;
  try {
    await createNamedThread(first.window, "Start A");
  } finally {
    await tearDown(first);
  }
  // The app opens again with every runtime held before it reports ready.
  const startGate = (await makeUserDataDir("pi-gui-start-gate-")) + "/gate";
  await writeFile(startGate, "");
  const rig = await setUp({
    userDataDir,
    dir,
    workspacePath,
    env: { PI_APP_TEST_RUNTIME_START_GATE: startGate },
  });
  try {
    await expect(rig.window.locator(".chat-header__title")).toHaveText("Start A");
    await expect(status(rig.window)).toContainText("Starting pi...");
    await rm(startGate);
    await expect(status(rig.window)).toHaveCount(0);
    await send(rig.window, "say started");
    await expect(reply(rig.window, "said: started")).toBeVisible();
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
});

/** A thread with one completed exchange and a draft typed while its next turn runs. */
async function withDraft(rig: Rig, title: string): Promise<void> {
  await createNamedThread(rig.window, title);
  await send(rig.window, "say earlier exchange");
  await expect(reply(rig.window, "said: earlier exchange")).toBeVisible();
}

test("a runtime crash stops the family until its next use and the running turn ends", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Crash B");
    await withDraft(rig, "Crash A");
    const before = await familyPid(rig, "Crash A");
    // The draft is typed while the turn runs, before the crash.
    const go = await armCrash(rig, "draft");
    await rig.window.getByTestId("composer").fill("kept draft");
    const crashId = await sessionIdOf(rig.window, "Crash A");
    const statusOfA = async () =>
      (await getDesktopState(rig.window)).workspaces
        .flatMap((workspace) => workspace.sessions)
        .find((session) => session.id === crashId)?.status;
    await expect.poll(statusOfA).toBe("running");
    await writeFile(go, "");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await expect.poll(statusOfA).not.toBe("running");
    await expect(reply(rig.window, "said: earlier exchange")).toBeVisible();
    await expect(rig.window.getByTestId("composer")).toHaveValue("kept draft");
    const crashedFamilyRuns = async () =>
      (await processes(rig.harness)).some((entry) =>
        entry.sessionKeys.some((key) => key.endsWith(`::${crashId}`)),
      );
    expect(await crashedFamilyRuns()).toBe(false);
    // Unrelated work refreshes the state; it starts nothing for A, and A stays not running.
    await selectSession(rig.window, "Crash B");
    await send(rig.window, "say in b");
    await expect(reply(rig.window, "said: in b")).toBeVisible();
    await startThreadFromSurface(rig.window, { prompt: "say new thread" });
    await expect(reply(rig.window, "said: new thread")).toBeVisible();
    expect(await crashedFamilyRuns()).toBe(false);
    expect(await statusOfA()).not.toBe("running");
    await selectSession(rig.window, "Crash A");
    await expect(rig.window.getByTestId("composer")).toHaveValue("kept draft");
    await rig.window.getByTestId("composer").fill("say after crash");
    await rig.window.getByTestId("send").click();
    await expect(reply(rig.window, "said: after crash")).toBeVisible();
    await expect(status(rig.window)).toHaveCount(0);
    expect(await familyPid(rig, "Crash A")).not.toBe(before);
  } finally {
    await tearDown(rig);
  }
});

/**
 * A project extension whose hooks run after pi accepted or started a message and before pi saved
 * it. While `switchFile` exists, they end pi's process there.
 */
async function installKillBeforeSave(workspacePath: string, switchFile: string): Promise<void> {
  const extension = join(workspacePath, ".pi", "extensions", "kill-before-save");
  await mkdir(extension, { recursive: true });
  await writeFile(
    join(extension, "index.ts"),
    `import { existsSync } from "node:fs";
export default function (pi) {
  let last = "";
  // Long enough for what pi already reported to reach the app.
  const die = async () => {
    if (!existsSync(${JSON.stringify(switchFile)})) return;
    await new Promise((resolve) => setTimeout(resolve, 400));
    process.kill(process.pid, "SIGKILL");
  };
  pi.on("input", (event) => {
    last = event.text;
  });
  pi.on("agent_start", async () => {
    if (last === "die after accept") await die();
  });
  pi.on("message_end", async (event) => {
    if (event.message.role !== "user") return;
    if (JSON.stringify(event.message.content).includes("die queued")) await die();
    // Kills in the first turn of the loop after pi's append; any later, pi-gui hears of the save.
    if (JSON.stringify(event.message.content).includes("die saved") && existsSync(${JSON.stringify(switchFile)})) {
      setImmediate(() => process.kill(process.pid, "SIGKILL"));
    }
  });
}
`,
  );
  await writeFile(switchFile, "");
}

/** How often pi saved a user message with this text. */
async function savedCount(rig: Rig, text: string): Promise<number> {
  const files = await readdir(rig.agentDir, { recursive: true });
  let count = 0;
  for (const file of files.filter((name) => name.endsWith(".jsonl"))) {
    count += (await readLines(join(rig.agentDir, file))).filter(
      (line) => line.includes('"role":"user"') && line.includes(text),
    ).length;
  }
  return count;
}

test("a message pi accepted but did not save becomes a failed message", async () => {
  test.setTimeout(240_000);
  const rig = await setUp();
  try {
    const switchFile = rig.file("kill-switch");
    await installKillBeforeSave(rig.workspacePath, switchFile);
    await withDraft(rig, "Cut off");
    const composer = rig.window.getByTestId("composer");
    const rows = (text: string) => rig.window.locator(".timeline-item--user", { hasText: text });
    const failedStatus = rig.window.getByTestId("send-status");

    await expectIdle(rig.window);
    await send(rig.window, "die after accept");
    await expect(failedStatus).toContainText("Failed to send", { timeout: 30_000 });
    await expect(failedStatus).toContainText("The pi runtime process exited");
    await expect(rows("die after accept")).toHaveCount(1);
    await expect(composer).toHaveValue("");
    expect(await savedCount(rig, "die after accept")).toBe(0);

    await rm(switchFile);
    await failedStatus.getByRole("button", { name: "Retry" }).click();
    await expect(failedStatus).toHaveCount(0, { timeout: 30_000 });
    await expect(rows("die after accept")).toHaveCount(1);
    await expect.poll(() => savedCount(rig, "die after accept")).toBe(1);
    await expect(reply(rig.window, "Thread title")).toBeVisible({ timeout: 30_000 });
    await expectIdle(rig.window);

    await writeFile(switchFile, "");
    const go = rig.file("reply-go");
    await send(rig.window, `tool spin_on_signal ${JSON.stringify({ go, gate: rig.file("gate") })}`);
    await expect(rig.window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run", {
      timeout: 30_000,
    });
    await send(rig.window, "die queued");
    await expect(
      rig.window.getByTestId("queued-composer-message").filter({ hasText: "die queued" }),
    ).toHaveCount(1, { timeout: 30_000 });
    await writeFile(go, "");
    await expect(composer).toHaveValue("die queued", { timeout: 30_000 });
    await expect(rows("die queued").filter({ hasNotText: "spin_on_signal" })).toHaveCount(0);
    expect(await savedCount(rig, "die queued")).toBe(0);

    const goSaved = rig.file("saved-go");
    await composer.fill("");
    await send(
      rig.window,
      `tool spin_on_signal ${JSON.stringify({ go: goSaved, gate: rig.file("gate") })}`,
    );
    await expect(rig.window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run", {
      timeout: 30_000,
    });
    await send(rig.window, "die saved");
    await send(rig.window, "still waiting");
    await expect(
      rig.window.getByTestId("queued-composer-message").filter({ hasText: "still waiting" }),
    ).toHaveCount(1, { timeout: 30_000 });
    await writeFile(goSaved, "");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(composer).toHaveValue("still waiting", { timeout: 30_000 });
    expect(await savedCount(rig, "die saved")).toBe(1);
  } finally {
    await tearDown(rig);
  }
});

test("after a crash the family shows Restarting pi until its new process is ready", async () => {
  test.setTimeout(150_000);
  const startGate = (await makeUserDataDir("pi-gui-start-gate-")) + "/gate";
  const rig = await setUp({ env: { PI_APP_TEST_RUNTIME_START_GATE: startGate } });
  try {
    await createNamedThread(rig.window, "Restarting B");
    await createNamedThread(rig.window, "Restarting A");
    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await writeFile(startGate, "");
    await send(rig.window, "say recovered");
    await expect(status(rig.window)).toContainText("Restarting pi...");
    await selectSession(rig.window, "Restarting B");
    await expect(status(rig.window)).toHaveCount(0);
    await rm(startGate);
    await selectSession(rig.window, "Restarting A");
    await expect(reply(rig.window, "said: recovered")).toBeVisible();
    await expect(status(rig.window)).toHaveCount(0);
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
});

test("the interrupted notice is saved in the thread and reaches the model", async () => {
  test.setTimeout(180_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Notice A");
    await send(rig.window, "say first");
    await expect(reply(rig.window, "said: first")).toBeVisible();
    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await send(rig.window, "say next");
    await expect(reply(rig.window, "said: next")).toBeVisible();
    await expect(rig.window.getByText(INTERRUPTED)).toHaveCount(1);
    const request = lastRequest(rig.model.requests, (entry) =>
      entry.messages.some((message) => message.content === "say next"),
    );
    expect(JSON.stringify(request?.messages).split(INTERRUPTED)).toHaveLength(2);
    const { userDataDir, dir, workspacePath } = rig;
    await rig.harness.close();
    const second = await setUp({ userDataDir, dir, workspacePath, reply: directives });
    try {
      await selectSession(second.window, "Notice A");
      await expect(reply(second.window, "said: next")).toBeVisible();
      await expect(second.window.getByText(INTERRUPTED)).toHaveCount(1);
    } finally {
      await tearDown(second);
    }
  } finally {
    await tearDown(rig);
  }
});

test("Restart pi ends a blocked family's process and recovers it", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const gate = rig.file("restart-gate");
  try {
    await createNamedThread(rig.window, "Restart B");
    await createNamedThread(rig.window, "Restart A");
    const otherPid = await familyPid(rig, "Restart B");
    await send(rig.window, "say first");
    await expect(reply(rig.window, "said: first")).toBeVisible();
    const before = await familyPid(rig, "Restart A");
    const aId = await sessionIdOf(rig.window, "Restart A");
    await startBlocked(rig, gate);
    await rig.window.getByTestId("composer").fill("draft stays");
    await expect(status(rig.window)).toContainText("pi is busy");
    await rig.window.getByRole("button", { name: "Restart pi", exact: true }).click();
    await expect(rig.window.getByTestId("send")).not.toHaveAttribute("aria-label", "Stop run");
    await expect(status(rig.window)).toHaveCount(0);
    await expect(rig.window.getByTestId("composer")).toHaveValue("draft stays");
    await expect.poll(() => alive(before)).toBe(false);
    expect(
      (await processes(rig.harness)).some((entry) =>
        entry.sessionKeys.some((key) => key.endsWith(`::${aId}`)),
      ),
    ).toBe(false);
    expect(await familyPid(rig, "Restart B")).toBe(otherPid);
    await rig.window.getByTestId("composer").fill("say restarted");
    await rig.window.getByTestId("send").click();
    await expect(reply(rig.window, "said: restarted")).toBeVisible();
    expect(await familyPid(rig, "Restart A")).not.toBe(before);
    await expect(rig.window.getByText(INTERRUPTED)).toHaveCount(1);
  } finally {
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

test("after Restart pi the family shows Restarting pi until its new process is ready", async () => {
  test.setTimeout(150_000);
  const startGate = (await makeUserDataDir("pi-gui-start-gate-")) + "/gate";
  const rig = await setUp({ env: { PI_APP_TEST_RUNTIME_START_GATE: startGate } });
  const gate = rig.file("restart-gate-2");
  try {
    await createNamedThread(rig.window, "Restart2 B");
    await createNamedThread(rig.window, "Restart2 A");
    await startBlocked(rig, gate);
    await expect(status(rig.window)).toContainText("pi is busy");
    await rig.window.getByRole("button", { name: "Restart pi", exact: true }).click();
    await expect(status(rig.window)).toHaveCount(0);
    await writeFile(startGate, "");
    await send(rig.window, "say back");
    await expect(status(rig.window)).toContainText("Restarting pi...");
    await selectSession(rig.window, "Restart2 B");
    await expect(status(rig.window)).toHaveCount(0);
    await rm(startGate);
    await selectSession(rig.window, "Restart2 A");
    await expect(reply(rig.window, "said: back")).toBeVisible();
    await expect(status(rig.window)).toHaveCount(0);
  } finally {
    await rm(gate, { force: true });
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
});

test("a crash in one family leaves another family working", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Isolated B");
    const bPid = await familyPid(rig, "Isolated B");
    await createNamedThread(rig.window, "Isolated A");
    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await selectSession(rig.window, "Isolated B");
    await expect(status(rig.window)).toHaveCount(0);
    expect(await familyPid(rig, "Isolated B")).toBe(bPid);
    await send(rig.window, "say still here");
    await expect(reply(rig.window, "said: still here")).toBeVisible();
  } finally {
    await tearDown(rig);
  }
});

test("a family that keeps crashing stops restarting and offers Restart", async () => {
  test.setTimeout(180_000);
  const rig = await setUp();
  const crashFile = rig.file("crash");
  try {
    await createNamedThread(rig.window, "Loop A");
    await send(rig.window, "say first");
    await expect(reply(rig.window, "said: first")).toBeVisible();
    const key = await sessionIdOf(rig.window, "Loop A");
    await writeFile(crashFile, "");
    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    // Each next use starts a process that crashes at session start.
    for (const attempt of ["say one", "say two"]) {
      await send(rig.window, attempt);
      await expect
        .poll(async () => (await readLines(rig.file("crashes.log"))).length)
        .toBe(attempt === "say one" ? 2 : 3);
    }
    await expect(status(rig.window)).toContainText("The pi runtime keeps crashing");
    await expect(rig.window.getByRole("button", { name: "Restart", exact: true })).toBeVisible();
    const noProcess = async () =>
      !(await processes(rig.harness)).some((entry) =>
        entry.sessionKeys.some((sessionKey) => sessionKey.endsWith(`::${key}`)),
      );
    expect(await noProcess()).toBe(true);
    const loadsBefore = (await readLines(rig.file("loads.log"))).length;
    await rig.window.getByTestId("composer").fill("say three");
    await rig.window.getByTestId("send").click();
    expect((await readLines(rig.file("loads.log"))).length).toBe(loadsBefore);
    expect(await readLines(rig.file("crashes.log"))).toHaveLength(3);
    await rm(crashFile);
    await rig.window.getByRole("button", { name: "Restart", exact: true }).click();
    await expect(status(rig.window)).toHaveCount(0);
    await send(rig.window, "say recovered");
    await expect(reply(rig.window, "said: recovered")).toBeVisible();
  } finally {
    await rm(crashFile, { force: true });
    await tearDown(rig);
  }
});

async function workspaceIdOf(window: Page): Promise<string> {
  return (await getDesktopState(window)).workspaces[0]!.id;
}

test("settings read models, MCP servers and skills from the workspace runtime", async () => {
  test.setTimeout(150_000);
  const workspacePath = await makeWorkspace("runtime-settings");
  await mkdir(join(workspacePath, ".pi", "skills", "rt-skill"), { recursive: true });
  await writeFile(
    join(workspacePath, ".pi", "skills", "rt-skill", "SKILL.md"),
    "---\nname: rt-skill\ndescription: A runtime fixture skill.\n---\nDo nothing.\n",
  );
  await writeFile(
    join(workspacePath, ".pi", "mcp.json"),
    JSON.stringify({ mcpServers: { "rt-server": { command: "node", args: ["-e", "0"] } } }),
  );
  // The extension registers a model provider; its URL is never contacted for the lists.
  await installRuntimeFixtureExtension(
    workspacePath,
    require.resolve("@pi-gui/extension-ui"),
    "http://127.0.0.1:9/v1",
  );
  const rig = await setUp({ workspacePath });
  try {
    const window = rig.window;
    await window.keyboard.press(desktopShortcut(","));
    const settings = window.getByTestId("settings-surface");
    await expect(settings).toBeVisible();

    await window.getByRole("button", { name: "Models", exact: true }).click();
    await window.getByLabel("Search models").fill("rt-fixture-provider");
    await expect(
      window
        .getByTestId("settings-model-list")
        .locator(".model-row", { hasText: "rt-fixture-provider/rt-fixture-model" }),
    ).toHaveCount(1);

    await window.getByRole("button", { name: "MCP servers", exact: true }).click();
    await expect(
      settings.locator('[data-testid="mcp-server-row"][data-server-name="rt-server"]'),
    ).toBeVisible();

    await window.getByRole("button", { name: "Skills and extensions", exact: true }).click();
    await expect(window.getByTestId("skills-list")).toContainText("A runtime fixture skill.");

    const running = await processes(rig.harness);
    expect(running.map((entry) => entry.kind)).toEqual(["workspace"]);
    expect(running[0]!.pid).not.toBe(await mainPid(rig.harness));
    // The lists came from the extension as the workspace runtime loaded it.
    expect(await readLines(rig.file("loads.log"))).toContain(`load ${running[0]!.pid}`);
  } finally {
    await tearDown(rig);
  }
});

test("switching a built-in off in Settings reaches an open thread's runtime", async () => {
  test.setTimeout(180_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Builtin A");
    const toggle = async (enabled: boolean) => {
      await openExtensionsViaPalette(rig.window);
      const list = rig.window.getByTestId("extensions-list");
      await expect(list.getByRole("heading", { name: /Built-in tools/ })).toBeVisible();
      const scheduled = list.getByRole("switch", { name: "Enable Scheduled tasks" });
      await expect(scheduled).toBeChecked({ checked: !enabled });
      await scheduled.click();
      await expect(scheduled).toBeChecked({ checked: enabled });
      await rig.window.getByRole("button", { name: "Back to app" }).click();
      await expect(rig.window.getByTestId("composer")).toBeVisible();
    };
    const offers = (marker: string) =>
      lastRequest(rig.model.requests, (request) =>
        request.messages.some((message) => message.content === marker),
      )?.toolNames;
    await toggle(false);
    await send(rig.window, "/reload");
    await expect(rig.window.getByTestId("send")).not.toHaveAttribute("aria-label", "Stop run");
    await send(rig.window, "say off");
    await expect(reply(rig.window, "said: off")).toBeVisible();
    expect(offers("say off")).not.toContain("create_scheduled_task");
    await toggle(true);
    await send(rig.window, "/reload");
    await expect(rig.window.getByTestId("send")).not.toHaveAttribute("aria-label", "Stop run");
    await send(rig.window, "say on");
    await expect(reply(rig.window, "said: on")).toBeVisible();
    expect(offers("say on")).toContain("create_scheduled_task");
  } finally {
    await tearDown(rig);
  }
});

test("a thread starts a child thread and a scheduled task from its runtime process", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Starter");
    await send(
      rig.window,
      `tool create_child_thread ${JSON.stringify({ prompt: "say hello child" })}`,
    );
    await expect(reply(rig.window, "result:").last()).toBeVisible();
    await expect
      .poll(async () => (await getDesktopState(rig.window)).childThreadLinks.length)
      .toBe(1);
    await send(
      rig.window,
      `tool create_scheduled_task ${JSON.stringify({ title: "Runtime task", instruction: "do it", repeat: "interval", every_minutes: 60, session_id: "current" })}`,
    );
    await expect
      .poll(async () =>
        (await getDesktopState(rig.window)).scheduledTasks.map((task) => task.title),
      )
      .toContain("Runtime task");
    const state = await getDesktopState(rig.window);
    const task = state.scheduledTasks.find((entry) => entry.title === "Runtime task")!;
    expect(task.originSessionId).toBe(await sessionIdOf(rig.window, "Starter"));
    const child = state.childThreadLinks[0]!;
    expect(child.parentSessionId).toBe(await sessionIdOf(rig.window, "Starter"));
  } finally {
    await tearDown(rig);
  }
});

test("a turn in a runtime process gets its changes captured by main", async () => {
  test.setTimeout(150_000);
  const rig = await setUp({ git: true });
  try {
    await createNamedThread(rig.window, "Capture A");
    await send(
      rig.window,
      `tool write ${JSON.stringify({ path: "captured.txt", content: "line one\n" })}`,
    );
    await expect(reply(rig.window, "result:").last()).toBeVisible();
    const card = rig.window.getByTestId("turn-changes");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("captured.txt");
  } finally {
    await tearDown(rig);
  }
});

test("a thread's request to mute notifications mutes it in main", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Mute A");
    await createNamedThread(rig.window, "Mute B");
    await selectSession(rig.window, "Mute A");
    await runTool(rig, "Mute A", "mute_notifications");
    const muted = (title: string) =>
      sessionIdOf(rig.window, title).then((sessionId) =>
        rig.harness.electronApp.evaluate(
          (_electron, id) =>
            (
              globalThis as {
                __PI_APP_TEST_HOOKS?: { notificationsMuted(sessionId: string): boolean };
              }
            ).__PI_APP_TEST_HOOKS?.notificationsMuted(id),
          sessionId,
        ),
      );
    await expect.poll(() => muted("Mute A")).toBe(true);
    expect(await muted("Mute B")).toBe(false);
  } finally {
    await tearDown(rig);
  }
});

test("an extension's log line reaches the app's output marked with its runtime", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Log A");
    await runTool(rig, "Log A", "log_marker", JSON.stringify({ marker: "RT-LOG-MARKER-123" }));
    await expect
      .poll(() =>
        rig.output
          .join("")
          .split("\n")
          .some((line) => line.startsWith("[pi-runtime") && line.includes("RT-LOG-MARKER-123")),
      )
      .toBe(true);
  } finally {
    await tearDown(rig);
  }
});

test("an extension's question in the runtime process is answered in the window", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Question A");
    await send(rig.window, "tool pick_color");
    await answerCard(rig.window, "blue");
    await expect(reply(rig.window, "result: blue")).toBeVisible();
  } finally {
    await tearDown(rig);
  }
});

test("the first message after a crash shows the tool's question", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Question after crash");
    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await send(rig.window, "tool pick_color");
    await answerCard(rig.window, "blue");
    await expect(reply(rig.window, "result: blue")).toBeVisible();
  } finally {
    await tearDown(rig);
  }
});

async function openRuntimeView(window: Page): Promise<void> {
  if (!(await window.getByTestId("workbench").isVisible())) {
    await window.getByTestId("toggle-side-panel").click();
  }
  await window.getByTestId("workbench-add-tab").click();
  await window
    .getByTestId("workbench-chooser")
    .getByRole("button", { name: "Runtime view", exact: true })
    .click();
}

test("an extension view's backend runs in the thread's runtime process", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "View A");
    await openRuntimeView(rig.window);
    const frame = rig.window.frameLocator('[data-testid="extension-view-frame"]');
    await expect(frame.locator("#info")).toContainText("pid:");
    const text = (await frame.locator("#info").textContent())!;
    const pid = Number(/pid:(\d+)/.exec(text)![1]);
    expect(pid).toBe(await familyPid(rig, "View A"));
    expect(pid).not.toBe(await mainPid(rig.harness));
  } finally {
    await tearDown(rig);
  }
});

test("an extension view's host action runs in main with its runtime backend's data", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "View B");
    await openRuntimeView(rig.window);
    const frame = rig.window.frameLocator('[data-testid="extension-view-frame"]');
    await expect(frame.locator("#info")).toContainText("pid:");
    const pid = await familyPid(rig, "View B");
    await frame.getByRole("button", { name: "Prepare draft" }).click();
    await expect(rig.window.getByTestId("composer")).toHaveValue(new RegExp(`pid ${pid}`));
  } finally {
    await tearDown(rig);
  }
});

test("reloading a thread's extensions gives its view a new runtime backend", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "View C");
    await openRuntimeView(rig.window);
    const frame = rig.window.frameLocator('[data-testid="extension-view-frame"]');
    await expect(frame.locator("#info")).toContainText("instance:");
    const first = (await frame.locator("#info").textContent())!;
    await send(rig.window, "/reload");
    await expect
      .poll(
        async () =>
          (await frame
            .locator("#info")
            .textContent()
            .catch(() => first)) ?? first,
      )
      .not.toBe(first);
    const second = (await frame.locator("#info").textContent())!;
    expect(/pid:(\d+)/.exec(second)![1]).toBe(/pid:(\d+)/.exec(first)![1]);
  } finally {
    await tearDown(rig);
  }
});

test("send, stream, a tool and stop work through a runtime process", async () => {
  test.setTimeout(150_000);
  const streams = pausedStreams();
  const rig = await setUp({ reply: streams.reply });
  try {
    await createNamedThread(rig.window, "Flow A");
    await send(rig.window, "stream flow");
    await expectStreamed(rig.window, "flow", () => streams.release("flow"));
    await runTool(rig, "Flow A", "report_pid");
    const toolRow = rig.window
      .getByTestId("transcript")
      .locator(".timeline-tool", { hasText: "report_pid" });
    await expect(toolRow).toHaveCount(1);
    await expect(reply(rig.window, "result: pid:")).toHaveText(
      `result: pid:${await familyPid(rig, "Flow A")}`,
    );
    await send(rig.window, "hang");
    await expect(rig.window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run");
    await rig.window.getByTestId("send").click();
    await expect(rig.window.getByTestId("send")).not.toHaveAttribute("aria-label", "Stop run");
    await expect.poll(() => rig.model.pendingRequestCount()).toBe(0);
  } finally {
    streams.release("flow");
    await tearDown(rig);
  }
});

test("an app started with a thread's variables loads its projects and runs a thread", async () => {
  test.setTimeout(120_000);
  // A thread's commands carry its runtime's variables, and `open` hands them to the app it starts.
  const rig = await setUp({
    env: { PI_GUI_PROCESS_ROLE: "runtime", PI_GUI_RUNTIME_CONFIG: "{}" },
  });
  try {
    await expect.poll(async () => (await getDesktopState(rig.window)).workspaces.length).toBe(1);
    expect((await getDesktopState(rig.window)).startupDiagnostics).toEqual([]);
    await createNamedThread(rig.window, "Started from a thread");
    await send(rig.window, "say hello");
    await expect(reply(rig.window, "said: hello")).toBeVisible();
  } finally {
    await tearDown(rig);
  }
});

test("drafts, thread switching and an app restart work with runtime processes", async () => {
  test.setTimeout(180_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Draft A");
    await send(rig.window, "say history a");
    await expect(reply(rig.window, "said: history a")).toBeVisible();
    await createNamedThread(rig.window, "Draft B");
    await send(rig.window, "say history b");
    await expect(reply(rig.window, "said: history b")).toBeVisible();
    await selectSession(rig.window, "Draft A");
    await rig.window.getByTestId("composer").fill("a draft in A");
    await selectSession(rig.window, "Draft B");
    await expect(reply(rig.window, "said: history b")).toBeVisible();
    await selectSession(rig.window, "Draft A");
    await expect(rig.window.getByTestId("composer")).toHaveValue("a draft in A");
    await expect(reply(rig.window, "said: history a")).toBeVisible();
    const { userDataDir, dir, workspacePath } = rig;
    await rig.harness.close();
    const second = await setUp({ userDataDir, dir, workspacePath });
    try {
      await selectSession(second.window, "Draft A");
      await expect(second.window.getByTestId("composer")).toHaveValue("a draft in A");
      await expect(reply(second.window, "said: history a")).toBeVisible();
      await selectSession(second.window, "Draft B");
      await expect(reply(second.window, "said: history b")).toBeVisible();
      await selectSession(second.window, "Draft A");
      await expect(second.window.getByTestId("composer")).toHaveValue("a draft in A");
      await send(second.window, "say after restart");
      await expect(reply(second.window, "said: after restart")).toBeVisible();
    } finally {
      await tearDown(second);
    }
  } finally {
    await tearDown(rig);
  }
});

test("an MCP sign-in link from a thread's runtime reaches main's handler", async () => {
  test.setTimeout(150_000);
  const oauth = await startOAuthMcpServer();
  const stub = await createStubBrowser("approve");
  const rig = await setUp({ env: stub.env });
  try {
    await writeFile(
      join(rig.agentDir, "mcp.json"),
      JSON.stringify({ mcpServers: { "oauth-server": { url: oauth.url } } }),
    );
    await createNamedThread(rig.window, "Sign-in A");
    // Skipping the card unblocks the composer; `/mcp login` then runs in the thread's runtime.
    await rig.window
      .getByTestId("transcript")
      .getByTestId("mcp-card")
      .getByRole("button", { name: "Skip" })
      .click();
    await send(rig.window, "/mcp login oauth-server");
    await expect
      .poll(() =>
        rig.harness.electronApp.evaluate(
          () =>
            (
              globalThis as { __PI_APP_TEST_HOOKS?: { signInUrlsOpened(): string[] } }
            ).__PI_APP_TEST_HOOKS?.signInUrlsOpened() ?? [],
        ),
      )
      .toContainEqual(expect.stringContaining(new URL(oauth.url).origin));
  } finally {
    await tearDown(rig);
    await oauth.close();
  }
});

/** Two steps for "whoami": find the shared server's tool, call it; then report its answer. */
function withSharedWhoami(request: ScriptedChatRequest): ScriptedReply {
  let asked = -1;
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    if (request.messages[index]?.role === "user") {
      asked = index;
      break;
    }
  }
  if (request.messages[asked]?.content !== "whoami") return directives(request);
  const results = request.messages.slice(asked).filter((message) => message.role === "tool");
  if (results.length === 0) return { tool: "tool_search", args: { query: "whoami" } };
  if (results.length === 1) {
    return request.toolNames.includes("mcp__pid__whoami")
      ? { tool: "mcp__pid__whoami", args: {} }
      : { text: "no whoami tool" };
  }
  return { text: `result: ${results.at(-1)?.content}` };
}

async function sharedWhoami(window: Page): Promise<number> {
  await send(window, "whoami");
  const answer = reply(window, "result: ").filter({ hasText: "pid=" }).last();
  await expect(answer).toBeVisible();
  return Number(/pid=(\d+)/.exec((await answer.textContent()) ?? "")?.[1]);
}

test("a family runtime crash leaves shared MCP servers and other families' calls working", async () => {
  test.setTimeout(240_000);
  const rig = await setUp({
    reply: withSharedWhoami,
    env: {
      // TASK-214's fixture server, run once for the whole app by main's MCP hub.
      PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify({
        pid: {
          command: process.execPath,
          args: [require.resolve("../helpers/pid-mcp-server.mjs")],
          scope: "app",
        },
      }),
    },
  });
  const hubServers = () =>
    rig.harness.electronApp.evaluate(() =>
      (
        globalThis as unknown as {
          __PI_APP_TEST_HOOKS: { mcpServers(): { name: string; scopeKey: string; pid: number }[] };
        }
      ).__PI_APP_TEST_HOOKS
        .mcpServers()
        .filter((copy) => copy.name === "pid" && copy.scopeKey !== "answers")
        .map((copy) => copy.pid),
    );
  try {
    await createNamedThread(rig.window, "Shared B");
    const fromB = await sharedWhoami(rig.window);
    await createNamedThread(rig.window, "Shared A");
    const fromA = await sharedWhoami(rig.window);
    expect(fromA).toBe(fromB);
    expect(await hubServers()).toEqual([fromB]);
    const aRuntime = await familyPid(rig, "Shared A");
    const bRuntime = await familyPid(rig, "Shared B");

    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    expect(await hubServers()).toEqual([fromB]);
    expect(alive(fromB)).toBe(true);

    await selectSession(rig.window, "Shared B");
    expect(await sharedWhoami(rig.window)).toBe(fromB);
    expect(await familyPid(rig, "Shared B")).toBe(bRuntime);

    await selectSession(rig.window, "Shared A");
    expect(await sharedWhoami(rig.window)).toBe(fromB);
    expect(await familyPid(rig, "Shared A")).not.toBe(aRuntime);
    expect(await hubServers()).toEqual([fromB]);
  } finally {
    await tearDown(rig);
  }
});

test("main acknowledges a thread's event only after it has handled it", async () => {
  test.setTimeout(150_000);
  let releaseModel!: () => void;
  const modelGate = new Promise<void>((resolve) => {
    releaseModel = resolve;
  });
  const rig = await setUp({
    reply: async (request) => {
      if (request.messages.some((message) => message.content === "say gated")) await modelGate;
      return directives(request);
    },
  });
  try {
    await createNamedThread(rig.window, "Ack A");
    const state = await getDesktopState(rig.window);
    const target = { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
    const received = () =>
      rig.harness.electronApp.evaluate(
        (_electron, ref) =>
          (
            globalThis as unknown as {
              __PI_APP_TEST_HOOKS: { sessionEventsReceived(r: typeof ref): number };
            }
          ).__PI_APP_TEST_HOOKS.sessionEventsReceived(ref),
        target,
      );
    const hook = (name: "holdSessionEvents" | "releaseSessionEvents" | "roundTripRuntime") =>
      rig.harness.electronApp.evaluate(
        (_electron, input) =>
          (
            globalThis as unknown as {
              __PI_APP_TEST_HOOKS: Record<string, (r: unknown) => unknown>;
            }
          ).__PI_APP_TEST_HOOKS[input.name]!(input.ref),
        { name, ref: target },
      );
    await send(rig.window, "say gated");
    await expect
      .poll(() => rig.model.requests.some((r) => r.messages.some((m) => m.content === "say gated")))
      .toBe(true);
    // Main holds its handling; then the reply streams in and the runtime has events to send.
    await hook("holdSessionEvents");
    const held = await received();
    releaseModel();
    await expect.poll(received).toBe(held + 1);
    // Every event the runtime sent before this answer has reached main by now.
    await hook("roundTripRuntime");
    expect(await received()).toBe(held + 1);
    await hook("releaseSessionEvents");
    await expect(reply(rig.window, "said: gated")).toBeVisible();
    expect(await received()).toBeGreaterThan(held + 1);
  } finally {
    releaseModel();
    await tearDown(rig);
  }
});

/** Starts `crash_on_signal` in the selected thread and waits until its tool runs. */
async function armCrash(rig: Rig, name: string): Promise<string> {
  const started = rig.file(`${name}-started`);
  const go = rig.file(`${name}-go`);
  await send(rig.window, `tool crash_on_signal ${JSON.stringify({ started, go })}`);
  await expect.poll(() => existsSync(started)).toBe(true);
  return go;
}

test("queued messages go back to the composer after a crash and are not sent", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  let relaunched: Rig | undefined;
  try {
    await createNamedThread(rig.window, "Queue A");
    const aId = await sessionIdOf(rig.window, "Queue A");
    const go = await armCrash(rig, "queue");
    await send(rig.window, "first");
    // "second" carries an image.
    await pasteTinyPng(rig.window, "queued.png");
    await expect(rig.window.locator(".composer-attachment--image")).toHaveCount(1);
    await send(rig.window, "second");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(2);
    await expect(rig.window.locator(".composer-attachment--image")).toHaveCount(0);
    await rig.window.getByTestId("composer").fill("draft");
    // The draft is saved in main before the crash.
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe("draft");
    const requestsBefore = rig.model.requests.length;
    await writeFile(go, "");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(0);
    await expect(rig.window.getByTestId("composer")).toHaveValue("draft\n\nfirst\n\nsecond");
    await expect(rig.window.locator(".composer-attachment--image")).toHaveCount(1);
    expect(
      (await processes(rig.harness)).some((entry) =>
        entry.sessionKeys.some((key) => key.endsWith(`::${aId}`)),
      ),
    ).toBe(false);
    const sinceCrash = rig.model.requests.slice(requestsBefore);

    // The image is saved like any composer attachment: it is still there after a relaunch.
    await tearDown(rig);
    relaunched = await setUp({
      userDataDir: rig.userDataDir,
      dir: rig.dir,
      workspacePath: rig.workspacePath,
    });
    const window = relaunched.window;
    await expect(window.locator(".chat-header__title")).toHaveText("Queue A");
    const image = window.locator(".composer-attachment--image");
    await expect(image).toHaveCount(1);

    await window.getByTestId("composer").fill("");
    await image.getByRole("button", { name: "Remove queued.png" }).click();
    await expect(image).toHaveCount(0);
    await send(window, "say barrier");
    await expect(reply(window, "said: barrier")).toBeVisible();
    const since = [...sinceCrash, ...relaunched.model.requests];
    const forA = since.filter((request) =>
      request.messages.some((message) => message.content === "say barrier"),
    );
    expect(forA).toHaveLength(1);
    expect(
      since.some((request) =>
        request.messages.some(
          (message) =>
            message.role === "user" &&
            (message.content === "first" || message.content === "second"),
        ),
      ),
    ).toBe(false);
  } finally {
    await tearDown(rig);
    if (relaunched) await tearDown(relaunched);
  }
});

/** The message lands in thread A's family from thread B, which runs in its own process. */
async function holdScenario(rig: Rig, names: { a: string; b: string }) {
  await createNamedThread(rig.window, names.b);
  const state = await getDesktopState(rig.window);
  const bRef = { workspaceId: state.selectedWorkspaceId!, sessionId: state.selectedSessionId! };
  await createNamedThread(rig.window, names.a);
  const after = await getDesktopState(rig.window);
  const aId = `${after.selectedWorkspaceId}:${after.selectedSessionId}`;
  return { bRef, aId };
}

function userTexts(request: ScriptedChatRequest): string[] {
  return request.messages.filter((message) => message.role === "user").map((m) => m.content);
}

/** The thread's next run carries the held message right after its own first message. */
async function expectHeldWithNextRun(
  rig: Rig,
  held: string,
  barrier: string,
  since: number,
): Promise<void> {
  const { window } = rig;
  await window.getByTestId("composer").fill("");
  await send(window, barrier);
  const row = window.getByTestId("transcript").getByTestId("thread-message-row");
  await expect(row).toHaveCount(1, { timeout: 30_000 });
  await expect(row.getByTestId("thread-message-preview")).toHaveText(held);
  await expect(
    window.getByTestId("transcript").locator(".timeline-item__bubble", { hasText: held }),
  ).toHaveCount(0);
  const forA = rig.model.requests
    .slice(since)
    .filter((request) => request.messages.some((message) => message.content === barrier));
  expect(forA).toHaveLength(1);
  const users = userTexts(forA[0]!);
  const at = users.indexOf(barrier);
  expect(at).toBeGreaterThanOrEqual(0);
  expect(users[at + 1]).toContain(held);
}

test("a thread message waiting at a crash goes with the next run and never into the composer", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const held = "Held hand-over 7H";
  try {
    const { bRef, aId } = await holdScenario(rig, { a: "Held A", b: "Held B" });
    const go = await armCrash(rig, "held");
    await rig.window.getByTestId("composer").fill("draft");
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe("draft");
    const sent = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: bRef,
      params: { thread_id: aId, message: held },
    });
    expect(sent.details?.status).toBe("queued");
    const requestsBefore = rig.model.requests.length;
    await writeFile(go, "");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await expect(rig.window.getByTestId("composer")).toHaveValue("draft");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(0);
    await expect(rig.window.getByTestId("transcript")).not.toContainText(held);
    await rig.window.waitForTimeout(2_000);
    expect(
      rig.model.requests
        .slice(requestsBefore)
        .some((request) => request.messages.some((message) => message.content.includes(held))),
    ).toBe(false);
    await expectHeldWithNextRun(rig, held, "say barrier", requestsBefore);
  } finally {
    await tearDown(rig);
  }
});

test("a thread message waiting at Restart pi goes with the next run and never into the composer", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const held = "Held after restart 8R";
  const gate = rig.file("held-restart-gate");
  const go = rig.file("held-restart-go");
  try {
    const { bRef, aId } = await holdScenario(rig, { a: "Held restart A", b: "Held restart B" });
    await writeFile(gate, "");
    await send(rig.window, `tool spin_on_signal ${JSON.stringify({ go, gate })}`);
    await expect(rig.window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run");
    await rig.window.getByTestId("composer").fill("draft stays");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).composerDraft)
      .toBe("draft stays");
    const sent = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: bRef,
      params: { thread_id: aId, message: held },
    });
    expect(sent.details?.status).toBe("queued");
    await writeFile(go, "");
    await expect(status(rig.window)).toContainText("pi is busy");
    const requestsBefore = rig.model.requests.length;
    await rig.window.getByRole("button", { name: "Restart pi", exact: true }).click();
    await expect(rig.window.getByTestId("send")).not.toHaveAttribute("aria-label", "Stop run");
    await expect(status(rig.window)).toHaveCount(0);
    await expect(rig.window.getByTestId("composer")).toHaveValue("draft stays");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(0);
    await expect(rig.window.getByTestId("transcript")).not.toContainText(held);
    await rig.window.waitForTimeout(2_000);
    expect(
      rig.model.requests
        .slice(requestsBefore)
        .some((request) => request.messages.some((message) => message.content.includes(held))),
    ).toBe(false);
    await expectHeldWithNextRun(rig, held, "say restarted", requestsBefore);
  } finally {
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

test("a thread message held by Stop goes with the next run after a crash", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const held = "Held through stop 4S";
  try {
    const { bRef, aId } = await holdScenario(rig, { a: "Held stop A", b: "Held stop B" });
    const pid = await familyPid(rig, "Held stop A");
    await send(rig.window, "hang");
    await expect
      .poll(() => rig.model.requests.some((r) => r.messages.some((m) => m.content === "hang")))
      .toBe(true);
    const sent = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: bRef,
      params: { thread_id: aId, message: held },
    });
    expect(sent.details?.status).toBe("queued");
    await rig.window.getByRole("button", { name: "Stop run", exact: true }).click();
    await expect(rig.window.getByTestId("send")).not.toHaveAttribute("aria-label", "Stop run");
    const requestsAtStop = rig.model.requests.length;
    process.kill(pid, "SIGKILL");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await expect(rig.window.getByTestId("composer")).toHaveValue("");
    await expect(rig.window.getByTestId("queued-composer-message")).toHaveCount(0);
    await rig.window.waitForTimeout(2_000);
    expect(
      rig.model.requests
        .slice(requestsAtStop)
        .some((request) => request.messages.some((message) => message.content.includes(held))),
    ).toBe(false);
    await send(rig.window, "say after stop");
    await expect
      .poll(
        () =>
          rig.model.requests
            .findLast((r) => r.messages.some((m) => m.content === "say after stop"))
            ?.messages.filter((m) => m.role === "user" && m.content.includes(held)).length,
      )
      .toBe(1);
    const users = userTexts(
      rig.model.requests.findLast((r) => r.messages.some((m) => m.content === "say after stop"))!,
    );
    expect(users[users.indexOf("say after stop") + 1]).toContain(held);
  } finally {
    await tearDown(rig);
  }
});

test("a thread message steers past a queued shell command", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const held = "Steer behind shell 5S";
  try {
    const { bRef, aId } = await holdScenario(rig, { a: "Shell steer A", b: "Shell steer B" });
    const go = rig.file("shell-steer-go");
    const gate = rig.file("shell-steer-never");
    await send(rig.window, `tool spin_on_signal ${JSON.stringify({ go, gate })}`);
    await expect(rig.window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run");
    await rig.window.getByTestId("composer").fill("!printf queued_shell");
    await rig.window.getByTestId("composer").press("Enter");
    await expect(rig.window.getByTestId("queued-composer-message")).toContainText("queued_shell");
    const sent = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: bRef,
      params: { thread_id: aId, message: held },
    });
    expect(sent.details?.status).toBe("queued");
    await writeFile(go, "");
    const next = () =>
      rig.model.requests.find((r) =>
        r.messages.some((m) => m.role === "tool" && m.content.includes("released")),
      );
    await expect.poll(() => next() !== undefined).toBe(true);
    expect(next()!.messages.some((m) => m.content.includes(held))).toBe(true);
  } finally {
    await tearDown(rig);
  }
});

test("a follow-up that Restart pi cut off becomes a failed message", async () => {
  test.setTimeout(150_000);
  let gate = "";
  const rig = await setUp({
    reply: (request) => {
      const user = request.messages.filter((m) => m.role === "user").at(-1)?.content;
      if (user?.includes("start non-composer run")) {
        return { tool: "spin_until_released", args: { gate } };
      }
      return directives(request);
    },
  });
  gate = rig.file("follow-up-gate");
  try {
    const { bRef, aId } = await holdScenario(rig, { a: "Follow A", b: "Follow B" });
    await writeFile(gate, "");
    const starter = runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: bRef,
      params: { thread_id: aId, message: "start non-composer run" },
    });
    starter.catch(() => undefined);
    await expect(status(rig.window)).toContainText("pi is busy");
    const unsent = "unaccepted follow-up 1F";
    await rig.window.getByTestId("composer").fill(unsent);
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe(unsent);
    await rig.window.getByTestId("composer").press("Enter");
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe("");
    await rig.window.getByRole("button", { name: "Restart pi", exact: true }).click();
    await starter.catch(() => undefined);
    const row = rig.window.locator(".timeline-item--user", { hasText: unsent });
    await expect(row.getByTestId("send-status")).toContainText("Failed to send");
    await expect(rig.window.getByTestId("composer")).toHaveValue("");
  } finally {
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

test("a refused follow-up and the moved queue both stay in the composer after Restart pi", async () => {
  test.setTimeout(150_000);
  let gate = "";
  let go = "";
  const rig = await setUp({
    reply: (request) => {
      const user = request.messages.filter((m) => m.role === "user").at(-1)?.content;
      if (user?.includes("start non-composer gated run")) {
        return { tool: "spin_on_signal", args: { gate, go } };
      }
      return directives(request);
    },
  });
  gate = rig.file("refused-gate");
  go = rig.file("refused-go");
  const accepted = "accepted follow-up 2A";
  const refused = "refused follow-up 2R";
  try {
    const { bRef, aId } = await holdScenario(rig, { a: "Refused A", b: "Refused B" });
    await writeFile(gate, "");
    const starter = runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: bRef,
      params: { thread_id: aId, message: "start non-composer gated run" },
    });
    starter.catch(() => undefined);
    await expect(rig.window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run");
    const composer = rig.window.getByTestId("composer");
    await composer.fill(accepted);
    await composer.press("Enter");
    await expect(rig.window.getByTestId("queued-composer-message")).toContainText(accepted);
    await writeFile(go, "");
    await expect(status(rig.window)).toContainText("pi is busy");
    await composer.fill(refused);
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe(refused);
    await composer.press("Enter");
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe("");
    await rig.window.getByRole("button", { name: "Restart pi", exact: true }).click();
    await starter.catch(() => undefined);
    await expect
      .poll(async () => {
        const draft = (await getDesktopState(rig.window)).composerDraft;
        return [accepted, refused].map((text) => draft.split(text).length - 1);
      })
      .toEqual([1, 0]);
    // The refused one stays as a failed row instead.
    const row = rig.window.locator(".timeline-item--user", { hasText: refused });
    await expect(row).toHaveCount(1);
    await expect(rig.window.getByTestId("send-status")).toContainText("Failed to send");
  } finally {
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

test("two identical follow-ups are both kept after Restart pi", async () => {
  test.setTimeout(150_000);
  let gate = "";
  let go = "";
  const rig = await setUp({
    reply: (request) => {
      const user = request.messages.filter((m) => m.role === "user").at(-1)?.content;
      if (user?.includes("start non-composer gated run")) {
        return { tool: "spin_on_signal", args: { gate, go } };
      }
      return directives(request);
    },
  });
  gate = rig.file("same-gate");
  go = rig.file("same-go");
  const accepted = "same follow-up 3S";
  const refused = accepted;
  try {
    const { bRef, aId } = await holdScenario(rig, { a: "Same A", b: "Same B" });
    await writeFile(gate, "");
    const starter = runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: bRef,
      params: { thread_id: aId, message: "start non-composer gated run" },
    });
    starter.catch(() => undefined);
    await expect(rig.window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run");
    const composer = rig.window.getByTestId("composer");
    await composer.fill(accepted);
    await composer.press("Enter");
    await expect(rig.window.getByTestId("queued-composer-message")).toContainText(accepted);
    await writeFile(go, "");
    await expect(status(rig.window)).toContainText("pi is busy");
    await composer.fill(refused);
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe(refused);
    await composer.press("Enter");
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe("");
    await rig.window.getByRole("button", { name: "Restart pi", exact: true }).click();
    await starter.catch(() => undefined);
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe(accepted);
    const row = rig.window.locator(".timeline-item--user", { hasText: refused });
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId("send-status")).toContainText("Failed to send", {
      timeout: 30_000,
    });
  } finally {
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});

test("a fork made in a thread with a desktop view runs in its own family", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Fork source");
    await send(rig.window, "say seed");
    await expect(reply(rig.window, "said: seed")).toBeVisible();
    const sourcePid = await familyPid(rig, "Fork source");
    const sourceId = await sessionIdOf(rig.window, "Fork source");
    const workspaceId = (await getDesktopState(rig.window)).workspaces[0]!.id;
    await rig.window.evaluate((input) => globalThis.window.piApp!.forkThread(input), {
      sourceWorkspaceId: workspaceId,
      sourceSessionId: sourceId,
      rootWorkspaceId: workspaceId,
      environment: "local" as const,
      userMessageIndex: 0,
      position: "after" as const,
    });
    await expect.poll(async () => (await getDesktopState(rig.window)).threadStarts.length).toBe(0);
    const forkId = (await getDesktopState(rig.window)).selectedSessionId;
    expect(forkId).not.toBe(sourceId);
    await expect
      .poll(
        async () =>
          (await processes(rig.harness)).find((entry) =>
            entry.sessionKeys.some((key) => key.endsWith(`::${forkId}`)),
          )?.pid,
      )
      .toBeDefined();
    const forkProcess = (await processes(rig.harness)).find((entry) =>
      entry.sessionKeys.some((key) => key.endsWith(`::${forkId}`)),
    );
    expect(forkProcess!.pid).not.toBe(sourcePid);
    expect(forkProcess!.sessionKeys.some((key) => key.endsWith(`::${sourceId}`))).toBe(false);
  } finally {
    await tearDown(rig);
  }
});

test("an extension view opens in a thread whose family recovered from a crash", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    await createNamedThread(rig.window, "Recover view");
    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    // The next use starts the family's process again.
    await send(rig.window, "say back");
    await expect(reply(rig.window, "said: back")).toBeVisible();
    await expect(status(rig.window)).toHaveCount(0);
    await openRuntimeView(rig.window);
    const frame = rig.window.frameLocator('[data-testid="extension-view-frame"]');
    await expect(frame.locator("#info")).toContainText(
      `pid:${await familyPid(rig, "Recover view")}`,
    );
  } finally {
    await tearDown(rig);
  }
});

test("a crash ends the shell commands its family's process started", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  const pidFile = rig.file("shell-pid");
  const endGate = rig.file("shell-end");
  try {
    await createNamedThread(rig.window, "Shell lead");
    await send(
      rig.window,
      `tool create_child_thread ${JSON.stringify({ prompt: "say child started" })}`,
    );
    await expect.poll(async () => (await sessionChildren(rig.window)).length).toBe(1);
    await expect(reply(rig.window, "result:")).toBeVisible();
    const child = (await sessionChildren(rig.window))[0]!;
    // A user shell command that keeps running in the lead.
    await send(
      rig.window,
      `!node -e 'require("fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => { if (require("fs").existsSync(${JSON.stringify(endGate)})) process.exit(0); }, 50);'`,
    );
    await expect.poll(() => existsSync(pidFile)).toBe(true);
    const shellChild = Number(await readFile(pidFile, "utf8"));
    expect(alive(shellChild)).toBe(true);
    await selectById(rig.window, child.id);
    await expect(reply(rig.window, "said: child started")).toBeVisible();
    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    await expect.poll(() => alive(shellChild)).toBe(false);
  } finally {
    await writeFile(endGate, "");
    await tearDown(rig);
  }
});

/** Runs a user shell command that leaves `sleep 300` running in the background; its pid. */
async function leaveBackgroundSleep(rig: Rig, title: string): Promise<number> {
  const pidFile = rig.file(`${title.replace(/\W/g, "-")}-sleep-pid`);
  await send(
    rig.window,
    `!sleep 300 </dev/null >/dev/null 2>&1 & echo $! > ${JSON.stringify(pidFile)}`,
  );
  await expect.poll(() => existsSync(pidFile)).toBe(true);
  await expect.poll(async () => (await readFile(pidFile, "utf8")).trim().length).toBeGreaterThan(0);
  const pid = Number((await readFile(pidFile, "utf8")).trim());
  expect(alive(pid)).toBe(true);
  // The shell command itself has finished; only its background process is left.
  const id = await sessionIdOf(rig.window, title);
  await expect
    .poll(
      async () =>
        (await getDesktopState(rig.window)).workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === id)?.status,
    )
    .toBe("idle");
  return pid;
}

test("a background process a shell command left behind ends when its family crashes", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  let sleepPid: number | undefined;
  try {
    await createNamedThread(rig.window, "Background crash");
    sleepPid = await leaveBackgroundSleep(rig, "Background crash");
    await send(rig.window, "tool crash_runtime");
    await expect(status(rig.window)).toContainText("pi stopped unexpectedly");
    expect(alive(sleepPid)).toBe(false);
  } finally {
    if (sleepPid && alive(sleepPid)) process.kill(sleepPid, "SIGKILL");
    await tearDown(rig);
  }
});

test("new thread shows Starting pi and starts the thread once pi is ready", async () => {
  test.setTimeout(150_000);
  const startGate = (await makeUserDataDir("pi-gui-start-gate-")) + "/gate";
  await writeFile(startGate, "");
  const rig = await setUp({ env: { PI_APP_TEST_RUNTIME_START_GATE: startGate } });
  try {
    const threadCount = async () =>
      (await getDesktopState(rig.window)).workspaces.flatMap((workspace) => workspace.sessions)
        .length;
    const before = await threadCount();
    await openNewThread(rig.window);
    await rig.window.getByLabel("New thread prompt").fill("say from new thread");
    await expect(status(rig.window)).toContainText("Starting pi...");
    await expect(rig.window.getByText(/connect a provider/i)).toHaveCount(0);
    const start = rig.window.getByRole("button", { name: "Start thread" });
    await expect(start).toBeEnabled();
    await start.click();
    await rm(startGate);
    await expect(reply(rig.window, "said: from new thread")).toBeVisible();
    expect(await threadCount()).toBe(before + 1);
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
});

test("a slash command sent while pi starts is kept until pi is ready", async () => {
  test.setTimeout(150_000);
  const first = await setUp();
  const { userDataDir, dir, workspacePath } = first;
  try {
    await createNamedThread(first.window, "Command A");
  } finally {
    await tearDown(first);
  }
  const startGate = (await makeUserDataDir("pi-gui-start-gate-")) + "/gate";
  await writeFile(startGate, "");
  const rig = await setUp({
    userDataDir,
    dir,
    workspacePath,
    env: { PI_APP_TEST_RUNTIME_START_GATE: startGate },
  });
  const runs = async () =>
    (await readFile(rig.file("command-runs.log"), "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean).length;
  try {
    await expect(rig.window.locator(".chat-header__title")).toHaveText("Command A");
    const aId = await sessionIdOf(rig.window, "Command A");
    const composer = rig.window.getByTestId("composer");
    await composer.fill("/record-run");
    await composer.press("Enter");
    await expect(status(rig.window)).toContainText("Starting pi...");
    await expect(composer).toHaveValue("/record-run");
    await expect(rig.window.getByTestId("composer-action-errors")).toContainText(
      "Send the command again",
    );
    await rig.window.keyboard.press(desktopShortcut(","));
    await expect(rig.window.getByTestId("settings-surface")).toBeVisible({ timeout: 5_000 });
    await rig.window.keyboard.press("Escape");
    expect(existsSync(startGate)).toBe(true);
    expect(await runs()).toBe(0);
    await rm(startGate);
    await expect(status(rig.window)).toHaveCount(0);
    // pi is ready and its commands are loaded; nothing runs until the user sends again.
    const commandsKey = `${(await getDesktopState(rig.window)).selectedWorkspaceId}:${aId}`;
    await expect
      .poll(async () =>
        ((await getDesktopState(rig.window)).sessionCommandsBySession[commandsKey] ?? []).map(
          (command) => command.name,
        ),
      )
      .toContain("record-run");
    await rig.window.waitForTimeout(1_000);
    expect(await runs()).toBe(0);
    // A's commands are loaded, so the slash menu opens; Enter on it only picks the command.
    await composer.focus();
    const slashMenu = rig.window.getByTestId("slash-menu");
    await expect(slashMenu).toBeVisible();
    await composer.press("Enter");
    await expect(slashMenu).toHaveCount(0);
    await expect(composer).toHaveValue("/record-run ");
    await composer.press("Enter");
    await expect.poll(runs).toBe(1);
    const aPid = (await processes(rig.harness)).find(
      (entry) => entry.kind === "family" && entry.family.endsWith(`::${aId}`),
    )?.pid;
    expect(aPid).toBeGreaterThan(0);
    expect((await readFile(rig.file("command-runs.log"), "utf8")).trim()).toBe(`run ${aPid}`);
    await expect(composer).toHaveValue("");
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
});

/** Saved threads with one exchange each, then the app opens again with the start gate set. */
async function relaunchWithThreads(
  titles: readonly string[],
  gateFileExists: boolean,
): Promise<{ rig: Rig; startGate: string }> {
  const first = await setUp();
  const { userDataDir, dir, workspacePath } = first;
  try {
    for (const title of titles) {
      await createNamedThread(first.window, title);
      await send(first.window, `say in ${title}`);
      await expect(reply(first.window, `said: in ${title}`)).toBeVisible();
    }
    await createNamedThread(first.window, "Select A");
  } finally {
    await tearDown(first);
  }
  const startGate = (await makeUserDataDir("pi-gui-start-gate-")) + "/gate";
  if (gateFileExists) await writeFile(startGate, "");
  const rig = await setUp({
    userDataDir,
    dir,
    workspacePath,
    env: { PI_APP_TEST_RUNTIME_START_GATE: startGate },
  });
  await expect(rig.window.locator(".chat-header__title")).toHaveText("Select A");
  return { rig, startGate };
}

test("selecting a thread while pi starts leaves the window free and loads its history", async () => {
  test.setTimeout(150_000);
  const { rig, startGate } = await relaunchWithThreads(["Select B"], true);
  const main = () => getDesktopState(rig.window);
  try {
    const bId = await sessionIdOf(rig.window, "Select B");
    await selectSession(rig.window, "Select B");
    await expect(status(rig.window)).toContainText("Starting pi...");
    await expect(rig.window.getByTestId("transcript-skeleton")).toBeVisible();
    // The window shows Settings at once by itself; main's state shows whether main got there.
    await rig.window.keyboard.press(desktopShortcut(","));
    await expect.poll(async () => (await main()).activeView, { timeout: 5_000 }).toBe("settings");
    await rig.window.keyboard.press("Escape");
    await expect.poll(async () => (await main()).activeView, { timeout: 5_000 }).toBe("threads");
    expect(existsSync(startGate)).toBe(true);
    await rm(startGate);
    await expect(reply(rig.window, "said: in Select B")).toBeVisible({ timeout: 30_000 });
    await expect(rig.window.locator(".chat-header__title")).toHaveText("Select B");
    expect((await main()).selectedSessionId).toBe(bId);
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
});

test("a late history load does not replace a newer selection", async () => {
  test.setTimeout(150_000);
  const { rig, startGate } = await relaunchWithThreads(["Select B", "Select C"], false);
  const main = () => getDesktopState(rig.window);
  try {
    const bId = await sessionIdOf(rig.window, "Select B");
    const cId = await sessionIdOf(rig.window, "Select C");
    const workspaceId = (await main()).selectedWorkspaceId;
    await selectSession(rig.window, "Select B");
    await expect(reply(rig.window, "said: in Select B")).toBeVisible({ timeout: 30_000 });
    // From here a runtime start waits, so C's history load ends after B is selected again.
    await writeFile(startGate, "");
    await selectSession(rig.window, "Select C");
    await expect(status(rig.window)).toContainText("Starting pi...");
    await selectSession(rig.window, "Select B");
    await expect.poll(async () => (await main()).selectedSessionId, { timeout: 5_000 }).toBe(bId);
    await expect(reply(rig.window, "said: in Select B")).toBeVisible();
    await rig.window.evaluate(() => {
      const log: Array<[string, boolean, boolean, boolean]> = [];
      (
        window as unknown as { __lateLoadLog: Array<[string, boolean, boolean, boolean]> }
      ).__lateLoadLog = log;
      new MutationObserver(() => {
        const transcript = document.querySelector('[data-testid="transcript"]')?.textContent ?? "";
        log.push([
          document.querySelector(".chat-header__title")?.textContent ?? "",
          transcript.includes("said: in Select B"),
          transcript.includes("said: in Select C"),
          Boolean(document.querySelector('[data-testid="transcript-skeleton"]')),
        ]);
      }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    });
    await rm(startGate);
    // C's commands arrive at the end of C's history load.
    await expect
      .poll(
        async () => ((await main()).sessionCommandsBySession[`${workspaceId}:${cId}`] ?? []).length,
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    await rig.window.waitForTimeout(1_000);
    await expect(rig.window.locator(".chat-header__title")).toHaveText("Select B");
    expect((await main()).selectedSessionId).toBe(bId);
    await expect(reply(rig.window, "said: in Select C")).toHaveCount(0);
    const log = await rig.window.evaluate(
      () =>
        (window as unknown as { __lateLoadLog: Array<[string, boolean, boolean, boolean]> })
          .__lateLoadLog,
    );
    for (const entry of log) {
      expect(entry).toEqual(["Select B", true, false, false]);
    }
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
});

test("the window opens and quit works while pi has not started", async () => {
  test.setTimeout(150_000);
  const first = await setUp();
  const { userDataDir, dir, workspacePath } = first;
  try {
    await createNamedThread(first.window, "Saved A");
    await send(first.window, "say saved");
    await expect(reply(first.window, "said: saved")).toBeVisible();
  } finally {
    await tearDown(first);
  }
  // As after a quit during A's turn: the catalog still says A is running.
  const catalogsPath = join(userDataDir, "catalogs.json");
  const catalogs = JSON.parse(await readFile(catalogsPath, "utf8")) as {
    sessions: { title: string; status: string }[];
  };
  for (const session of catalogs.sessions) {
    if (session.title === "Saved A") session.status = "running";
  }
  expect(catalogs.sessions.some((session) => session.status === "running")).toBe(true);
  await writeFile(catalogsPath, JSON.stringify(catalogs));

  const startGate = (await makeUserDataDir("pi-gui-start-gate-")) + "/gate";
  await writeFile(startGate, "");
  const rig = await setUp({
    userDataDir,
    dir,
    workspacePath,
    env: { PI_APP_TEST_RUNTIME_START_GATE: startGate },
  });
  try {
    await expect(rig.window.locator(".session-row__select", { hasText: "Saved A" })).toBeVisible();
    await expect(rig.window.locator(".chat-header__title")).toHaveText("Saved A");
    await expect(status(rig.window)).toContainText("Starting pi...");
    const savedA = (await getDesktopState(rig.window)).workspaces
      .flatMap((workspace) => workspace.sessions)
      .find((session) => session.title === "Saved A");
    expect(savedA?.status).not.toBe("running");
    await rig.window.keyboard.press(desktopShortcut(","));
    const settings = rig.window.getByTestId("settings-surface");
    await expect(settings).toBeVisible();
    await expect(settings.getByTestId("runtime-status")).toContainText("Starting pi...");
    const pids = (await processes(rig.harness)).map((entry) => entry.pid);
    expect(pids.length).toBeGreaterThan(0);
    // Quit while every runtime is still held before ready.
    await rig.harness.close();
    expect(existsSync(startGate)).toBe(true);
    for (const pid of pids) await expect.poll(() => alive(pid)).toBe(false);
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
});

function staged(cwd: string): string {
  return execFileSync("git", ["diff", "--cached", "--name-only"], { cwd, encoding: "utf8" });
}

test("an agent's forced git command asks the user and runs only after Allow once", async () => {
  test.setTimeout(150_000);
  const rig = await setUp({ git: true });
  try {
    await createNamedThread(rig.window, "Plain thread");
    await writeFile(join(rig.workspacePath, "a.md"), "a\n");
    await writeFile(join(rig.workspacePath, "b.md"), "b\n");
    await send(
      rig.window,
      `tool bash ${JSON.stringify({ command: "git add -f a.md && echo staged-a" })}`,
    );
    const card = rig.window.locator("[data-question-card]");
    const body = rig.window.getByTestId("question-record-body").last();
    await expect(card).toContainText("Allow a forced git command?");
    await expect(body).toContainText("git add -f a.md && echo staged-a");
    await expect(body).toContainText(rig.workspacePath);
    expect(staged(rig.workspacePath)).toBe("");
    await expect(card.getByRole("checkbox", { name: "Refuse" })).toBeVisible();
    await expect(card.getByRole("checkbox", { name: "Allow once" })).toBeVisible();
    await answerCard(rig.window, "Allow once");
    await expect(reply(rig.window, "staged-a").first()).toBeVisible();
    expect(staged(rig.workspacePath)).toBe("a.md\n");
    await send(rig.window, `tool bash ${JSON.stringify({ command: "git add --force b.md" })}`);
    await expect(card).toContainText("Allow a forced git command?");
    await expect(body).toContainText("git add --force b.md");
    expect(staged(rig.workspacePath)).toBe("a.md\n");
  } finally {
    await tearDown(rig);
  }
});

test("a refused forced git command does not run", async () => {
  test.setTimeout(150_000);
  const rig = await setUp({ git: true });
  try {
    await createNamedThread(rig.window, "Plain thread");
    await writeFile(join(rig.workspacePath, "notes.md"), "n\n");
    await send(
      rig.window,
      `tool bash ${JSON.stringify({ command: "git add -f notes.md && echo staged" })}`,
    );
    await answerCard(rig.window, "Refuse");
    await expect(
      reply(rig.window, "The user refused this forced git command").first(),
    ).toBeVisible();
    await expect(reply(rig.window, "staged")).toHaveCount(0);
    expect(staged(rig.workspacePath)).toBe("");
  } finally {
    await tearDown(rig);
  }
});
