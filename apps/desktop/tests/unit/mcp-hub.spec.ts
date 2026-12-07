import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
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

function post(url: string, authorization: string | undefined): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "raw", version: "1" },
      },
    }),
  });
}

test("the hub refuses requests without its access token", async () => {
  await withRig(async (rig) => {
    rig.define("pid");
    const route = rig.url("pid");
    expect((await post(route, undefined)).status).toBe(401);
    expect((await post(route, "Bearer wrong")).status).toBe(401);
    expect(rig.pidsSeen.size).toBe(0);
    expect((await post(route, `Bearer ${token}`)).status).toBe(200);
    expect(rig.pidsSeen.size).toBe(1);
    expect((await post(rig.url("undefined-route"), `Bearer ${token}`)).status).toBe(404);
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
    const session = await rig.connect("pid");
    expect((await session.listTools()).map((tool) => tool.name)).not.toContain("extra");
    const changed = new Promise<void>((resolve) => {
      session.onNotification("notifications/tools/list_changed", () => resolve());
    });

    rig.define("pid", { env: { PID_MCP_EXTRA_TOOL: "1" } });
    await whoami(session);
    await changed;
    expect((await session.listTools()).map((tool) => tool.name)).toContain("extra");
    const saved = JSON.parse(await readFile(rig.savedAnswersPath, "utf8")) as Record<
      string,
      { tools: { name: string }[] }
    >;
    expect(saved.pid?.tools.map((tool) => tool.name)).toContain("extra");
  });
});

test("a shared server stops once the idle time has passed since its last call", async () => {
  await withRig(async (rig) => {
    rig.define("a");
    rig.define("b");
    const a = await rig.connect("a");
    const b = await rig.connect("b");
    const start = rig.clock.now;

    await whoami(a);
    const held = b.callTool("hold");
    await rig.copyOf("b");

    rig.clock.now = start + MCP_SERVER_IDLE_MS - 1;
    await whoami(a);
    rig.clock.now = start + 2 * (MCP_SERVER_IDLE_MS - 1);
    await rig.hub.sweepIdle();
    expect(
      rig.hub
        .copies()
        .map((copy) => copy.name)
        .sort(),
    ).toEqual(["a", "b"]);

    rig.clock.now = start + MCP_SERVER_IDLE_MS - 1 + MCP_SERVER_IDLE_MS;
    await rig.hub.sweepIdle();
    expect(rig.hub.copies().map((copy) => copy.name)).toEqual(["b"]);

    await b.callTool("release");
    await held;
  });
});

test("a server defined with the app's executable runs with the hub's executable", async () => {
  await withRig(async (rig) => {
    rig.define("pid", { command: appExecPath });
    const session = await rig.connect("pid");
    expect(await whoami(session)).toBeGreaterThan(0);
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
