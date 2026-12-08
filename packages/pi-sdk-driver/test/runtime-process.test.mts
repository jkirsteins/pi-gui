import assert from "node:assert/strict";
import { fork, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JsonCatalogStore } from "@pi-gui/catalogs/node";
import type { SessionFileCatalogStorage } from "@pi-gui/catalogs";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import {
  PROTOCOL_VERSION,
  RuntimeClient,
  RuntimeExitedError,
  createCatalogHostHandlers,
  nodeChildPort,
  type HostHandler,
  type RuntimeProcessHandle,
} from "../dist/index.js";

const fixture = fileURLToPath(new URL("./fixtures/runtime-host-fixture.mjs", import.meta.url));

interface Started {
  readonly client: RuntimeClient;
  readonly child: ChildProcess;
  readonly events: SessionDriverEvent[];
  /** Event messages as they arrived on the channel, before the client queued them. */
  readonly wireEvents: SessionDriverEvent[];
  stop(): Promise<void>;
}

function start(
  options: {
    env?: Record<string, string>;
    hostHandlers?: Record<string, HostHandler>;
    onEvent?: (event: SessionDriverEvent) => void | Promise<void>;
  } = {},
): Started {
  const child = fork(fixture, [], {
    serialization: "advanced",
    env: { ...process.env, ...options.env },
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  });
  const port = nodeChildPort(child);
  const wireEvents: SessionDriverEvent[] = [];
  const handle: RuntimeProcessHandle = {
    ...port,
    onMessage: (handler) => {
      port.onMessage((message) => {
        const raw = message as { kind?: string; event?: SessionDriverEvent };
        if (raw.kind === "event" && raw.event) wireEvents.push(raw.event);
        handler(message);
      });
    },
    pid: child.pid,
    onExit: (handler) => {
      child.on("exit", (code, signal) => handler({ code, signal }));
    },
    kill: (signal) => {
      child.kill(signal);
    },
  };
  const events: SessionDriverEvent[] = [];
  const client = new RuntimeClient({
    handle,
    hostHandlers: options.hostHandlers ?? {},
    onEvent: async (event) => {
      events.push(event);
      await options.onEvent?.(event);
    },
    onError: (error) => {
      throw error;
    },
  });
  return {
    client,
    child,
    events,
    wireEvents,
    async stop() {
      if (child.exitCode === null && child.signalCode === null) {
        const exited = new Promise((resolve) => child.once("exit", resolve));
        child.kill("SIGKILL");
        await exited;
      }
    },
  };
}

