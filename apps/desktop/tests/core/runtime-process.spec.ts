import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  commitAllInGitRepo,
  createNamedThread,
  getDesktopState,
  initGitRepo,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  selectSession,
  type DesktopHarness,
} from "../helpers/electron-app";
import { installRuntimeFixtureExtension } from "../helpers/runtime-process-fixture";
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
      PI_APP_RUNTIME_IDLE_GRACE_MS: "3600000",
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

async function runTool(rig: Rig, title: string, tool: string, args = "{}"): Promise<void> {
  await send(rig.window, `tool ${tool} ${args}`);
  await expect(reply(rig.window, "result:").last()).toBeVisible();
  void title;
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
    await expect
      .poll(async () => (await readLines(rig.file("loads.log"))).length)
      .toBeGreaterThan(1);
    const loadPids = (await readLines(rig.file("loads.log"))).map((line) =>
      Number(line.split(" ")[1]),
    );
    expect(loadPids.every((pid) => pid !== main)).toBe(true);
    const running = await processes(rig.harness);
    expect(running.some((entry) => entry.kind === "workspace")).toBe(true);
    for (const pid of loadPids) {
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
    await rig.window.getByRole("button", { name: "first option" }).click();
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
    const child = state.orchestrationChildren[0]!;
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
    await expect(reply(rig.window, "result: value:").last()).toBeVisible();
    await expect(reply(rig.window, "result: value:from-lead")).toHaveCount(0);
    const child = (await sessionChildren(rig.window))[0]!;
    await selectById(rig.window, child.id);
    await expect(reply(rig.window, "result: value:from-lead")).toBeVisible();
    await send(rig.window, "tool report_path");
    await expect(reply(rig.window, "PATH:").last()).toBeVisible();
    const mainPath = await rig.harness.electronApp.evaluate(() => process.env.PATH);
    await expect(reply(rig.window, `PATH:${mainPath}`).last()).toBeVisible();
  } finally {
    await tearDown(rig);
  }
});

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
  return state.orchestrationChildren.map((child) => ({
    id: child.childSessionId,
    title: child.title,
  }));
}

test("a family process exits when its threads are no longer in use and starts again when one is opened", async () => {
  test.setTimeout(150_000);
  const rig = await setUp({ env: { PI_APP_RUNTIME_IDLE_GRACE_MS: "0" } });
  try {
    await createNamedThread(rig.window, "Idle A");
    await runTool(rig, "Idle A", "report_pid");
    const firstPid = await familyPid(rig, "Idle A");
    const aId = await sessionIdOf(rig.window, "Idle A");
    await createNamedThread(rig.window, "Idle B");
    await expect.poll(() => alive(firstPid)).toBe(false);
    await expect
      .poll(async () =>
        (await readLines(rig.file("shutdowns.log"))).some((line) =>
          line.includes(String(firstPid)),
        ),
      )
      .toBe(true);
    await expect
      .poll(
        () =>
          existsSync(join(rig.agentDir, "sessions")) &&
          leaseFiles(rig.agentDir).then(
            (files) => files.filter((file) => file.includes(aId)).length,
          ),
      )
      .toBe(0);
    await selectSession(rig.window, "Idle A");
    await expect
      .poll(async () =>
        (await processes(rig.harness)).some((entry) =>
          entry.sessionKeys.some((key) => key.endsWith(`::${aId}`)),
        ),
      )
      .toBe(true);
    expect(await familyPid(rig, "Idle A")).not.toBe(firstPid);
    await send(rig.window, "say again");
    await expect(reply(rig.window, "said: again")).toBeVisible();
  } finally {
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
  try {
    await createNamedThread(rig.window, "Quit A");
    await runTool(rig, "Quit A", "report_pid");
    await createNamedThread(rig.window, "Quit B");
    await runTool(rig, "Quit B", "report_pid");
    await writeFile(gate, "");
    await send(rig.window, `tool spin_until_released ${JSON.stringify({ gate })}`);
    await expect
      .poll(async () => (await processes(rig.harness)).filter((p) => p.kind === "family").length)
      .toBe(2);
    await expect
      .poll(async () => (await processes(rig.harness)).some((p) => p.kind === "workspace"))
      .toBe(true);
    const pids = (await processes(rig.harness)).map((entry) => entry.pid);
    await rig.harness.close();
    for (const pid of pids) await expect.poll(() => alive(pid)).toBe(false);
  } finally {
    await rm(gate, { force: true });
    await tearDown(rig);
  }
});
