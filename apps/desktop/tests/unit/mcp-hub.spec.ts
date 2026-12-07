import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { McpClient } from "@earendil-works/pi-mcp";
import {
  MCP_SERVER_IDLE_MS,
  createMcpHub,
  type McpCopyInfo,
  type McpHub,
  type McpServerDefinition,
} from "../../electron/mcp/hub/mcp-hub";

const fixture = join(__dirname, "..", "helpers", "pid-mcp-server.mjs");
const token = "test-token";
const appExecPath = "/no/such/pi-gui-app";

interface Rig {
  readonly hub: McpHub;
  readonly savedAnswersPath: string;
  /** Every process id a copy has had, reader copies included. */
  readonly pidsSeen: Set<number>;
  readonly clock: { now: number };
  url(route: string): string;
  define(route: string, overrides?: Partial<McpServerDefinition>): McpServerDefinition;
  connect(route: string): Promise<McpClient>;
  /** Resolves when a copy of `name` is running. */
  copyOf(name: string): Promise<McpCopyInfo>;
  close(): Promise<void>;
}

async function startRig(): Promise<Rig> {
  const { McpClient: Client, StreamableHttpTransport } = await import("@earendil-works/pi-mcp");
  const dir = await mkdtemp(join(tmpdir(), "mcp-hub-"));
  const savedAnswersPath = join(dir, "servers.json");
  const pidsSeen = new Set<number>();
  const clock = { now: 1_000 };
  const waiters: (() => void)[] = [];
  const clients: McpClient[] = [];
  const hub = await createMcpHub({
    token,
    appExecPath,
    savedAnswersPath,
    now: () => clock.now,
    sweepIntervalMs: 0,
    onCopies: (copies) => {
      for (const copy of copies) pidsSeen.add(copy.pid);
      for (const wake of waiters.splice(0)) wake();
    },
  });
  const url = (route: string) => `http://127.0.0.1:${hub.port}/mcp/${route}`;
  return {
    hub,
    savedAnswersPath,
    pidsSeen,
    clock,
    url,
    define: (route, overrides = {}) => {
      const definition: McpServerDefinition = {
        route,
        name: route,
        scopeKey: "app",
        command: process.execPath,
        args: [fixture],
        env: {},
        ...overrides,
      };
      hub.define(definition);
      return definition;
    },
    connect: async (route) => {
      const client = new Client({ name: "test", version: "1" });
      clients.push(client);
      await client.connect(
        new StreamableHttpTransport({
          url: url(route),
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      return client;
    },
    copyOf: async (name) => {
      for (;;) {
        const copy = hub.copies().find((candidate) => candidate.name === name);
        if (copy) return copy;
        await new Promise<void>((resolve) => waiters.push(resolve));
      }
    },
    close: async () => {
      await Promise.all(clients.map((client) => client.close().catch(() => undefined)));
      await hub.close();
    },
  };
}

async function withRig(run: (rig: Rig) => Promise<void>): Promise<void> {
  const rig = await startRig();
  try {
    await run(rig);
  } finally {
    await rig.close();
  }
}

async function whoami(client: McpClient): Promise<number> {
  const result = await client.callTool("whoami");
  const text = result.content[0];
  const pid = text && "text" in text ? /pid=(\d+)/.exec(text.text)?.[1] : undefined;
  if (!pid) throw new Error(`whoami answered ${JSON.stringify(result)}`);
  return Number(pid);
}

function request(
  url: string,
  method: "POST" | "GET" | "DELETE",
  options: {
    readonly authorization?: string;
    readonly session?: string;
    readonly body?: object;
  } = {},
): Promise<Response> {
  const controller = new AbortController();
  return fetch(url, {
    method,
    signal: controller.signal,
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(options.authorization ? { authorization: options.authorization } : {}),
      ...(options.session ? { "mcp-session-id": options.session } : {}),
    },
    ...(method === "POST" ? { body: JSON.stringify(options.body ?? initializeBody) } : {}),
  }).then((response) => {
    if (method === "GET" && response.status === 200) setTimeout(() => controller.abort(), 50);
    return response;
  });
}

const initializeBody = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "raw", version: "1" },
  },
};

