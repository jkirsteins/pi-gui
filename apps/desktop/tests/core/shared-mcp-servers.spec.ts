import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  replaceToolLaunchers,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedOpenAiServer,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";
import { makeRealBacklog } from "../helpers/backlog-fixtures";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";

const execFileAsync = promisify(execFile);
const pidServerFile = resolve(__dirname, "..", "helpers", "pid-mcp-server.mjs");

interface Step {
  readonly tool: string;
  readonly args: Record<string, unknown>;
}

interface McpCopy {
  readonly name: string;
  readonly scopeKey: string;
  readonly pid: number;
}

/** Finds `tool` with tool_search, then calls it. */
function findAndCall(
  search: string,
  tool: string,
  args: Record<string, unknown> = {},
): readonly Step[] {
  return [
    { tool: "tool_search", args: { query: search } },
    { tool, args },
  ];
}

const whoami = findAndCall("whoami", "mcp__pid__whoami");

/**
 * A model that runs the steps of the plan whose marker is the newest user message, one tool call
 * per request, then answers with the last tool result. Requests without tools (the thread title)
 * and other messages get plain text.
 */
function scripted(plans: Readonly<Record<string, readonly Step[]>>) {
  return (request: ScriptedChatRequest): ScriptedReply => {
    if (request.toolNames.length === 0) return { text: "Thread title" };
    const asked = lastUserIndex(request);
    const marker = Object.keys(plans).find((key) => request.messages[asked]?.content === key);
    if (!marker) return { text: "Nothing to do" };
    const results = request.messages.slice(asked).filter((message) => message.role === "tool");
    const step = plans[marker]?.[results.length];
    if (step && step.tool !== "tool_search" && !request.toolNames.includes(step.tool)) {
      return { text: `Search found no ${step.tool}` };
    }
    if (step) return { tool: step.tool, args: step.args };
    return { text: `Tool answered: ${results.at(-1)?.content}` };
  };
}

function lastUserIndex(request: ScriptedChatRequest): number {
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    if (request.messages[index]?.role === "user") return index;
  }
  return -1;
}

/** What the last tool of the plan answered the model, once the model has seen it. */
function toolResult(
  model: ScriptedOpenAiServer,
  marker: string,
  steps: readonly Step[],
): string | undefined {
  for (const request of model.requests) {
    const asked = lastUserIndex(request);
    if (request.messages[asked]?.content !== marker) continue;
    const results = request.messages.slice(asked).filter((message) => message.role === "tool");
    if (results.length === steps.length) return results.at(-1)?.content;
  }
  return undefined;
}

async function resultOf(
  model: ScriptedOpenAiServer,
  marker: string,
  steps: readonly Step[],
): Promise<string> {
  await expect.poll(() => toolResult(model, marker, steps), { timeout: 120_000 }).toBeDefined();
  return toolResult(model, marker, steps) ?? "";
}

function pidOf(text: string): number {
  const pid = /pid=(\d+)/.exec(text)?.[1];
  if (!pid) throw new Error(`No process id in: ${text}`);
  return Number(pid);
}

interface SetUpOptions {
  readonly bundled: Record<string, unknown>;
  /** The global `mcp.json` servers; no `mcp.json` is written when omitted. */
  readonly mcpJson?: Record<string, unknown>;
  readonly workspaces?: readonly string[];
  readonly envOverrides?: Record<string, string>;
  /** Answers the model's requests in place of the plans. */
  readonly reply?: (request: ScriptedChatRequest) => ScriptedReply;
}

interface Fixture {
  readonly userDataDir: string;
  readonly model: ScriptedOpenAiServer;
  readonly launch: () => Promise<DesktopHarness>;
}

