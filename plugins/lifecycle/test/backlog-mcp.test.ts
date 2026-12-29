import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";

async function until(condition: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`condition not met within ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

type Handler = (event: unknown, ctx: unknown) => unknown;
/** The binary the lifecycle starts: the one a login shell finds, or the bare name. */
const expectedCommand =
  (() => {
    try {
      return execFileSync("bash", ["-lc", "command -v backlog"], { encoding: "utf8" }).trim();
    } catch {
      return "";
    }
  })() || "backlog";
type Address = { url: string; headers: Record<string, string> };

/** Starts the real lifecycle extension in a project with a backlog, with a fake pi. */
async function startThread(listener?: (offer: Record<string, unknown>) => void) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-backlog-mcp-")));
  mkdirSync(join(project, "backlog"));
  writeFileSync(join(project, "backlog", "config.yml"), "project_name: x\n");
  const handlers = new Map<string, Handler[]>();
  const registered: { name: string; config: Record<string, unknown> }[] = [];
  const offers: Record<string, unknown>[] = [];
  const timeline: string[] = [];
  const listeners = new Map<string, ((data: unknown) => void)[]>();
  const pi = {
    on: (name: string, handler: Handler) =>
      handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    registerTool: () => undefined,
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: (name: string, config: Record<string, unknown>) => {
      registered.push({ name, config });
      timeline.push(`register ${String(config.url ?? config.command)}`);
    },
    unregisterMcpServer: (name: string) => {
      timeline.push(`unregister ${name}`);
    },
    appendEntry: () => undefined,
    getSessionName: () => undefined,
    setSessionName: () => undefined,
    events: {
      on: (channel: string, handler: (data: unknown) => void) => {
        listeners.set(channel, [...(listeners.get(channel) ?? []), handler]);
      },
      emit: (channel: string, data: Record<string, unknown>) => {
        for (const handler of listeners.get(channel) ?? []) handler(data);
        if (channel !== "pi-gui:shared-mcp-server") return;
        offers.push(data);
        listener?.(data);
      },
    },
  };
  const ctx = {
    cwd: project,
    hasUI: false,
    sessionManager: { getSessionId: () => "s1", getEntries: () => [] },
    ui: { setStatus: () => undefined },
  };
  lifecycle(pi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
  return {
    project,
    registered,
    offers,
    timeline,
    emit: (channel: string) => pi.events.emit(channel, {}),
  };
}

test("the backlog server goes through the shared MCP hub when the offer is accepted", async () => {
  const address: Address = {
    url: "http://127.0.0.1:4000/mcp/abc",
    headers: { Authorization: "Bearer t" },
  };
  const { project, registered, offers } = await startThread((offer) =>
    (offer.accept as (given: Promise<Address>) => void)(Promise.resolve(address)),
  );
  assert.equal(offers.length, 1);
  assert.equal(offers[0]?.name, "backlog");
  assert.equal(offers[0]?.scope, "project");
  assert.equal(offers[0]?.project, project);
  const local = offers[0]?.config as {
    command: string;
    args: string[];
    env: Record<string, string>;
  };
  assert.equal(local.command, expectedCommand);
  assert.match(basename(local.command), /^backlog(\.exe|\.cmd)?$/);
  assert.deepEqual(local.args, ["mcp", "start"]);
  assert.deepEqual(local.env, { BACKLOG_CWD: project });

  assert.equal(registered.length, 1);
  const config = registered[0]?.config ?? {};
  assert.equal(registered[0]?.name, "backlog");
  assert.equal(config.url, address.url);
  assert.deepEqual(config.headers, address.headers);
  assert.equal(config.exposure, "deferred");
  assert.match(String(config.description), /backlog/i);
  assert.equal("command" in config, false);
  assert.equal("args" in config, false);
  assert.equal("env" in config, false);
});

test("without an accepted offer the backlog server is registered as the local command", async () => {
  const { project, registered, offers } = await startThread();
  assert.equal(offers.length, 1);
  assert.equal(registered.length, 1);
  const config = registered[0]?.config ?? {};
  assert.equal(config.command, expectedCommand);
  assert.deepEqual(config.args, ["mcp", "start"]);
  assert.deepEqual(config.env, { BACKLOG_CWD: project });
  assert.equal(config.exposure, "deferred");
  assert.equal("url" in config, false);
  assert.equal("headers" in config, false);
});

test("the backlog server keeps every backlog tool deferred", async () => {
  const address: Address = {
    url: "http://127.0.0.1:4000/mcp/abc",
    headers: { Authorization: "Bearer t" },
  };
  const accepted = await startThread((offer) =>
    (offer.accept as (given: Promise<Address>) => void)(Promise.resolve(address)),
  );
  const alone = await startThread();
  for (const { offers, registered } of [accepted, alone]) {
    assert.equal(offers.length, 1);
    assert.equal(offers[0]?.name, "backlog");
    assert.equal(registered.length, 1);
    assert.equal(registered[0]?.name, "backlog");
    for (const config of [
      offers[0]?.config as Record<string, unknown>,
      registered[0]?.config ?? {},
    ]) {
      assert.equal(config.exposure, "deferred");
      assert.equal("toolExposure" in config, false);
    }
  }
});

test("a failed hub address falls back to the local backlog command", async () => {
  const { project, registered } = await startThread((offer) => {
    const failed = Promise.reject(new Error("hub is down"));
    failed.catch(() => undefined);
    (offer.accept as (given: Promise<Address>) => void)(failed);
  });
  assert.equal(registered.length, 1);
  const config = registered[0]?.config ?? {};
  assert.equal(config.command, expectedCommand);
  assert.deepEqual(config.args, ["mcp", "start"]);
  assert.deepEqual(config.env, { BACKLOG_CWD: project });
  assert.equal(config.exposure, "deferred");
  assert.equal("url" in config, false);
  assert.equal("headers" in config, false);
});

test("when the shared addresses are lost the backlog server is unregistered at once and offered again", async () => {
  const first: Address = {
    url: "http://127.0.0.1:4000/mcp/old",
    headers: { Authorization: "Bearer old" },
  };
  const second: Address = {
    url: "http://127.0.0.1:5000/mcp/new",
    headers: { Authorization: "Bearer new" },
  };
  const answers: Promise<Address>[] = [Promise.resolve(first)];
  const { registered, offers, timeline, emit } = await startThread((offer) => {
    const next = answers.shift();
    if (next) (offer.accept as (given: Promise<Address>) => void)(next);
  });
  assert.deepEqual(timeline, [`register ${first.url}`]);

  let release: (address: Address) => void = () => undefined;
  answers.push(new Promise((resolve) => (release = resolve)));
  emit("pi-gui:shared-mcp-servers-lost");
  // The old address is dropped before anything else: no request can go to it.
  assert.deepEqual(timeline, [`register ${first.url}`, "unregister backlog"]);
  await until(() => offers.length === 2);
  assert.deepEqual(timeline, [`register ${first.url}`, "unregister backlog"]);

  release(second);
  await until(() => timeline.length === 3);
  assert.deepEqual(timeline, [
    `register ${first.url}`,
    "unregister backlog",
    `register ${second.url}`,
  ]);
  assert.equal(registered.at(-1)?.config.url, second.url);
});
