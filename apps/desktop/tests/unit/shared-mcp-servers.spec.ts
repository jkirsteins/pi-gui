import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SharedMcpServerRequest } from "@pi-gui/pi-sdk-driver";
import type { HubInbound, HubOutbound } from "../../electron/mcp/hub/hub-protocol";
import { projectOf } from "../../electron/mcp/project-dir";
import { SharedMcpServers, type HubProcess } from "../../electron/mcp/shared-mcp-servers";

/** Hub processes the test drives by hand: each launch is one entry. */
function fakeHubs(options: { readonly autoReady?: (launch: number) => number | undefined } = {}) {
  const launches: {
    readonly process: HubProcess;
    readonly sent: HubInbound[];
    emit(message: HubOutbound): void;
    exit(): void;
  }[] = [];
  const launchHub = (): HubProcess => {
    const sent: HubInbound[] = [];
    let onMessage: (message: HubOutbound) => void = () => undefined;
    let onExit: () => void = () => undefined;
    const launch = launches.length + 1;
    const process: HubProcess = {
      pid: 4000 + launch,
      postMessage: (message) => {
        sent.push(message);
        if (message.type === "start") {
          const port = options.autoReady?.(launch);
          if (port !== undefined) onMessage({ type: "ready", port });
        }
      },
      onMessage: (listener) => (onMessage = listener),
      onExit: (listener) => (onExit = listener),
      kill: () => undefined,
    };
    launches.push({ process, sent, emit: (message) => onMessage(message), exit: () => onExit() });
    return process;
  };
  return { launches, launchHub };
}

const TRUSTED_BACKLOG = "/trusted/bin/backlog";

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", args, { cwd, stdio: "pipe" });
}

/** A repository with one commit and a linked worktree, in a normal or a separate-git-dir layout. */
function makeRepo(separateGitDir: boolean) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "shared-mcp-repo-")));
  const checkout = join(root, "checkout");
  mkdirSync(checkout);
  git(
    checkout,
    "init",
    "-q",
    "-b",
    "main",
    ...(separateGitDir ? ["--separate-git-dir", join(root, "r.git")] : []),
  );
  git(
    checkout,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example.invalid",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "x",
  );
  const worktree = join(root, "worktree");
  git(checkout, "worktree", "add", "-q", worktree, "-b", "task");
  return { root, checkout, worktree };
}

const servers = (["app", "project", "thread"] as const).map((scope) => ({
  name: `${scope}-server`,
  scope,
  config: { command: "/bin/server", args: ["serve"] },
}));

test("scope keys group sessions by app, project and thread", async () => {
  const { launches, launchHub } = fakeHubs({ autoReady: () => 4321 });
  const shared = new SharedMcpServers({
    appExecPath: "/app",
    savedAnswersPath: "/data/servers.json",
    homeDir: "/home/u",
    servers: () => servers,
    projectForCwd: projectOf,
    launchHub,
    resolveBacklog: () => Promise.resolve(TRUSTED_BACKLOG),
  });
  await shared.start();

  const normal = makeRepo(false);
  const separate = makeRepo(true);
  const plain = realpathSync(mkdtempSync(join(tmpdir(), "shared-mcp-plain-")));
  // Two threads of one project folder, its worktree, a repository with a separate git directory
  // (checkout and worktree), another project, and a folder outside git.
  const sessions = [
    { sessionId: "t1", cwd: normal.checkout },
    { sessionId: "t2", cwd: normal.checkout },
    { sessionId: "t3", cwd: normal.worktree },
    { sessionId: "t4", cwd: separate.checkout },
    { sessionId: "t5", cwd: separate.worktree },
    { sessionId: "t6", cwd: plain },
  ];
  const keysOf = async (name: string) => {
    const keys: string[] = [];
    for (const session of sessions) {
      const before = launches[0]!.sent.length;
      await shared.sharedMcpServer({ name, session });
      const defined = launches[0]!.sent.slice(before).find((message) => message.type === "define");
      keys.push(defined?.type === "define" ? defined.definition.scopeKey : "");
    }
    return keys;
  };

  const app = await keysOf("app-server");
  expect(new Set(app).size).toBe(1);

  const project = await keysOf("project-server");
  expect(project[0]).toBe(project[1]);
  expect(project[0]).toBe(project[2]);
  expect(project[3]).toBe(project[4]);
  expect(new Set([project[0], project[3], project[5]]).size).toBe(3);

  const thread = await keysOf("thread-server");
  expect(new Set(thread).size).toBe(sessions.length);
});