/** An agent directory with a scripted model, and the bundled servers the app is started with. */
async function setUp(
  options: SetUpOptions & { readonly plans: Readonly<Record<string, readonly Step[]>> },
): Promise<Fixture> {
  const model = await startScriptedOpenAiServer(options.reply ?? scripted(options.plans));
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      enabledModels: ["scripted-test/scripted"],
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl: model.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted" }],
        },
      },
    }),
  );
  if (options.mcpJson) {
    await writeFile(join(agentDir, "mcp.json"), JSON.stringify({ mcpServers: options.mcpJson }));
  }
  const workspaces = options.workspaces ?? [await makeWorkspace("shared-mcp-workspace")];
  return {
    userDataDir,
    model,
    launch: () =>
      launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: workspaces,
        scrubProviderEnv: true,
        testMode: "background",
        envOverrides: {
          PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify(options.bundled),
          ...options.envOverrides,
        },
      }),
  };
}

/** The fixture server as a bundled server; every start of it adds a line to `log`. */
function pidServer(scope: "app" | "project", log: string) {
  return {
    pid: {
      command: process.execPath,
      args: [pidServerFile],
      env: { PID_MCP_LOG: log },
      scope,
    },
  };
}

async function started(log: string): Promise<number[]> {
  const text = await readFile(log, "utf8").catch(() => "");
  return text.split("\n").filter(Boolean).map(Number);
}

async function copies(harness: DesktopHarness): Promise<McpCopy[]> {
  return harness.electronApp.evaluate(() =>
    (
      globalThis as unknown as { __PI_APP_TEST_HOOKS: { mcpServers(): McpCopy[] } }
    ).__PI_APP_TEST_HOOKS.mcpServers(),
  );
}

/** The copies of a server that serve threads, not the ones that only read its answers. */
async function runningCopies(harness: DesktopHarness, name: string): Promise<McpCopy[]> {
  return (await copies(harness)).filter(
    (copy) => copy.name === name && copy.scopeKey !== "answers",
  );
}

async function hubRestarts(harness: DesktopHarness, action: "hold" | "release"): Promise<void> {
  await harness.electronApp.evaluate((_, which) => {
    const hooks = (
      globalThis as unknown as {
        __PI_APP_TEST_HOOKS: { holdHubRestarts(): void; releaseHubRestarts(): void };
      }
    ).__PI_APP_TEST_HOOKS;
    if (which === "hold") hooks.holdHubRestarts();
    else hooks.releaseHubRestarts();
  }, action);
}

async function expireIdle(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(() =>
    (
      globalThis as unknown as { __PI_APP_TEST_HOOKS: { expireIdleMcpServers(): Promise<void> } }
    ).__PI_APP_TEST_HOOKS.expireIdleMcpServers(),
  );
}

async function hubOf(
  harness: DesktopHarness,
): Promise<{ pid?: number; port: number; token: string }> {
  return harness.electronApp.evaluate(() =>
    (
      globalThis as unknown as {
        __PI_APP_TEST_HOOKS: { mcpHub(): { pid?: number; port: number; token: string } };
      }
    ).__PI_APP_TEST_HOOKS.mcpHub(),
  );
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function send(window: Page, text: string) {
  await window.getByTestId("composer").fill(text);
  await window.getByTestId("composer").press("Enter");
}

async function openMcpSettings(window: Page) {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "MCP servers", exact: true }).click();
  await expect(window.locator(".view-header__title")).toHaveText("MCP servers");
}

async function backToApp(window: Page) {
  await window.getByRole("button", { name: "Back to app" }).click();
  await expect(window.getByTestId("settings-surface")).toHaveCount(0);
}

function row(window: Page, name: string) {
  return window
    .getByTestId("settings-surface")
    .locator(`[data-testid="mcp-server-row"][data-server-name="${name}"]`);
}

/** A thread in the folder that runs the plan of `marker` as its first message, and its answer. */
async function startThread(
  window: Page,
  fixture: Fixture,
  marker: string,
  steps: readonly Step[],
  options: { readonly workspaceName?: string; readonly worktree?: boolean } = {},
): Promise<string> {
  await createNamedThread(window, options.worktree ? marker : `Thread of ${marker}`, {
    ...(options.workspaceName ? { workspaceName: options.workspaceName } : {}),
    ...(options.worktree ? { environment: "worktree" as const } : {}),
  });
  if (options.worktree) {
    // A worktree of a project without OpenSpec waits for the lifecycle's setup question.
    await window.getByRole("button", { name: "Continue without the lifecycle" }).click();
  } else {
    await send(window, marker);
  }
  return resultOf(fixture.model, marker, steps);
}