function ref(sessionId: string) {
  return { workspaceId: "w", sessionId };
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function waitUntil(condition: () => boolean): Promise<void> {
  while (!condition()) await new Promise((resolve) => setImmediate(resolve));
}

await test("each session's events reach main in the order the runtime emitted them", async () => {
  const started = start();
  try {
    await started.client.ready;
    await started.client.request("watchSession", [ref("a")]);
    await started.client.request("watchSession", [ref("b")]);
    await started.client.request("burst", [["a", "b"], 1500]);
    for (const id of ["a", "b"]) {
      const received = started.events
        .filter((event) => event.sessionRef.sessionId === id)
        .map((event) => (event as { text: string }).text);
      assert.deepEqual(
        received,
        Array.from({ length: 1500 }, (_, index) => String(index)),
        `session ${id}`,
      );
    }
  } finally {
    await started.stop();
  }
});

await test("a session's next event waits until main has handled the previous one", async () => {
  const gate = deferred();
  const entered = deferred();
  let seenWhileHeld = 0;
  const started = start({
    onEvent: async () => {
      seenWhileHeld += 1;
      if (seenWhileHeld === 1) {
        entered.resolve();
        await gate.promise;
      }
    },
  });
  try {
    await started.client.ready;
    await started.client.request("watchSession", [ref("a")]);
    const burst = started.client.request("burst", [["a"], 3]);
    await entered.promise;
    // Let every message the runtime could still send arrive before checking. The check counts
    // event messages on the channel, so the client's own queue cannot hide an early send.
    await started.client.request("pid");
    assert.equal(seenWhileHeld, 1);
    assert.equal(started.wireEvents.length, 1);
    gate.resolve();
    await burst;
    assert.equal(seenWhileHeld, 3);
  } finally {
    await started.stop();
  }
});

await test("a held listener for one session does not hold back another session's events", async () => {
  const gate = deferred();
  const entered = deferred();
  const started = start({
    onEvent: async (event) => {
      if (event.sessionRef.sessionId === "a") {
        entered.resolve();
        await gate.promise;
      }
    },
  });
  try {
    await started.client.ready;
    await started.client.request("watchSession", [ref("a")]);
    await started.client.request("watchSession", [ref("b")]);
    const burst = started.client.request("burst", [["a", "b"], 20]);
    await entered.promise;
    await waitUntil(
      () => started.events.filter((event) => event.sessionRef.sessionId === "b").length === 20,
    );
    assert.equal(started.events.filter((event) => event.sessionRef.sessionId === "a").length, 1);
    gate.resolve();
    await burst;
  } finally {
    await started.stop();
  }
});

await test("a runtime error reaches main with its code and message", async () => {
  const started = start();
  try {
    await started.client.ready;
    await assert.rejects(started.client.request("openSession", [ref("a")]), (error: Error) => {
      const failure = error as Error & {
        code?: string;
        details?: { holder?: { pid: number; surface: string } };
      };
      assert.equal(failure.code, "SESSION_LEASED");
      assert.match(failure.message, /Session file \/tmp\/a\.jsonl is held by pi-gui \(pid 4242/);
      assert.equal(failure.details?.holder?.pid, 4242);
      assert.equal(failure.details?.holder?.surface, "pi-gui");
      return true;
    });
  } finally {
    await started.stop();
  }
});

await test("a call the runtime aborts is cancelled in main", async () => {
  const handlerSignal = deferred<AbortSignal>();
  const aborted = deferred();
  const started = start({
    hostHandlers: {
      "turnCapture.boundary": (_params, { signal }) => {
        handlerSignal.resolve(signal);
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            aborted.resolve();
            reject(new Error("cancelled"));
          });
        });
      },
    },
  });
  try {
    await started.client.ready;
    assert.equal(await started.client.request("abortableCall"), "aborted");
    await aborted.promise;
    assert.equal((await handlerSignal.promise).aborted, true);
  } finally {
    await started.stop();
  }
});

await test("requests to a runtime process that exits are rejected", async () => {
  const started = start();
  try {
    await started.client.ready;
    const waiting = [started.client.request("hang"), started.client.request("hang")];
    await started.client.request("pid");
    started.client.kill("SIGKILL");
    for (const request of waiting) {
      await assert.rejects(request, (error: unknown) => {
        assert.ok(error instanceof RuntimeExitedError);
        assert.equal((error as RuntimeExitedError).code, "RUNTIME_EXITED");
        return true;
      });
    }
    await assert.rejects(started.client.request("pid"), RuntimeExitedError);
  } finally {
    await started.stop();
  }
});

await test("a runtime with another protocol version is refused", async () => {
  const started = start({ env: { FIXTURE_ANNOUNCE_VERSION: String(PROTOCOL_VERSION + 1) } });
  try {
    await assert.rejects(started.client.ready, (error: Error) => {
      assert.ok(error.message.includes(`version ${PROTOCOL_VERSION + 1}`), error.message);
      assert.ok(error.message.includes(`version ${PROTOCOL_VERSION}`), error.message);
      return true;
    });
    await new Promise((resolve) => started.child.once("exit", resolve));
  } finally {
    await started.stop();
  }
});