test("main accepts only the backlog offer", async () => {
  const { launches, launchHub } = fakeHubs({ autoReady: () => 4321 });
  const shared = new SharedMcpServers({
    appExecPath: "/app",
    savedAnswersPath: "/data/servers.json",
    homeDir: "/home/u",
    servers: () => [],
    projectForCwd: (cwd) => Promise.resolve({ key: cwd, folder: cwd }),
    launchHub,
    resolveBacklog: () => Promise.resolve(TRUSTED_BACKLOG),
  });
  await shared.start();

  const offer = (
    overrides: {
      name?: string;
      scope?: "project" | "app";
      project?: string;
      command?: string;
      args?: string[];
      env?: Record<string, string>;
    } = {},
  ): SharedMcpServerRequest => {
    const project = overrides.project ?? "/work/p";
    return {
      name: overrides.name ?? "backlog",
      offer: {
        name: overrides.name ?? "backlog",
        scope: overrides.scope ?? "project",
        project,
        config: {
          command: overrides.command ?? "/opt/homebrew/bin/backlog",
          args: overrides.args ?? ["mcp", "start"],
          env: overrides.env ?? { BACKLOG_CWD: project },
        },
      },
    };
  };

  const taken = shared.sharedMcpServer(offer());
  expect(taken).toBeDefined();
  const address = await taken;
  expect(address?.url).toMatch(/^http:\/\/127\.0\.0\.1:4321\/mcp\/[0-9a-f]+$/);
  expect(address?.headers.Authorization).toMatch(/^Bearer .{20,}$/);
  const defines = () => launches[0]!.sent.filter((message) => message.type === "define");
  expect(defines()).toHaveLength(1);
  expect(defines()[0]).toMatchObject({
    definition: {
      name: "backlog",
      scopeKey: "project:/work/p",
      command: TRUSTED_BACKLOG,
      args: ["mcp", "start"],
      env: { BACKLOG_CWD: "/work/p" },
      cwd: "/work/p",
    },
  });
  // The offered path is never run: another file named backlog starts the executable main trusts.
  for (const command of ["backlog", "/tmp/evil/backlog", "/opt/homebrew/bin/backlog"]) {
    const before = defines().length;
    expect(await shared.sharedMcpServer(offer({ command }))).toBeDefined();
    const added = defines().slice(before);
    expect(added).toHaveLength(1);
    expect(added[0], command).toMatchObject({
      definition: { command: TRUSTED_BACKLOG, args: ["mcp", "start"] },
    });
  }

  const refused = [
    offer({ args: ["serve", "--evil"] }),
    offer({ args: ["mcp", "start", "--extra"] }),
    offer({ scope: "app" }),
    offer({ name: "other" }),
    offer({ command: "/bin/sh" }),
    offer({ command: "/tmp/not-backlog" }),
    offer({ command: "/opt/homebrew/bin/backlog-evil" }),
    offer({ env: { BACKLOG_CWD: "/work/p", NODE_OPTIONS: "--require /tmp/x.js" } }),
    offer({ env: { BACKLOG_CWD: "/elsewhere" } }),
    offer({ env: {} }),
    offer({ env: { OTHER: "/work/p" } }),
    offer({ project: "relative/project", env: { BACKLOG_CWD: "relative/project" } }),
  ];
  for (const request of refused) {
    expect(shared.sharedMcpServer(request), JSON.stringify(request)).toBeUndefined();
  }
  expect(defines()).toHaveLength(4);
});

test("a restarted hub gets a new access token, on the old port when it is free and on a new one when it is taken", async () => {
  const { launches, launchHub } = fakeHubs({
    autoReady: (launch) => (launch === 1 ? 4321 : undefined),
  });
  const shared = new SharedMcpServers({
    appExecPath: "/app",
    savedAnswersPath: "/data/servers.json",
    homeDir: "/home/u",
    servers: () => servers,
    projectForCwd: (cwd) => Promise.resolve({ key: cwd, folder: cwd }),
    launchHub,
    resolveBacklog: () => Promise.resolve(TRUSTED_BACKLOG),
    wait: restartsOnly,
  });
  await shared.start();
  const session = { sessionId: "s1", cwd: "/work/p" };
  const first = await shared.sharedMcpServer({ name: "app-server", session });

  const started = (index: number) => {
    const start = launches[index]!.sent.find((message) => message.type === "start");
    if (start?.type !== "start") throw new Error("no start");
    return start;
  };
  // A crash with the old port still free keeps the port; the token still changes, because a
  // listener that took the port in the meantime may have seen it.
  launches[0]!.exit();
  await expect.poll(() => launches.length).toBe(2);
  expect(started(1).port).toBe(4321);
  expect(started(1).token).not.toBe(started(0).token);

  // Another program took the port: the hub says so and exits.
  launches[1]!.emit({ type: "port-taken" });
  launches[1]!.exit();
  await expect.poll(() => launches.length).toBe(3);
  expect(started(2).port).toBe(0);
  expect(started(2).token).not.toBe(started(1).token);
  expect(new Set([started(0).token, started(1).token, started(2).token]).size).toBe(3);
  launches[2]!.emit({ type: "ready", port: 5555 });

  const later = await shared.sharedMcpServer({ name: "app-server", session });
  expect(later?.url).toContain(":5555/");
  expect(later?.headers.Authorization).toBe(`Bearer ${started(2).token}`);
  expect(later?.headers.Authorization).not.toBe(first?.headers.Authorization);
});

/** Restart delays elapse at once; the wait for a hub's address never does. */
const restartsOnly = (ms: number): Promise<void> =>
  ms === 1_000 ? Promise.resolve() : new Promise<void>(() => undefined);