async function sessionRef(window: Page) {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId!, sessionId: state.selectedSessionId! };
}

test("an app-wide server runs once for threads in several families", async () => {
  test.setTimeout(300_000);
  const [first, second] = await Promise.all([
    makeWorkspace("shared-mcp-first"),
    makeWorkspace("shared-mcp-second"),
  ]);
  const log = join(await makeUserDataDir(), "starts.log");
  const plans = { lead: whoami, child: whoami, standalone: whoami };
  const fixture = await setUp({
    bundled: pidServer("app", log),
    workspaces: [first, second],
    plans,
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const lead = pidOf(
      await startThread(window, fixture, "lead", whoami, { workspaceName: basename(first) }),
    );

    const parent = await sessionRef(window);
    await runOrchestrationRuntimeTool(harness, {
      toolName: "create_child_thread",
      toolCallId: "create-child-call",
      sessionRef: parent,
      params: { prompt: "child" },
    });
    const child = pidOf(await resultOf(fixture.model, "child", whoami));

    const standalone = pidOf(
      await startThread(window, fixture, "standalone", whoami, {
        workspaceName: basename(second),
      }),
    );
    expect(child).toBe(lead);
    expect(standalone).toBe(lead);
    const running = await runningCopies(harness, "pid");
    expect(running.map((copy) => copy.pid)).toEqual([lead]);
    expect((await started(log)).filter((pid) => pid === lead)).toHaveLength(1);
  } finally {
    await harness.close();
    await fixture.model.close();
  }
});

test("a per-project server runs once per project with worktrees included", async () => {
  test.setTimeout(300_000);
  const [projectP, projectQ] = await Promise.all([
    makeGitWorkspace("shared-mcp-project-p"),
    makeGitWorkspace("shared-mcp-project-q"),
  ]);
  const log = join(await makeUserDataDir(), "starts.log");
  const plans = { "in p": whoami, "in p worktree": whoami, "in q": whoami };
  const fixture = await setUp({
    bundled: pidServer("project", log),
    workspaces: [projectP, projectQ],
    plans,
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const inP = pidOf(
      await startThread(window, fixture, "in p", whoami, { workspaceName: basename(projectP) }),
    );
    const inWorktree = pidOf(
      await startThread(window, fixture, "in p worktree", whoami, {
        workspaceName: basename(projectP),
        worktree: true,
      }),
    );
    const inQ = pidOf(
      await startThread(window, fixture, "in q", whoami, { workspaceName: basename(projectQ) }),
    );
    expect(inWorktree).toBe(inP);
    expect(inQ).not.toBe(inP);
    const running = await runningCopies(harness, "pid");
    expect(running.map((copy) => copy.pid).sort()).toEqual([inP, inQ].sort());
  } finally {
    await harness.close();
    await fixture.model.close();
  }
});

test("a thread that never calls a shared server starts no copy of it", async () => {
  test.setTimeout(300_000);
  const log = join(await makeUserDataDir(), "starts.log");
  const fixture = await setUp({ bundled: pidServer("app", log), plans: {} });
  const first = await fixture.launch();
  try {
    // Settings reads the server's answers once, so a later run has them saved.
    const window = await first.firstWindow();
    await openMcpSettings(window);
    await expect(row(window, "pid").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );
  } finally {
    await first.close();
  }
  expect(await started(log)).toHaveLength(1);

  const second = await fixture.launch();
  try {
    const window = await second.firstWindow();
    for (const title of ["First quiet thread", "Second quiet thread"]) {
      await createNamedThread(window, title);
      await send(window, `Say hello in ${title}`);
      await expect(window.getByTestId("transcript")).toContainText("Nothing to do");
    }
    await openMcpSettings(window);
    const state = row(window, "pid").getByTestId("mcp-server-state");
    await expect(state).toHaveAttribute("data-state", "connected");
    await expect(state).toHaveText(/^Connected, [1-9]\d* tools$/);
    expect(await copies(second)).toEqual([]);
    expect(await started(log)).toHaveLength(1);
  } finally {
    await second.close();
    await fixture.model.close();
  }
});

test("an idle shared server stops and starts again on the next call", async () => {
  test.setTimeout(300_000);
  const log = join(await makeUserDataDir(), "starts.log");
  const plans = { "call once": whoami, "call again": whoami };
  const fixture = await setUp({ bundled: pidServer("app", log), plans });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const before = pidOf(await startThread(window, fixture, "call once", whoami));
    expect((await runningCopies(harness, "pid")).map((copy) => copy.pid)).toEqual([before]);

    await expireIdle(harness);
    expect(await runningCopies(harness, "pid")).toEqual([]);
    expect(alive(before)).toBe(false);

    await send(window, "call again");
    const after = pidOf(await resultOf(fixture.model, "call again", whoami));
    expect(after).not.toBe(before);
    expect(alive(before)).toBe(false);
    expect((await runningCopies(harness, "pid")).map((copy) => copy.pid)).toEqual([after]);
  } finally {
    await harness.close();
    await fixture.model.close();
  }
});

/** A page the browser server opens, served from the test; its title differs from its address. */
async function startPage(path: string, title: string) {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html><title>${title}</title><h1>${title}</h1>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/${path}`,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

const newPage = "mcp__chrome_devtools__new_page";
const listPages = "mcp__chrome_devtools__list_pages";

test("two threads using the browser server do not see each other's pages", async () => {
  test.setTimeout(420_000);
  const knownTitle = "Lead Browser Title 4821";
  const page = await startPage("lead-page", knownTitle);
  const leadSteps = [
    ...findAndCall("new_page", newPage, { url: page.url }),
    ...findAndCall("list_pages", listPages),
  ];
  const childSteps = findAndCall("list_pages", listPages);
  const fixture = await setUp({
    bundled: { "chrome-devtools": true },
    plans: { "lead browses": leadSteps, "child lists": childSteps },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const leadPages = await startThread(window, fixture, "lead browses", leadSteps);
    // list_pages prints "<id>: <title> (<url>)": the title is on the lead's own page.
    expect(leadPages).toMatch(
      new RegExp(
        `^\\d+: ${knownTitle} \\(${page.url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`,
        "m",
      ),
    );

    await runOrchestrationRuntimeTool(harness, {
      toolName: "create_child_thread",
      toolCallId: "create-child-call",
      sessionRef: await sessionRef(window),
      params: { prompt: "child lists" },
    });
    const childPages = await resultOf(fixture.model, "child lists", childSteps);
    // The child's listing worked (it names its own pages) and holds nothing of the lead's.
    expect(childPages).toMatch(/^## Pages\n\d+: /);
    expect(childPages).not.toContain(knownTitle);
    expect(childPages).not.toContain("lead-page");

    const browsers = await runningCopies(harness, "chrome-devtools");
    expect(browsers).toHaveLength(2);
    expect(new Set(browsers.map((copy) => copy.pid)).size).toBe(2);
  } finally {
    await harness.close();
    await Promise.all([fixture.model.close(), page.close()]);
  }
});

async function descendants(root: number): Promise<{ pid: number; command: string }[]> {
  const { stdout } = await execFileAsync("ps", ["-axo", "pid=,ppid=,command="], {
    maxBuffer: 64 * 1024 * 1024,
  });
  const commands = new Map<number, string>();
  const children = new Map<number, number[]>();
  for (const line of stdout.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (!match) continue;
    const [pid, ppid] = [Number(match[1]), Number(match[2])];
    commands.set(pid, match[3]!);
    children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  }
  const found: { pid: number; command: string }[] = [];
  const pending = [root];
  while (pending.length > 0) {
    const next = pending.pop()!;
    found.push({ pid: next, command: commands.get(next) ?? "" });
    pending.push(...(children.get(next) ?? []));
  }
  return found;
}

async function applicationTypes(): Promise<Map<number, string>> {
  const { stdout } = await execFileAsync("lsappinfo", ["list"], { maxBuffer: 64 * 1024 * 1024 });
  const types = new Map<number, string>();
  for (const match of stdout.matchAll(/pid = (\d+) [^\n]*? type="(\w+)"/g)) {
    types.set(Number(match[1]), match[2]!);
  }
  return types;
}

test("shared MCP server processes are not foreground apps on macOS", async () => {
  test.skip(process.platform !== "darwin", "Only macOS has a Dock");
  test.setTimeout(420_000);
  const title = "Dock Check Page 9137";
  const page = await startPage("dock-check", title);
  const steps = findAndCall("new_page", newPage, { url: page.url });
  const fixture = await setUp({
    bundled: { "chrome-devtools": true },
    plans: { "open the page": steps },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    // new_page succeeded, so the server started Chrome and the page loaded in it.
    const opened = await startThread(window, fixture, "open the page", steps);
    expect(opened).toContain(title);
    const [copy] = await runningCopies(harness, "chrome-devtools");
    expect(copy).toBeDefined();
    const tree = await descendants(copy!.pid);
    const chrome = tree.filter(
      (entry) =>
        /Chrome|Chromium|chrome-headless-shell/.test(entry.command) &&
        !entry.command.includes("--type="),
    );
    expect(chrome.length, "Chrome runs under the server").toBeGreaterThan(0);
    const types = await applicationTypes();
    // macOS must know the server and Chrome, or the check below would prove nothing.
    expect(types.get(copy!.pid)).toBeDefined();
    for (const entry of chrome) expect(types.get(entry.pid), entry.command).toBeDefined();
    const foreground = tree.filter((entry) => types.get(entry.pid) === "Foreground");
    expect(foreground).toEqual([]);
  } finally {
    await harness.close();
    await Promise.all([fixture.model.close(), page.close()]);
  }
});

test("a shared server that crashes fails only its own call and starts again", async () => {
  test.setTimeout(300_000);
  const log = join(await makeUserDataDir(), "starts.log");
  const crash = findAndCall("crash", "mcp__pid__crash");
  const plans = { "first call": whoami, "crash call": crash, "last call": whoami };
  const fixture = await setUp({ bundled: pidServer("app", log), plans });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const before = pidOf(await startThread(window, fixture, "first call", whoami));

    await send(window, "crash call");
    const failure = await resultOf(fixture.model, "crash call", crash);
    expect(failure).toContain('MCP server "pid" exited before it answered');
    // The tool row itself shows the failure, with the tool's name and the error text.
    const failedRow = window.getByTestId("transcript").locator(".timeline-tool--error");
    await expect(failedRow).toHaveCount(1);
    await expect(failedRow).toContainText("crash");
    await expect(failedRow).toContainText('MCP server "pid" exited before it answered');

    await send(window, "last call");
    const after = pidOf(await resultOf(fixture.model, "last call", whoami));
    expect(after).not.toBe(before);
    await expect(window.getByTestId("transcript").locator(".timeline-tool--error")).toHaveCount(1);
  } finally {
    await harness.close();
    await fixture.model.close();
  }
});

test("a crashed hub restarts at the same address", async () => {
  test.setTimeout(300_000);
  const log = join(await makeUserDataDir(), "starts.log");
  const plans = { "before the crash": whoami, "after the crash": whoami };
  const fixture = await setUp({ bundled: pidServer("app", log), plans });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const before = pidOf(await startThread(window, fixture, "before the crash", whoami));
    const hub = await hubOf(harness);
    expect(hub.pid).toBeDefined();
    expect(alive(before)).toBe(true);

    process.kill(hub.pid!, "SIGKILL");
    await expect
      .poll(
        async () => {
          const next = await hubOf(harness);
          return next.pid !== undefined && next.pid !== hub.pid ? next.port : undefined;
        },
        { timeout: 60_000 },
      )
      .toBe(hub.port);
    await expect.poll(() => alive(before), { timeout: 30_000 }).toBe(false);

    await send(window, "after the crash");
    const after = pidOf(await resultOf(fixture.model, "after the crash", whoami));
    expect(after).not.toBe(before);
  } finally {
    await harness.close();
    await fixture.model.close();
  }
});

test("once main has seen the hub exit no session sends a call or a token to the old port", async () => {
  test.setTimeout(300_000);
  const log = join(await makeUserDataDir(), "starts.log");
  const plans = {
    "before the move": whoami,
    "during the move": whoami,
    "after the move": whoami,
  };
  const fixture = await setUp({ bundled: pidServer("app", log), plans });
  const harness = await fixture.launch();
  const seen: { method: string; authorization: string; body: string }[] = [];
  const squatter = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    request.on("end", () => {
      seen.push({
        method: request.method ?? "",
        authorization: request.headers.authorization ?? "",
        body,
      });
      response.writeHead(404).end();
    });
  });
  try {
    const window = await harness.firstWindow();
    const before = pidOf(await startThread(window, fixture, "before the move", whoami));
    const old = await hubOf(harness);
    expect(old.pid).toBeDefined();

    // The next hub is held back, so the time between main seeing the exit and the new hub is open.
    await hubRestarts(harness, "hold");
    // Another program takes the hub's port the moment the hub dies.
    process.kill(old.pid!, "SIGKILL");
    await expect
      .poll(
        () =>
          new Promise<boolean>((resolve) => {
            squatter.once("error", () => resolve(false));
            squatter.listen(old.port, "127.0.0.1", () => resolve(true));
          }),
        { timeout: 30_000 },
      )
      .toBe(true);
    // Main has seen the exit: no hub listens.
    await expect.poll(async () => (await hubOf(harness)).pid, { timeout: 30_000 }).toBeUndefined();

    // A call made now finds no registration to the old port and sends nothing to it.
    await send(window, "during the move");
    await expect(window.getByTestId("transcript")).toContainText(
      "Search found no mcp__pid__whoami",
    );
    expect(seen.filter((entry) => entry.method === "POST")).toEqual([]);
    expect(seen.filter((entry) => entry.body.includes("tools/call"))).toEqual([]);

    await hubRestarts(harness, "release");
    await hubRestarts(harness, "release");
    await expect
      .poll(
        async () => {
          const next = await hubOf(harness);
          return next.pid !== undefined && next.pid !== old.pid && next.port !== old.port
            ? next.port
            : 0;
        },
        { timeout: 60_000 },
      )
      .toBeGreaterThan(0);
    const moved = await hubOf(harness);
    expect(moved.port).not.toBe(old.port);
    expect(moved.token).not.toBe(old.token);

    // The stale session's next call goes to the new hub and works.
    await send(window, "after the move");
    const after = pidOf(await resultOf(fixture.model, "after the move", whoami));
    expect(after).not.toBe(before);
    expect(seen.filter((entry) => entry.method === "POST")).toEqual([]);
    expect(seen.filter((entry) => entry.body.includes("tools/call"))).toEqual([]);
    // Anything the old registration sent before it was dropped carries a token that is now dead.
    expect(seen.filter((entry) => entry.authorization === `Bearer ${moved.token}`)).toEqual([]);

    // The new hub refuses the old token and accepts its own.
    const status = (token: string) =>
      fetch(`http://127.0.0.1:${moved.port}/status/pid`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "t", version: "1" },
          },
        }),
      }).then((response) => response.status);
    expect(await status(old.token)).toBe(401);
    expect(await status(moved.token)).toBe(200);
  } finally {
    await harness.close();
    await new Promise<void>((resolve) => {
      squatter.closeAllConnections();
      squatter.close(() => resolve());
      if (!squatter.listening) resolve();
    });
    await fixture.model.close();
  }
});