test("the hub refuses requests without its access token", async () => {
  await withRig(async (rig) => {
    rig.define("pid");
    const routes = [rig.url("pid"), `http://127.0.0.1:${rig.hub.port}/status/pid`];
    const methods = ["POST", "GET", "DELETE"] as const;
    for (const url of routes) {
      for (const method of methods) {
        for (const authorization of [undefined, "Bearer wrong", token, `Bearer ${token}x`]) {
          expect(
            (await request(url, method, { ...(authorization ? { authorization } : {}) })).status,
            `${method} ${url} with ${authorization}`,
          ).toBe(401);
        }
      }
    }
    expect(rig.pidsSeen.size).toBe(0);

    // With the token the same routes answer: a real result, not an error.
    for (const url of routes) {
      const initialized = await request(url, "POST", { authorization: `Bearer ${token}` });
      expect(initialized.status).toBe(200);
      const session = initialized.headers.get("mcp-session-id") ?? "";
      expect(session).not.toBe("");
      const answer = (await initialized.json()) as {
        result?: { serverInfo?: unknown };
        error?: unknown;
      };
      expect(answer.error).toBeUndefined();
      expect(answer.result?.serverInfo).toBeDefined();
      const listed = await request(url, "POST", {
        authorization: `Bearer ${token}`,
        session,
        body: { jsonrpc: "2.0", id: 2, method: "tools/list" },
      });
      const tools = (await listed.json()) as { result?: { tools: { name: string }[] } };
      expect(tools.result?.tools.map((tool) => tool.name)).toContain("whoami");
      expect(
        (await request(url, "GET", { authorization: `Bearer ${token}`, session })).status,
      ).toBe(200);
      expect(
        (await request(url, "DELETE", { authorization: `Bearer ${token}`, session })).status,
      ).toBe(200);
    }
    // A valid session id does not stand in for the token, on any method of either route.
    for (const url of routes) {
      const session =
        (await request(url, "POST", { authorization: `Bearer ${token}` })).headers.get(
          "mcp-session-id",
        ) ?? "";
      expect(session).not.toBe("");
      for (const method of methods) {
        for (const authorization of [undefined, "Bearer wrong", `Bearer ${token}x`]) {
          const refused = await request(url, method, {
            session,
            ...(authorization ? { authorization } : {}),
            body: { jsonrpc: "2.0", id: 3, method: "tools/list" },
          });
          expect(refused.status, `${method} ${url} with a valid session and ${authorization}`).toBe(
            401,
          );
        }
      }
      // The session still works with the token: the refusals did not end it.
      const listed = await request(url, "POST", {
        authorization: `Bearer ${token}`,
        session,
        body: { jsonrpc: "2.0", id: 4, method: "tools/list" },
      });
      expect(listed.status).toBe(200);
      const calls = await request(rig.url("pid"), "POST", {
        session,
        body: { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "whoami" } },
      });
      expect(calls.status).toBe(401);
    }
    expect(rig.pidsSeen.size).toBeLessThanOrEqual(1);

    // Only the answers were read: nothing a thread uses was started.
    expect(rig.hub.copies()).toEqual([]);

    for (const url of [
      rig.url("undefined-route"),
      `http://127.0.0.1:${rig.hub.port}/status/nothing`,
    ]) {
      expect((await request(url, "POST", { authorization: `Bearer ${token}` })).status).toBe(404);
    }

    // The listener is loopback only: the machine's other addresses refuse connections.
    expect(rig.hub.host).toBe("127.0.0.1");
    const external = Object.values(networkInterfaces())
      .flat()
      .find((entry) => entry && entry.family === "IPv4" && !entry.internal);
    if (!external) return;
    const outcome = await new Promise<string>((resolve) => {
      const socket = connect({ host: external.address, port: rig.hub.port });
      socket.once("connect", () => {
        socket.destroy();
        resolve("connected");
      });
      socket.once("error", (error: NodeJS.ErrnoException) => resolve(error.code ?? "error"));
    });
    expect(outcome).toBe("ECONNREFUSED");
  });
});

test("a server without saved answers is started once to read them", async () => {
  await withRig(async (rig) => {
    rig.define("pid");
    const [first, second] = await Promise.all([rig.connect("pid"), rig.connect("pid")]);
    expect((await first.listTools()).map((tool) => tool.name)).toContain("whoami");
    expect((await second.listTools()).map((tool) => tool.name)).toContain("whoami");
    expect(rig.pidsSeen.size).toBe(1);
    expect(rig.hub.copies()).toEqual([]);
    const saved = JSON.parse(await readFile(rig.savedAnswersPath, "utf8")) as Record<
      string,
      { tools: { name: string }[] }
    >;
    expect(saved.pid?.tools.map((tool) => tool.name)).toContain("whoami");

    const later = await rig.connect("pid");
    expect((await later.listTools()).length).toBeGreaterThan(0);
    expect(rig.pidsSeen.size).toBe(1);
    expect(rig.hub.copies()).toEqual([]);
  });
});

