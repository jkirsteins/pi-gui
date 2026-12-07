import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { ExtensionAPI, McpServerConfig } from "@earendil-works/pi-coding-agent";
import {
  bundledMcpExtension,
  type SharedMcpServerAddress,
  type SharedMcpServerRequest,
} from "../dist/bundled-mcp-extension.js";

function fakePi() {
  const events = new EventEmitter();
  const registered: { name: string; config: McpServerConfig }[] = [];
  const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
  const pi = {
    events: {
      on: (name: string, handler: (data: unknown) => void) => events.on(name, handler),
      emit: (name: string, data: unknown) => events.emit(name, data),
    },
    on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(name, handler),
    registerMcpServer: (name: string, config: McpServerConfig) => registered.push({ name, config }),
  };
  return { pi: pi as unknown as ExtensionAPI, registered, handlers };
}

type Extension = ReturnType<typeof bundledMcpExtension>;

/** Runs the extension's factory, which pi calls with its API when it loads the extension. */
async function load(extension: Extension, pi: ExtensionAPI): Promise<void> {
  await (extension.factory as unknown as (api: ExtensionAPI) => unknown)(pi);
}

const address: SharedMcpServerAddress = {
  url: "http://127.0.0.1:4000/mcp/route",
  headers: { Authorization: "Bearer t" },
};

await test("an offer on the event bus is accepted with the address main gives and left alone when main declines", async () => {
  const requests: SharedMcpServerRequest[] = [];
  let answer: Promise<SharedMcpServerAddress> | undefined = Promise.resolve(address);
  const extension = bundledMcpExtension(
    () => [],
    (request) => {
      requests.push(request);
      return answer;
    },
  );
  const { pi } = fakePi();
  await load(extension, pi);

  const offer = {
    name: "backlog",
    scope: "project",
    project: "/work/p",
    config: { command: "backlog", args: ["mcp", "start"] },
  };
  let accepted: Promise<SharedMcpServerAddress> | undefined;
  pi.events.emit("pi-gui:shared-mcp-server", {
    ...offer,
    accept: (given: Promise<SharedMcpServerAddress>) => (accepted = given),
  });
  assert.ok(accepted, "accept is called before emit returns");
  assert.deepEqual(await accepted, address);
  assert.deepEqual(requests, [{ name: "backlog", offer }]);

  answer = undefined;
  let declinedAccepted = false;
  pi.events.emit("pi-gui:shared-mcp-server", { ...offer, accept: () => (declinedAccepted = true) });
  assert.equal(declinedAccepted, false);
  assert.equal(requests.length, 2);
});

await test("a scoped local server is registered by its shared address when the session starts", async () => {
  const config: McpServerConfig = {
    command: "/app",
    args: ["server.js"],
    env: { A: "1" },
    exposure: "deferred",
    description: "A server",
  };
  const requests: SharedMcpServerRequest[] = [];
  const extension = bundledMcpExtension(
    () => [
      { name: "remote", config: { url: "https://example.com/mcp" } },
      { name: "browser", config, scope: "thread" },
    ],
    (request) => {
      requests.push(request);
      return Promise.resolve(address);
    },
  );
  const { pi, registered, handlers } = fakePi();
  await load(extension, pi);
  assert.deepEqual(
    registered.map((entry) => entry.name),
    ["remote"],
  );
  await handlers.get("session_start")?.(
    {},
    { cwd: "/work/p", sessionManager: { getSessionId: () => "s1", getCwd: () => "/work/p" } },
  );
  assert.deepEqual(requests, [{ name: "browser", session: { sessionId: "s1", cwd: "/work/p" } }]);
  assert.deepEqual(registered[1], {
    name: "browser",
    config: {
      url: address.url,
      headers: address.headers,
      exposure: "deferred",
      description: "A server",
    },
  });
});

await test("a scoped local server runs as a local command when main gives no address", async () => {
  const config: McpServerConfig = { command: "/app", args: ["server.js"] };
  const extension = bundledMcpExtension(
    () => [{ name: "browser", config, scope: "thread" }],
    () => undefined,
  );
  const { pi, registered, handlers } = fakePi();
  await load(extension, pi);
  await handlers.get("session_start")?.(
    {},
    { cwd: "/w", sessionManager: { getSessionId: () => "s", getCwd: () => "/w" } },
  );
  assert.deepEqual(registered, [{ name: "browser", config }]);
});