test("switching a shared server off stops its running copies", async () => {
  test.setTimeout(300_000);
  const log = join(await makeUserDataDir(), "starts.log");
  const plans = { "call it": whoami, "call it after the switch": whoami };
  const fixture = await setUp({ bundled: pidServer("app", log), plans });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const before = pidOf(await startThread(window, fixture, "call it", whoami));
    expect(await runningCopies(harness, "pid")).toHaveLength(1);
    expect(alive(before)).toBe(true);
    // While the server was on, the model was offered its tool.
    expect(
      fixture.model.requests.some((request) => request.toolNames.includes("mcp__pid__whoami")),
    ).toBe(true);

    await openMcpSettings(window);
    const toggle = row(window, "pid").getByRole("switch", { name: "Enable pid" });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(row(window, "pid").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "disabled",
    );
    await backToApp(window);
    await expect.poll(() => copies(harness)).toEqual([]);
    await expect.poll(() => alive(before)).toBe(false);

    await send(window, "call it after the switch");
    await expect(window.getByTestId("transcript")).toContainText(
      "Search found no mcp__pid__whoami",
    );
    // The model's requests after the switch were offered none of the server's tools.
    const after = fixture.model.requests.filter((request) =>
      request.messages.some((message) => message.content === "call it after the switch"),
    );
    expect(after.length).toBeGreaterThan(0);
    for (const request of after) {
      expect(request.toolNames.filter((name) => name.startsWith("mcp__pid__"))).toEqual([]);
    }
    expect(await copies(harness)).toEqual([]);
  } finally {
    await harness.close();
    await fixture.model.close();
  }
});