await test("configuration main pushes applies to the next request", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-runtime-config-"));
  try {
    const workspacePath = join(dir, "workspace");
    await mkdir(workspacePath);
    const recordFile = join(dir, "record.log");
    const store = new JsonCatalogStore({ catalogFilePath: join(dir, "catalogs.json") });
    const started = start({
      env: { FIXTURE_REAL_DRIVER: "1", FIXTURE_RECORD: recordFile },
      hostHandlers: createCatalogHostHandlers(store) as Record<string, HostHandler>,
    });
    const records = async () =>
      (await readFile(recordFile, "utf8").catch(() => "")).split("\n").filter(Boolean);
    try {
      await started.client.ready;
      const synced = await started.client.request<{ workspace: { workspaceId: string } }>(
        "syncWorkspace",
        [workspacePath, "Workspace"],
      );
      const snapshot = await started.client.request<{
        ref: { workspaceId: string; sessionId: string };
      }>("createSession", [synced.workspace, { title: "Config" }]);
      // Before any push: the built-in loads and the flag has no value.
      assert.deepEqual(await records(), ["gated loaded", "flag undefined"]);
      await started.client.request("closeSession", [snapshot.ref]);
      await rm(recordFile, { force: true });

      const key = `${snapshot.ref.workspaceId}::${snapshot.ref.sessionId}`;
      started.client.sendConfig({
        disabledBuiltins: ["fixture-gated"],
        extensionFlagValues: { [key]: { env: "pushed" } },
      });
      await started.client.request("openSession", [snapshot.ref]);
      assert.deepEqual(await records(), ["flag pushed"]);
    } finally {
      await started.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("a runtime process changes the catalog only through main", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-runtime-catalog-"));
  try {
    const workspacePath = join(dir, "workspace");
    await mkdir(workspacePath);
    const catalogFilePath = join(dir, "catalogs.json");
    const store = new JsonCatalogStore({ catalogFilePath });
    const writes: string[] = [];
    const counted = new Proxy(store as SessionFileCatalogStorage, {
      get(target, property) {
        const value = Reflect.get(target, property) as unknown;
        if (typeof value === "function") {
          return (...args: unknown[]) => {
            writes.push(String(property));
            return (value as (...a: unknown[]) => unknown).apply(target, args);
          };
        }
        if (typeof value === "object" && value !== null) {
          return new Proxy(value, {
            get(inner, name) {
              const method = Reflect.get(inner, name) as unknown;
              if (typeof method !== "function") return method;
              return (...args: unknown[]) => {
                writes.push(`${String(property)}.${String(name)}`);
                return (method as (...a: unknown[]) => unknown).apply(inner, args);
              };
            },
          });
        }
        return value;
      },
    });
    const handlers = createCatalogHostHandlers(counted) as Record<string, HostHandler>;
    const started = start({
      env: { FIXTURE_REAL_DRIVER: "1", PI_GUI_PROCESS_ROLE: "runtime" },
      hostHandlers: handlers,
    });
    try {
      await started.client.ready;
      const synced = await started.client.request<{
        workspace: { workspaceId: string; path: string };
      }>("syncWorkspace", [workspacePath, "Workspace"]);
      const snapshot = await started.client.request<{ ref: { sessionId: string } }>(
        "createSession",
        [synced.workspace, { title: "First" }],
      );
      await started.client.request("renameSession", [snapshot.ref, "Renamed"]);
      await started.client.request("archiveSession", [snapshot.ref]);

      assert.ok(
        writes.some((name) => name.startsWith("sessions.upsertSession")),
        writes.join(),
      );
      const saved = JSON.parse(await readFile(catalogFilePath, "utf8")) as {
        sessions:
          | Record<string, { title: string; archivedAt?: string }>
          | { title: string; archivedAt?: string }[];
      };
      const sessions = Object.values(saved.sessions);
      assert.equal(sessions.length, 1);
      assert.equal(sessions[0]?.title, "Renamed");
      assert.ok(sessions[0]?.archivedAt);
    } finally {
      await started.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("a callback and an abort signal in request parameters stay usable across the boundary", async () => {
  const started = start();
  try {
    await started.client.ready;
    const chunks: string[] = [];
    const result = await started.client.request("withCallback", [
      { onChunk: (chunk: string) => void chunks.push(chunk) },
    ]);
    assert.equal(result, "done");
    assert.deepEqual(chunks, ["a", "b"]);
  } finally {
    await started.stop();
  }
});

await test("a view declaration crosses without its function and its connection carries messages", async () => {
  const changed = deferred<Record<string, unknown>>();
  const messages: { connectionId: string; message: Record<string, unknown> }[] = [];
  const replied = deferred();
  const started = start({
    hostHandlers: {
      "views.changed": ([payload]) => {
        changed.resolve(payload as Record<string, unknown>);
      },
      "views.message": ([connectionId, message]) => {
        messages.push({
          connectionId: connectionId as string,
          message: message as Record<string, unknown>,
        });
        if ((message as { type?: string }).type === "result") replied.resolve();
      },
    },
  });
  try {
    await started.client.ready;
    const published = started.client.request("publishView");
    const payload = (await changed.promise) as {
      generation: string;
      declarations: Record<string, unknown>[];
    };
    await published;
    const [declaration] = payload.declarations;
    assert.ok(declaration);
    assert.equal(typeof declaration.declarationId, "string");
    assert.equal("backend" in declaration, false);
    assert.equal(declaration.frontend, "file:///tmp/ext/dist/desktop.js");

    const target = ref("a");
    await started.client.request("views.activate", [
      target,
      payload.generation,
      declaration.declarationId,
    ]);
    await started.client.request("views.connect", [
      "c1",
      payload.generation,
      declaration.declarationId,
    ]);
    await started.client.request("views.receive", [
      "c1",
      {
        type: "request",
        requestId: "one",
        call: { serviceId: "fixture.counter", member: "increment", args: [] },
      },
    ]);
    await replied.promise;
    const result = messages.find((entry) => entry.message.type === "result")?.message as {
      ok: boolean;
      value: { value: number; pid: number };
    };
    assert.equal(result.ok, true);
    assert.equal(result.value.value, 1);
    assert.equal(result.value.pid, started.child.pid);
  } finally {
    await started.stop();
  }
});

await test("an abort signal that is already aborted arrives aborted", async () => {
  const started = start();
  try {
    await started.client.ready;
    const seen = await started.client.request("signalState", [{ signal: AbortSignal.abort() }]);
    assert.equal(seen, true);
  } finally {
    await started.stop();
  }
});

await test("events still queued in main when their process exits are dropped", async () => {
  // A channel this test drives itself, so two events of one session can be queued in main.
  let deliver: (message: unknown) => void = () => undefined;
  let exit: (info: { code: number | null; signal: string | null }) => void = () => undefined;
  const handle: RuntimeProcessHandle = {
    pid: 1,
    postMessage: () => undefined,
    onMessage: (handler) => {
      deliver = handler;
    },
    onExit: (handler) => {
      exit = handler;
    },
    kill: () => undefined,
  };
  const gate = deferred();
  const entered = deferred();
  const handled: string[] = [];
  new RuntimeClient({
    handle,
    hostHandlers: {},
    onEvent: async (event) => {
      handled.push(event.type);
      if (handled.length === 1) {
        entered.resolve();
        await gate.promise;
      }
    },
  });
  const event = (seq: number, type: string) =>
    deliver({
      kind: "event",
      seq,
      subscription: "w::a",
      event: { type, sessionRef: ref("a"), timestamp: "t" },
    });
  event(1, "first");
  event(2, "staleQuestion");
  await entered.promise;
  exit({ code: null, signal: "SIGABRT" });
  gate.resolve();
  for (let index = 0; index < 5; index += 1) await new Promise((r) => setImmediate(r));
  assert.deepEqual(handled, ["first"]);
});
