// Runs the runtime host under plain Node child_process.fork, with a scripted fake driver.
import { appendFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineFacet, defineService } from "@earendil-works/chord";
import {
  PiSdkDriver,
  createRuntimeViewHost,
  SessionLeasedError,
  createRemoteCatalogStorage,
  nodeParentPort,
  startRuntimeHost,
} from "../../dist/index.js";

const port = nodeParentPort(process);
let scripted = {};
let viewHost;

if (process.env.FIXTURE_ANNOUNCE_VERSION) {
  port.postMessage({
    kind: "ready",
    protocolVersion: Number(process.env.FIXTURE_ANNOUNCE_VERSION),
    pid: process.pid,
  });
  setInterval(() => undefined, 1000);
} else {
  startRuntimeHost({
    port,
    buildDriver: async (services) => {
      viewHost = createRuntimeViewHost(services);
      const listeners = new Map();
      const emit = async (event) => {
        for (const listener of listeners.get(event.sessionRef.sessionId) ?? [])
          await listener(event);
      };
      const ref = (id) => ({ workspaceId: "w", sessionId: id });
      const fake = {
        subscribe(ref, listener) {
          const set = listeners.get(ref.sessionId) ?? new Set();
          listeners.set(ref.sessionId, set);
          set.add(listener);
          return () => set.delete(listener);
        },
        async closeAllSessions() {},
        async openSession() {
          throw new SessionLeasedError("/tmp/a.jsonl", {
            pid: 4242,
            hostname: "h",
            startedAt: "2026-01-01T00:00:00.000Z",
            surface: "pi-gui",
          });
        },
      };
      scripted = {
        async burst(sessionIds, count) {
          await Promise.all(
            sessionIds.map(async (id) => {
              for (let index = 0; index < count; index += 1) {
                await emit({
                  type: "assistantDelta",
                  sessionRef: ref(id),
                  timestamp: "t",
                  text: String(index),
                });
              }
            }),
          );
        },
        async abortableCall() {
          const controller = new AbortController();
          const call = services.callMain("turnCapture.boundary", [{}], {
            signal: controller.signal,
          });
          setImmediate(() => controller.abort());
          await call.catch(() => undefined);
          return "aborted";
        },
        async hang() {
          return new Promise(() => undefined);
        },
        async signalState(options) {
          return options.signal.aborted;
        },
        async withCallback(options) {
          options.onChunk("a");
          await options.onChunk("b");
          return "done";
        },
        async publishView() {
          const Counter = defineService("fixture.counter");
          const declaration = {
            id: "counter",
            title: "Counter",
            source: "file:///tmp/ext/index.ts",
            frontend: new URL("file:///tmp/ext/dist/desktop.js"),
            backend: () =>
              defineFacet({
                id: "fixture.backend",
                setup(env) {
                  let value = 0;
                  env.provide(Counter, {
                    async increment() {
                      return { value: ++value, pid: process.pid };
                    },
                  });
                },
              }),
          };
          await viewHost.observer.onChanged({
            target: { workspaceId: "w", sessionId: "a" },
            generation: "g1",
            extensions: [{ resolvedPath: "/tmp/ext/index.ts" }],
            declarations: [declaration],
          });
        },
        async pid() {
          return process.pid;
        },
      };
      if (process.env.FIXTURE_REAL_DRIVER) {
        const agentDir = await mkdtemp(join(tmpdir(), "pi-fixture-agent-"));
        await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
        const record = (line) => {
          if (process.env.FIXTURE_RECORD) appendFileSync(process.env.FIXTURE_RECORD, line + "\n");
        };
        // Wired to the pushed configuration exactly as the app's runtime entry wires it.
        return new PiSdkDriver({
          agentDir,
          catalogStorage: createRemoteCatalogStorage((method, params) =>
            services.callMain(method, params),
          ),
          isBuiltinExtensionEnabled: services.config.isBuiltinEnabled,
          extensionFlagValuesForSession: (ref) => services.config.extensionFlagValuesFor(ref),
          builtinExtensions: [
            {
              name: "fixture-gated",
              displayName: "Gated",
              factory: (pi) => {
                pi.on("session_start", () => record("gated loaded"));
              },
            },
            {
              name: "fixture-flag-reader",
              displayName: "Flag reader",
              factory: (pi) => {
                pi.registerFlag("env", { type: "string", description: "Target environment" });
                pi.on("session_start", () => record("flag " + String(pi.getFlag("env"))));
              },
            },
          ],
        });
      }
      return fake;
    },
    extraHandlers: () =>
      new Proxy(
        {},
        {
          get: (_target, name) =>
            typeof scripted[name] === "function"
              ? (params) => scripted[name](...params)
              : viewHost.handlers[name],
        },
      ),
  });
}
