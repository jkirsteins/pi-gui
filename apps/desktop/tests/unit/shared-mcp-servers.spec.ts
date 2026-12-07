import { expect, test } from "@playwright/test";
import type { SharedMcpServerRequest } from "@pi-gui/pi-sdk-driver";
import type { HubInbound, HubOutbound } from "../../electron/mcp/hub/hub-protocol";
import { SharedMcpServers, scopeKey, type HubProcess } from "../../electron/mcp/shared-mcp-servers";

function fakeHub() {
  const sent: HubInbound[] = [];
  let listener: ((message: HubOutbound) => void) | undefined;
  const process: HubProcess = {
    pid: 4242,
    postMessage: (message) => {
      sent.push(message);
      if (message.type === "start") listener?.({ type: "ready", port: 4321 });
    },
    onMessage: (next) => (listener = next),
    onExit: () => undefined,
    kill: () => undefined,
  };
  return { process, sent };
}

test("scope keys group sessions by app, project and thread", () => {
  const sessions = [
    { sessionId: "t1", projectDir: "/work/p" },
    { sessionId: "t2", projectDir: "/work/p" },
    // A pi-gui worktree of P is resolved to P's folder before the key is computed.
    { sessionId: "t3", projectDir: "/work/p" },
    { sessionId: "t4", projectDir: "/work/q" },
  ];
  const keys = (scope: "app" | "project" | "thread") =>
    sessions.map((session) => scopeKey(scope, session));

  expect(new Set(keys("app")).size).toBe(1);
  const project = keys("project");
  expect(project[0]).toBe(project[1]);
  expect(project[0]).toBe(project[2]);
  expect(project[3]).not.toBe(project[0]);
  expect(new Set(keys("thread")).size).toBe(4);
});

test("main accepts only the backlog offer", async () => {
  const { process, sent } = fakeHub();
  const shared = new SharedMcpServers({
    appExecPath: "/app",
    savedAnswersPath: "/data/servers.json",
    homeDir: "/home/u",
    servers: () => [],
    projectDirForCwd: (cwd) => Promise.resolve(cwd),
    launchHub: () => process,
  });
  await shared.start();

  const offer = (name: string, args: string[], scope: "project" | "app" = "project") =>
    ({
      name,
      offer: {
        name,
        scope,
        project: "/work/p",
        config: { command: "/bin/backlog", args, env: { BACKLOG_CWD: "/work/p" } },
      },
    }) satisfies SharedMcpServerRequest;

  const taken = shared.sharedMcpServer(offer("backlog", ["mcp", "start"]));
  expect(taken).toBeDefined();
  const address = await taken;
  expect(address?.url).toMatch(/^http:\/\/127\.0\.0\.1:4321\/mcp\/[0-9a-f]+$/);
  expect(address?.headers.Authorization).toMatch(/^Bearer .{20,}$/);
  const route = address?.url.split("/").at(-1);
  expect(sent.find((message) => message.type === "define")).toMatchObject({
    definition: {
      route,
      name: "backlog",
      scopeKey: "project:/work/p",
      command: "/bin/backlog",
      args: ["mcp", "start"],
      env: { BACKLOG_CWD: "/work/p" },
      cwd: "/work/p",
    },
  });

  expect(shared.sharedMcpServer(offer("backlog", ["serve", "--evil"]))).toBeUndefined();
  expect(shared.sharedMcpServer(offer("backlog", ["mcp", "start"], "app"))).toBeUndefined();
  expect(shared.sharedMcpServer(offer("other", ["mcp", "start"]))).toBeUndefined();
  expect(sent.filter((message) => message.type === "define")).toHaveLength(1);
});