test("saved instructions and resources reach sessions and a resource read starts the server", async () => {
  await withRig(async (rig) => {
    rig.define("pid");
    await rig.connect("pid");
    expect(rig.pidsSeen.size).toBe(1);

    const session = await rig.connect("pid");
    expect(session.instructions).toBe("Call whoami to learn the process id.");
    expect(session.serverCapabilities?.resources).toBeDefined();
    expect(rig.pidsSeen.size).toBe(1);
    expect(rig.hub.copies()).toEqual([]);

    const read = await session.readResource("pid://note");
    expect(JSON.stringify(read)).toContain("note from pid");
    expect(rig.pidsSeen.size).toBe(2);
    expect(rig.hub.copies().map((copy) => copy.name)).toEqual(["pid"]);
  });
});

test("a changed tool list replaces the saved one and reaches connected sessions", async () => {
  await withRig(async (rig) => {
    rig.define("pid");
    const sessions = await Promise.all([
      rig.connect("pid"),
      rig.connect("pid"),
      rig.connect("pid"),
    ]);
    for (const session of sessions) {
      expect((await session.listTools()).map((tool) => tool.name)).not.toContain("extra");
    }
    const changed = sessions.map(
      (session) =>
        new Promise<void>((resolve) => {
          session.onNotification("notifications/tools/list_changed", () => resolve());
        }),
    );

    rig.define("pid", { env: { PID_MCP_EXTRA_TOOL: "1" } });
    // Only the first session calls; the others only wait.
    await whoami(sessions[0]!);
    await Promise.all(changed);
    for (const session of sessions) {
      expect((await session.listTools()).map((tool) => tool.name)).toContain("extra");
    }
    const saved = JSON.parse(await readFile(rig.savedAnswersPath, "utf8")) as Record<
      string,
      { tools: { name: string }[] }
    >;
    expect(saved.pid?.tools.map((tool) => tool.name)).toContain("extra");
  });
});

const TEN_MINUTES = 600_000;

test("a shared server stops once the idle time has passed since its last call", async () => {
  expect(MCP_SERVER_IDLE_MS).toBe(TEN_MINUTES);
  await withRig(async (rig) => {
    rig.define("a");
    rig.define("b");
    const a = await rig.connect("a");
    const b = await rig.connect("b");
    const start = rig.clock.now;
    const names = () =>
      rig.hub
        .copies()
        .map((copy) => copy.name)
        .sort();

    await whoami(a);
    const held = b.callTool("hold");
    // `holding` is answered by the server that got `hold`: the call is in flight there.
    for (;;) {
      const counted = await b.callTool("holding");
      const text = counted.content[0];
      if (text && "text" in text && text.text === "holding=1") break;
    }

    rig.clock.now = start + TEN_MINUTES - 1;
    await whoami(a);
    rig.clock.now = start + 2 * (TEN_MINUTES - 1);
    await rig.hub.sweepIdle();
    expect(names()).toEqual(["a", "b"]);

    rig.clock.now = start + TEN_MINUTES - 1 + TEN_MINUTES;
    await rig.hub.sweepIdle();
    expect(names()).toEqual(["b"]);

    await b.callTool("release");
    await held;
  });
});

test("a server defined with the app's executable runs with the hub's executable", async () => {
  await withRig(async (rig) => {
    rig.define("pid", {
      command: appExecPath,
      env: { PID_MCP_MARKER: "kept", ELECTRON_RUN_AS_NODE: "1" },
    });
    const session = await rig.connect("pid");
    const text = async (name: string, args?: Record<string, unknown>) => {
      const content = (await session.callTool(name, args)).content[0];
      return content && "text" in content ? content.text : "";
    };
    expect(await text("execpath")).toBe(`exec=${process.execPath}`);
    expect(await text("getenv", { name: "PID_MCP_MARKER" })).toBe("env=kept");
    expect(await text("getenv", { name: "ELECTRON_RUN_AS_NODE" })).toBe("env=1");
  });
});

test("a crashed server fails its waiting calls and leaves other servers running", async () => {
  await withRig(async (rig) => {
    rig.define("a");
    rig.define("b");
    const a = await rig.connect("a");
    const b = await rig.connect("b");
    const before = await whoami(b);
    await whoami(a);

    await expect(a.callTool("crash")).rejects.toThrow('MCP server "a" exited before it answered');
    expect(await whoami(b)).toBe(before);
    expect(await whoami(a)).not.toBeNaN();
    expect(
      rig.hub
        .copies()
        .map((copy) => copy.name)
        .sort(),
    ).toEqual(["a", "b"]);
  });
});