test("an mcp.json server with the name of a shared server replaces its hub registration", async () => {
  test.setTimeout(300_000);
  const log = join(await makeUserDataDir(), "starts.log");
  const configured = await startOAuthMcpServer({ requireSignIn: false, toolName: "whoami" });
  const fixture = await setUp({
    bundled: pidServer("app", log),
    mcpJson: { pid: { url: configured.url, exposure: "deferred" } },
    plans: { "use whoami": whoami },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    const answer = await startThread(window, fixture, "use whoami", whoami);
    expect(answer).toContain("echo-result-from-server");
    expect(configured.toolCalls).toEqual([{ name: "whoami", arguments: {} }]);
    // The hub registration was shadowed: no copy of the shared server started, for the call or
    // for reading its answers.
    expect(await copies(harness)).toEqual([]);
    expect(await started(log)).toEqual([]);
  } finally {
    await harness.close();
    await Promise.all([fixture.model.close(), configured.close()]);
  }
});

test("a thread's backlog tools run the bundled backlog", async () => {
  test.setTimeout(300_000);
  const repo = await makeGitWorkspace("shared-mcp-backlog");
  await makeRealBacklog(repo, "Bundled task");
  const scratch = await makeUserDataDir();
  const standIns = join(scratch, "stand-ins");
  const log = join(scratch, "stand-in.log");
  await mkdir(standIns, { recursive: true });
  const standIn = `#!/bin/sh\necho "$@" >> '${log}'\nexit 1\n`;
  await writeFile(join(standIns, "backlog"), standIn);
  await chmod(join(standIns, "backlog"), 0o755);

  const marker = "list the backlog";
  const fixture = await setUp({
    bundled: {},
    workspaces: [repo],
    plans: {},
    envOverrides: {
      PATH: [standIns, process.env.PATH ?? ""].join(delimiter),
      PI_APP_TEST_EXACT_PATH: "1",
      PI_APP_TEST_BUNDLED_TOOLS: "1",
    },
    reply: (request) => {
      if (request.toolNames.length === 0) return { text: "Thread title" };
      const asked = lastUserIndex(request);
      if (request.messages[asked]?.content !== marker) return { text: "Nothing to do" };
      const results = request.messages.slice(asked).filter((message) => message.role === "tool");
      if (results.length > 0) return { text: `Tool answered: ${results.at(-1)?.content}` };
      const tool = request.toolNames.find((name) => /task_list$/.test(name));
      return tool ? { tool, args: {} } : { text: `No task_list tool in ${request.toolNames}` };
    },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await replaceToolLaunchers(harness, { backlog: standIn });
    await createNamedThread(window, "Backlog thread", { workspaceName: basename(repo) });
    await send(window, marker);
    await expect
      .poll(() => toolResult(fixture.model, marker, [{ tool: "task_list", args: {} }]), {
        timeout: 120_000,
      })
      .toContain("Bundled task");
    expect(await readFile(log, "utf8").catch(() => "")).toBe("");
  } finally {
    await harness.close();
    await fixture.model.close();
  }
});