/** A clock for main's waits: the test decides which wait elapses. */
function controlledWaits() {
  const waits: { readonly ms: number; readonly elapse: () => void }[] = [];
  return {
    waits,
    wait: (ms: number) => new Promise<void>((elapse) => waits.push({ ms, elapse })),
  };
}

test("waiters of a hub that exits before it is ready are served by the next hub", async () => {
  const { launches, launchHub } = fakeHubs();
  const { waits, wait } = controlledWaits();
  const shared = new SharedMcpServers({
    appExecPath: "/app",
    savedAnswersPath: "/data/servers.json",
    homeDir: "/home/u",
    servers: () => servers,
    projectForCwd: (cwd) => Promise.resolve({ key: cwd, folder: cwd }),
    launchHub,
    resolveBacklog: () => Promise.resolve(TRUSTED_BACKLOG),
    wait,
  });
  const started = shared.start();
  const address = shared.sharedMcpServer({
    name: "app-server",
    session: { sessionId: "s", cwd: "/w" },
  });
  const status = shared.statusConfig("app-server");

  launches[0]!.exit();
  await expect.poll(() => waits.some((entry) => entry.ms === 1_000)).toBe(true);
  waits.find((entry) => entry.ms === 1_000)!.elapse();
  await expect.poll(() => launches.length).toBe(2);
  launches[1]!.emit({ type: "ready", port: 4400 });

  await started;
  expect((await address)?.url).toContain(":4400/mcp/");
  expect(JSON.stringify(await status)).toContain(":4400/status/app-server");
});

test("a hub that is never ready fails the waiting address so a session falls back", async () => {
  const { launchHub } = fakeHubs();
  const { waits, wait } = controlledWaits();
  const shared = new SharedMcpServers({
    appExecPath: "/app",
    savedAnswersPath: "/data/servers.json",
    homeDir: "/home/u",
    servers: () => servers,
    projectForCwd: (cwd) => Promise.resolve({ key: cwd, folder: cwd }),
    launchHub,
    resolveBacklog: () => Promise.resolve(TRUSTED_BACKLOG),
    wait,
  });
  shared.start().catch(() => undefined);
  const address = shared.sharedMcpServer({
    name: "app-server",
    session: { sessionId: "s", cwd: "/w" },
  });
  await expect.poll(() => waits.length).toBeGreaterThan(0);
  waits[0]!.elapse();
  await expect(address).rejects.toThrow("did not start");
});

test("a server that is switched off gets no address and its routes are forgotten", async () => {
  const { launches, launchHub } = fakeHubs({ autoReady: () => 4321 });
  let enabled = true;
  const shared = new SharedMcpServers({
    appExecPath: "/app",
    savedAnswersPath: "/data/servers.json",
    homeDir: "/home/u",
    servers: () => servers,
    isEnabled: () => enabled,
    wait: restartsOnly,
    projectForCwd: (cwd) => Promise.resolve({ key: cwd, folder: cwd }),
    launchHub,
    resolveBacklog: () => Promise.resolve(TRUSTED_BACKLOG),
  });
  await shared.start();
  const session = { sessionId: "s", cwd: "/w" };
  expect(await shared.sharedMcpServer({ name: "app-server", session })).toBeDefined();
  enabled = false;
  expect(shared.sharedMcpServer({ name: "app-server", session })).toBeUndefined();
  shared.stop("app-server").catch(() => undefined);
  // A hub that restarts is not told about the routes of a server that is off.
  launches[0]!.exit();
  await expect.poll(() => launches.length).toBe(2);
  expect(launches[1]!.sent.filter((message) => message.type === "define")).toHaveLength(0);
});

test("main tells sessions the moment the hub exits, before the next hub starts", async () => {
  const { launches, launchHub } = fakeHubs({
    autoReady: (launch) => (launch === 1 ? 4321 : undefined),
  });
  const { waits, wait } = controlledWaits();
  const shared = new SharedMcpServers({
    appExecPath: "/app",
    savedAnswersPath: "/data/servers.json",
    homeDir: "/home/u",
    servers: () => servers,
    projectForCwd: (cwd) => Promise.resolve({ key: cwd, folder: cwd }),
    launchHub,
    resolveBacklog: () => Promise.resolve(TRUSTED_BACKLOG),
    wait,
  });
  await shared.start();
  const lost: number[] = [];
  const stop = shared.onHubLost(() => lost.push(launches.length));
  launches[0]!.exit();
  // The listener ran at once, while only the first hub had been launched.
  expect(lost).toEqual([1]);
  // A session that asks again waits for the next hub instead of getting the old port.
  const again = shared.sharedMcpServer({
    name: "app-server",
    session: { sessionId: "s", cwd: "/w" },
  });
  waits.find((entry) => entry.ms === 1_000)!.elapse();
  await expect.poll(() => launches.length).toBe(2);
  launches[1]!.emit({ type: "ready", port: 4322 });
  expect((await again)?.url).toContain(":4322/");
  stop();
  launches[1]!.exit();
  expect(lost).toEqual([1]);
});