async function waitForStarts(log: string, count: number): Promise<number[]> {
  let pids: number[] = [];
  await expect
    .poll(async () => {
      pids = (await readFile(log, "utf8").catch(() => "")).split("\n").filter(Boolean).map(Number);
      return pids.length;
    })
    .toBeGreaterThanOrEqual(count);
  return pids;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test("a switch-off ends a first start that is still connecting", async () => {
  await withRig(async (rig) => {
    const dir = await mkdtemp(join(tmpdir(), "mcp-hub-gate-"));
    const log = join(dir, "starts.log");
    const gate = join(dir, "gate");
    rig.define("pid", { env: { PID_MCP_LOG: log } });
    const session = await rig.connect("pid");
    expect(await waitForStarts(log, 1)).toHaveLength(1);

    rig.define("pid", { env: { PID_MCP_LOG: log, PID_MCP_GATE: gate } });
    const call = session.callTool("whoami").then(
      () => "answered",
      (error: Error) => error.message,
    );
    const [, starting] = await waitForStarts(log, 2);
    expect(alive(starting!)).toBe(true);

    await rig.hub.stop("pid");
    expect(alive(starting!)).toBe(false);
    await writeFile(gate, "");
    expect(await call).toContain("switched off");
    expect(rig.hub.copies()).toEqual([]);
    expect(rig.pidsSeen.has(starting!)).toBe(false);
  });
});

test("a switch-off ends a cold answers reader and refuses its saved answers", async () => {
  await withRig(async (rig) => {
    const dir = await mkdtemp(join(tmpdir(), "mcp-hub-gate-"));
    const log = join(dir, "starts.log");
    const gate = join(dir, "gate");
    rig.define("pid", { env: { PID_MCP_LOG: log, PID_MCP_GATE: gate } });
    const connecting = rig.connect("pid").then(
      () => "connected",
      (error: Error) => error.message,
    );
    const [reader] = await waitForStarts(log, 1);
    await rig.hub.stop("pid");
    expect(alive(reader!)).toBe(false);
    await writeFile(gate, "");
    expect(await connecting).not.toBe("connected");
    const saved = await readFile(rig.savedAnswersPath, "utf8").catch(() => "{}");
    expect(Object.keys(JSON.parse(saved) as object)).not.toContain("pid");
  });
});

test("a switched off server answers its old routes with 404 until a route is defined again", async () => {
  await withRig(async (rig) => {
    rig.define("pid");
    const session = await rig.connect("pid");
    await whoami(session);
    await rig.hub.stop("pid");
    expect(rig.hub.copies()).toEqual([]);
    expect(
      (await request(rig.url("pid"), "POST", { authorization: `Bearer ${token}` })).status,
    ).toBe(404);

    rig.define("pid");
    const again = await rig.connect("pid");
    expect(await whoami(again)).toBeGreaterThan(0);
  });
});

test("a call during a stop waits for the old process to exit before it starts another", async () => {
  await withRig(async (rig) => {
    rig.define("pid", { env: { PID_MCP_EXIT_DELAY_MS: "800" } });
    const session = await rig.connect("pid");
    const first = await whoami(session);

    const expiring = rig.hub.expireIdle();
    const second = await whoami(session);
    expect(second).not.toBe(first);
    expect(alive(first)).toBe(false);
    await expiring;
    expect(rig.hub.copies().map((copy) => copy.pid)).toEqual([second]);
  });
});

test("a switch-off ends an answers reader that is blocked in tools/list", async () => {
  await withRig(async (rig) => {
    const dir = await mkdtemp(join(tmpdir(), "mcp-hub-gate-"));
    const log = join(dir, "starts.log");
    const gate = join(dir, "gate");
    rig.define("pid", {
      env: { PID_MCP_LOG: log, PID_MCP_GATE: gate, PID_MCP_GATE_METHOD: "tools/list" },
    });
    const connecting = rig.connect("pid").then(
      () => "connected",
      (error: Error) => error.message,
    );
    const [reader] = await waitForStarts(log, 1);
    // The reader finished MCP initialize and now waits inside tools/list.
    await expect.poll(() => rig.hub.copies().map((copy) => copy.scopeKey)).toEqual(["answers"]);
    expect(alive(reader!)).toBe(true);

    await rig.hub.stop("pid");
    expect(alive(reader!)).toBe(false);
    expect(rig.hub.copies()).toEqual([]);
    await writeFile(gate, "");
    expect(await connecting).not.toBe("connected");
    const saved = await readFile(rig.savedAnswersPath, "utf8").catch(() => "{}");
    expect(Object.keys(JSON.parse(saved) as object)).not.toContain("pid");
  });
});
