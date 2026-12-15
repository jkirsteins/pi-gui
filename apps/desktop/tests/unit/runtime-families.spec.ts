import { expect, test } from "@playwright/test";
import type { RuntimeProcessHandle } from "@pi-gui/pi-sdk-driver/process";
import {
  BUSY_AFTER_MS,
  HEARTBEAT_INTERVAL_MS,
  INTERRUPTED_NOTE,
  RuntimeRouter,
  STOP_BUDGET_MS,
  type RouterClock,
  type RuntimeRouterOptions,
} from "../../electron/runtime/runtime-families";
import { RuntimeDriver } from "../../electron/runtime/runtime-driver";

const ws = { workspaceId: "w", path: "/work/w" };
const ref = (sessionId: string) => ({ workspaceId: "w", sessionId });
const keyOf = (sessionId: string) => `w::${sessionId}`;

class FakeClock implements RouterClock {
  private time = 0;
  private nextId = 1;
  private timers = new Map<number, { at: number; handler: () => void }>();
  now(): number {
    return this.time;
  }
  setTimeout(handler: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.set(id, { at: this.time + ms, handler });
    return id;
  }
  clearTimeout(timer: unknown): void {
    this.timers.delete(timer as number);
  }
  /** Moves time forward, running each timer that falls due in order. */
  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      const due = [...this.timers.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      this.timers.delete(due[0]);
      this.time = Math.max(this.time, due[1].at);
      due[1].handler();
    }
    this.time = target;
  }
}

type FamilyMessage = { kind: string; [key: string]: unknown };

class FakeProcess implements RuntimeProcessHandle {
  readonly requests: { id: number; method: string; params: unknown[] }[] = [];
  readonly messages: FamilyMessage[] = [];
  readonly killed: string[] = [];
  answerPings = true;
  answerShutdown = true;
  /** The exit code of a process that exits after `shutdown`. */
  shutdownExitCode = 0;
  readonly held = new Map<number, () => void>();
  private deliver: (message: unknown) => void = () => undefined;
  private exitHandlers: ((info: { code: number | null; signal: string | null }) => void)[] = [];
  exited = false;
  ready = false;

  constructor(
    readonly pid: number,
    private readonly world: World,
  ) {}

  onMessage(handler: (message: unknown) => void): void {
    this.deliver = handler;
    if (!this.world.gated) this.sendReady();
  }

  onExit(handler: (info: { code: number | null; signal: string | null }) => void): void {
    this.exitHandlers.push(handler);
  }

  sendReady(): void {
    if (this.ready || this.exited) return;
    this.ready = true;
    queueMicrotask(() =>
      this.deliver({ kind: "ready", protocolVersion: this.world.protocolVersion, pid: this.pid }),
    );
  }

  kill(signal?: string): void {
    this.killed.push(signal ?? "SIGTERM");
    this.exit(null, signal ?? "SIGTERM");
  }

  crash(): void {
    this.exit(null, "SIGABRT");
  }

  exit(code: number | null, signal: string | null): void {
    if (this.exited) return;
    this.exited = true;
    queueMicrotask(() => {
      for (const handler of this.exitHandlers) handler({ code, signal });
    });
  }

  pong(n: number): void {
    this.deliver({ kind: "pong", n });
  }

  emit(message: unknown): void {
    this.deliver(message);
  }

  postMessage(raw: unknown): void {
    const message = raw as FamilyMessage & {
      id?: number;
      method?: string;
      params?: unknown[];
      n?: number;
    };
    this.messages.push(message);
    if (message.kind === "ping" && this.answerPings) {
      const n = message.n as number;
      queueMicrotask(() => this.deliver({ kind: "pong", n }));
    } else if (message.kind === "shutdown" && this.answerShutdown) {
      this.exit(this.shutdownExitCode, null);
    } else if (message.kind === "request") {
      const request = { id: message.id!, method: message.method!, params: message.params! };
      this.requests.push(request);
      this.world.onRequest?.(this, request);
      const respond = (): void => {
        queueMicrotask(() =>
          this.deliver(
            this.world.failMethods.has(request.method)
              ? {
                  kind: "response",
                  id: request.id,
                  ok: false,
                  error: { name: "Error", message: `${request.method} failed` },
                }
              : {
                  kind: "response",
                  id: request.id,
                  ok: true,
                  value: this.world.answer(request.method, request.params),
                },
          ),
        );
      };
      if (this.world.holdMethods.has(request.method) || this.world.holdWhen?.(this, request)) {
        this.held.set(request.id, respond);
      } else respond();
    }
  }

  release(): void {
    for (const respond of this.held.values()) respond();
    this.held.clear();
  }

  methods(): string[] {
    return this.requests.map((request) => request.method);
  }
}

class World {
  readonly clock = new FakeClock();
  protocolVersion = 1;
  holdWhen?: (process: FakeProcess, request: { method: string; params: unknown[] }) => boolean;
  /** Questions and dialogs waiting for an answer in main, by thread. */
  readonly questions = new Map<string, string[]>();
  /** The machine's processes as the router's inspection sees them. */
  table: { pid: number; pgid: number; startTime: string }[] = [];
  readonly inspections: number[] = [];
  readonly signals: number[] = [];
  onRequest?: (process: FakeProcess, request: { method: string; params: unknown[] }) => void;
  private nextCallId = 1000;
  /** A call the runtime makes into main, as `process` sends it. */
  call(process: FakeProcess, method: string, params: unknown[]): void {
    process.emit({ kind: "call", id: this.nextCallId++, method, params, wantsResponse: false });
  }
  readonly spawned: { kind: string; label: string; process: FakeProcess }[] = [];
  readonly holdMethods = new Set<string>();
  /** Methods the processes answer with an error. */
  readonly failMethods = new Set<string>();
  /** While set, main's catalog read in `hasUnarchivedThread` waits for it. */
  catalogRead: Promise<void> | undefined;
  gated = false;
  nextPid = 100;
  readonly links = new Map<string, string>();
  readonly running = new Set<string>();
  readonly queued = new Map<string, { id: string }[]>();
  readonly closedQuestions: string[][] = [];
  readonly markedNotRunning: string[] = [];
  /** Queues handed back to the composer, by thread, as main's store does on a lost process. */
  readonly movedQueues = new Map<string, { id: string }[]>();
  readonly lost: { ids: string[]; cause: string }[] = [];
  /** Threads the store knows, and which of them are archived. */
  readonly threads = new Set<string>();
  readonly archived = new Set<string>();
  readonly statusChanges: number[] = [];
  readonly events: unknown[] = [];
  readonly catalogCalls: string[] = [];
  router!: RuntimeRouter;

  answer(method: string, params: unknown[]): unknown {
    if (method === "createSession") {
      const title = (params[1] as { title?: string } | undefined)?.title ?? "created";
      return { ref: ref(title) };
    }
    if (method === "forkSession") return { snapshot: { ref: ref("fork") } };
    return undefined;
  }

  processes(kind: "family" | "workspace" = "family"): FakeProcess[] {
    return this.spawned.filter((entry) => entry.kind === kind).map((entry) => entry.process);
  }

  makeRouter(overrides: Partial<RuntimeRouterOptions> = {}): RuntimeRouter {
    this.router = new RuntimeRouter({
      spawn: ({ kind, label }) => {
        const process = new FakeProcess(this.nextPid++, this);
        this.spawned.push({ kind, label, process });
        return process;
      },
      clock: this.clock,
      hostHandlers: {},
      runtimeConfig: () => ({}),
      sessionFlags: () => undefined,
      parentOf: (target) => {
        const parent = this.links.get(`${target.workspaceId}::${target.sessionId}`);
        return parent ? { workspaceId: "w", sessionId: parent } : undefined;
      },
      threads: {
        isRunning: (target) => this.running.has(`${target.workspaceId}::${target.sessionId}`),
      },
      // Main's store: a lost process's questions close, its turns end, its queue goes back.
      onProcessLost: (refs, cause) => {
        const ids = refs.map((entry) => entry.sessionId);
        this.lost.push({ ids, cause });
        if (cause === "stop") return;
        this.closedQuestions.push(ids);
        for (const id of ids) {
          this.questions.delete(keyOf(id));
          if (this.running.delete(keyOf(id))) this.markedNotRunning.push(id);
          const queued = this.queued.get(keyOf(id));
          if (queued?.length) this.movedQueues.set(id, queued);
          this.queued.delete(keyOf(id));
        }
      },
      hasUnarchivedThread: async (familyKey) => {
        await this.catalogRead;
        return [...this.threads].some(
          (id) => !this.archived.has(id) && this.router.familyKeyOf(ref(id)) === familyKey,
        );
      },
      onEvent: async (event) => {
        this.events.push(event);
      },
      onStatusChanged: () => {
        this.statusChanges.push(this.spawned.length);
      },
      inspectProcesses: async () => {
        this.inspections.push(this.table.length);
        return this.table.map((entry) => ({ ...entry }));
      },
      signal: (pgid) => {
        this.signals.push(pgid);
      },
      ...overrides,
    });
    return this.router;
  }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** Moves the clock in small steps, letting answers arrive between them. */
async function elapse(world: World, ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= 100) {
    world.clock.advance(Math.min(100, left));
    await flush();
  }
}

async function open(world: World, ...ids: string[]): Promise<void> {
  for (const id of ids) {
    world.threads.add(id);
    await world.router.request(ref(id), "openSession", [ref(id)]);
  }
}

/** Archives threads as main does: each archive then lets the router stop the family. */
async function archive(world: World, ...ids: string[]): Promise<void> {
  for (const id of ids) {
    world.archived.add(id);
    await world.router.archived(ref(id));
    await flush();
  }
}

/** The family process holding `id` that is still alive. */
function current(world: World): FakeProcess {
  return world
    .processes()
    .filter((p) => !p.exited)
    .at(-1)!;
}

test("a child thread is routed to its root's family before and after a restart", async () => {
  const world = new World();
  const router = world.makeRouter();
  await router.request(ref("lead"), "openSession", [ref("lead")]);
  expect(world.processes()).toHaveLength(1);

  // The child's orchestration link is not saved yet.
  await router.createSession(ws, { title: "child" }, { parent: ref("lead") });
  await router.request(ref("child"), "sendUserMessage", [ref("child"), { text: "hi" }]);
  await router.createSession(ws, { title: "grandchild" }, { parent: ref("child") });
  await router.request(ref("grandchild"), "sendUserMessage", [ref("grandchild"), { text: "hi" }]);
  expect(world.processes()).toHaveLength(1);
  expect(world.processes()[0]!.methods()).toEqual([
    "openSession",
    "createSession",
    "sendUserMessage",
    "createSession",
    "sendUserMessage",
  ]);

  // The links are saved, and the app restarts.
  world.links.set(keyOf("child"), "lead");
  world.links.set(keyOf("grandchild"), "child");
  expect(router.familyKeyOf(ref("grandchild"))).toBe(keyOf("lead"));
  const restarted = new World();
  restarted.links.set(keyOf("child"), "lead");
  restarted.links.set(keyOf("grandchild"), "child");
  const after = restarted.makeRouter();
  await after.request(ref("grandchild"), "sendUserMessage", [ref("grandchild"), { text: "hi" }]);
  await after.request(ref("child"), "sendUserMessage", [ref("child"), { text: "hi" }]);
  expect(restarted.processes()).toHaveLength(1);
  expect(after.processes().map((entry) => entry.family)).toEqual([keyOf("lead")]);
});

test("a new thread, a scheduled task's thread and an unlinked child are each the root of their own family", async () => {
  const world = new World();
  const router = world.makeRouter();
  await router.createSession(ws, { title: "from-new-thread" }, undefined);
  await router.createSession(ws, { title: "from-scheduled-task" }, undefined);
  // After a restart a child exists whose link was never saved.
  await router.request(ref("orphan-child"), "openSession", [ref("orphan-child")]);
  expect(world.processes()).toHaveLength(3);
  expect(
    router
      .processes()
      .map((entry) => entry.family)
      .sort(),
  ).toEqual([keyOf("from-new-thread"), keyOf("from-scheduled-task"), keyOf("orphan-child")].sort());
});

test("a fork becomes the root of its own family", async () => {
  const world = new World();
  const router = world.makeRouter();
  await router.createSession(ws, { title: "lead" }, undefined);
  await router.createSession(ws, { title: "child" }, { parent: ref("lead") });
  world.links.set(keyOf("child"), "lead");
  // As in pi, binding the fork in the source's process publishes its extension views.
  world.onRequest = (process, request) => {
    if (request.method === "forkSession") {
      world.call(process, "views.changed", [{ target: ref("fork"), generation: "g" }]);
    }
  };
  await router.forkSession(ref("child"), { targetWorkspace: ws });
  const [source] = world.processes();
  expect(world.processes()).toHaveLength(1);
  expect(source!.requests.filter((r) => r.method === "forkSession").length).toBeGreaterThan(0);
  expect(source!.requests.at(-1)).toMatchObject({ method: "closeSession" });

  await router.request(ref("fork"), "openSession", [ref("fork")]);
  expect(world.processes()).toHaveLength(2);
  expect(world.processes()[1]!.methods()).toEqual(["openSession"]);
  expect(router.familyKeyOf(ref("fork"))).toBe(keyOf("fork"));
});

test("a thread an extension created in a ready process accepts commands", async () => {
  const world = new World();
  const router = world.makeRouter();
  // As in pi, an extension in lead's process creates a thread and publishes its views there.
  world.onRequest = (process, request) => {
    const [target] = request.params as [{ sessionId?: string } | undefined];
    if (request.method === "openSession" && target?.sessionId === "lead") {
      world.call(process, "views.changed", [{ target: ref("made"), generation: "g" }]);
    }
  };
  await router.request(ref("lead"), "openSession", [ref("lead")]);
  expect(router.acceptsCommands(ref("lead"))).toBe(true);
  expect(router.acceptsCommands(ref("made"))).toBe(true);
  expect(router.acceptsCommands(ref("elsewhere"))).toBe(false);
});

test("a family's process stops only when its last unarchived thread is archived", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("child"), "lead");
  await open(world, "lead", "child", "other");
  const [family, otherFamily] = world.processes();
  world.call(family!, "runtime.childStarted", [700]);
  world.call(otherFamily!, "runtime.childStarted", [800]);
  world.table = [
    { pid: 700, pgid: 700, startTime: startedAt(0) },
    { pid: 800, pgid: 800, startTime: startedAt(0) },
  ];
  await flush();
  const shutdowns = (process: FakeProcess) =>
    process.messages.filter((m) => m.kind === "shutdown").length;

  // Hidden and idle for an hour: nothing stops.
  await elapse(world, 3_600_000);
  expect(shutdowns(family!)).toBe(0);
  // The child is archived, the lead is not: still nothing.
  await archive(world, "child");
  expect(shutdowns(family!)).toBe(0);
  // The lead is archived: one stop, and the process exits on its own.
  await archive(world, "lead");
  expect(shutdowns(family!)).toBe(1);
  expect(family!.exited).toBe(true);
  // A clean stop: the runtime ended its own groups, main signals none.
  expect(world.signals).toEqual([]);

  // A family whose process does not exit is killed after the bounded wait, groups and all.
  otherFamily!.answerShutdown = false;
  await archive(world, "other");
  expect(shutdowns(otherFamily!)).toBe(1);
  await elapse(world, STOP_BUDGET_MS - 100);
  expect(otherFamily!.killed).toEqual([]);
  expect(world.signals).toEqual([]);
  await elapse(world, 200);
  expect(otherFamily!.killed).toEqual(["SIGKILL"]);
  expect(world.signals).toEqual([800]);

  // A family whose process exits with a non-zero code while it stops: its groups are ended.
  await open(world, "third");
  const third = current(world);
  third.shutdownExitCode = 9;
  world.call(third, "runtime.childStarted", [900]);
  world.table.push({ pid: 900, pgid: 900, startTime: startedAt(0) });
  await flush();
  await archive(world, "third");
  expect(shutdowns(third)).toBe(1);
  expect(third.exited).toBe(true);
  expect(world.signals).toEqual([800, 900]);

  // A family whose process exits while main reads the catalog after its last thread's archive.
  await open(world, "fourth");
  const fourth = current(world);
  let readCatalog!: () => void;
  world.catalogRead = new Promise((resolve) => (readCatalog = resolve));
  world.archived.add("fourth");
  const archiving = router.archived(ref("fourth"));
  await flush();
  fourth.crash();
  await flush();
  readCatalog();
  await expect(archiving).resolves.toBeUndefined();
  expect(shutdowns(fourth)).toBe(0);
});

test("work for a thread of a stopped family starts the family's process", async () => {
  const world = new World();
  const router = world.makeRouter();
  await router.createSession(ws, { title: "lead" }, undefined);
  await router.createSession(ws, { title: "child" }, { parent: ref("lead") });
  world.links.set(keyOf("child"), "lead");
  world.threads.add("lead").add("child");
  await archive(world, "child", "lead");
  expect(router.processes()).toEqual([]);

  // A scheduled task fires for the lead.
  await router.request(ref("lead"), "sendUserMessage", [ref("lead"), { text: "tick" }]);
  expect(world.processes()).toHaveLength(2);
  expect(world.processes()[1]!.methods()).toEqual(["sendUserMessage"]);

  world.archived.delete("lead");
  await archive(world, "lead");
  expect(router.processes()).toEqual([]);

  // Another thread sends a message to the child.
  await router.request(ref("child"), "sendUserMessage", [ref("child"), { text: "hello" }]);
  expect(world.processes()).toHaveLength(3);
  expect(world.processes()[2]!.methods()).toEqual(["sendUserMessage"]);
});

test("workspace-level requests go to the workspace runtime and catalog lists stay in main", async () => {
  const world = new World();
  const router = world.makeRouter();
  let titles = 0;
  const driver = new RuntimeDriver(router, {
    catalog: {
      workspaces: {
        listWorkspaces: async () => {
          world.catalogCalls.push("listWorkspaces");
          return { workspaces: [] };
        },
      },
      sessions: {
        listSessions: async () => {
          world.catalogCalls.push("listSessions");
          return { sessions: [] };
        },
      },
    } as never,
    generateThreadTitle: async () => {
      titles += 1;
      return "A title";
    },
    pickWorkspaceIcon: async () => null,
  });

  await driver.runtimeSupervisor.getRuntimeSnapshot(ws);
  await driver.runtimeSupervisor.listMcpServers(ws);
  await driver.syncWorkspace("/work/w", "W");
  await driver.renameWorkspace("w", "Renamed");
  await driver.getSessionFilePath(ref("a"));
  await driver.listWorkspaces();
  await driver.listSessions();
  expect(await driver.generateThreadTitle(ws, { prompt: "p" } as never)).toBe("A title");

  expect(world.processes()).toHaveLength(0);
  const [workspaceProcess] = world.processes("workspace");
  expect(world.processes("workspace")).toHaveLength(1);
  expect(workspaceProcess!.methods()).toEqual([
    "rs.getRuntimeSnapshot",
    "rs.listMcpServers",
    "syncWorkspace",
    "renameWorkspace",
    "getSessionFilePath",
  ]);
  expect(world.catalogCalls).toEqual(["listWorkspaces", "listSessions"]);
  expect(titles).toBe(1);
});

test("a starting process marks every thread of its family starting until it is ready", async () => {
  const world = new World();
  world.gated = true;
  const router = world.makeRouter();
  world.links.set(keyOf("child"), "lead");
  const opening = router.request(ref("lead"), "openSession", [ref("lead")]);
  await flush();
  expect(router.statusOf(ref("lead"))).toBe("starting");
  expect(router.statusOf(ref("child"))).toBe("starting");
  expect(router.statusOf(ref("elsewhere"))).toBeUndefined();

  world.processes()[0]!.sendReady();
  await opening;
  expect(router.statusOf(ref("lead"))).toBeUndefined();
  expect(router.statusOf(ref("child"))).toBeUndefined();
});

test("a missed heartbeat marks every thread of the family busy until the process answers", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("child"), "lead");
  await open(world, "lead");
  await open(world, "other");
  const [process] = world.processes();
  process!.answerPings = false;

  await elapse(world, HEARTBEAT_INTERVAL_MS);
  expect(process!.messages.filter((m) => m.kind === "ping")).toHaveLength(1);
  await elapse(world, BUSY_AFTER_MS);
  expect(router.statusOf(ref("lead"))).toBeUndefined();
  await elapse(world, HEARTBEAT_INTERVAL_MS);
  expect(router.statusOf(ref("lead"))).toBe("busy");
  expect(router.statusOf(ref("child"))).toBe("busy");
  expect(router.statusOf(ref("other"))).toBeUndefined();

  const ping = process!.messages.filter((m) => m.kind === "ping")[0]!;
  process!.pong(ping.n as number);
  expect(router.statusOf(ref("lead"))).toBeUndefined();
  expect(router.statusOf(ref("child"))).toBeUndefined();
});

test("a crash ends the family's work and starts no process until the family is used again", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("asking"), "running");
  await open(world, "running", "asking");
  world.running.add(keyOf("running"));
  world.questions.set(keyOf("asking"), ["pick a color"]);
  world.holdMethods.add("sendUserMessage");
  const pending = router.request(ref("running"), "sendUserMessage", [
    ref("running"),
    { text: "go" },
  ]);
  const rejected = expect(pending).rejects.toMatchObject({ code: "RUNTIME_EXITED" });
  await flush();
  world.holdMethods.clear();

  world.processes()[0]!.crash();
  await rejected;
  await flush();
  expect(world.questions.has(keyOf("asking"))).toBe(false);
  expect(world.markedNotRunning).toEqual(["running"]);
  expect(world.processes()).toHaveLength(1);
  expect(router.processes()).toEqual([]);
  expect(router.statusOf(ref("asking"))).toBe("stoppedUnexpectedly");

  // The next request starts exactly one process and opens only that thread's session.
  await router.request(ref("asking"), "openSession", [ref("asking")]);
  expect(world.processes()).toHaveLength(2);
  expect(world.processes()[1]!.methods()).toEqual(["openSession"]);
  expect(router.statusOf(ref("asking"))).toBeUndefined();
});

test("the interrupted note is saved once, before the thread's first request in a new process", async () => {
  const world = new World();
  const router = world.makeRouter({ crashLimit: 10 });
  world.links.set(keyOf("idle"), "a");
  await open(world, "a", "idle");
  world.running.add(keyOf("a"));
  world.processes()[0]!.crash();
  await flush();

  // Two requests arrive together; the second process exits before it answers the note.
  world.holdWhen = (process, request) =>
    process === world.processes()[1] && request.method === "appendThreadNote";
  const together = [
    router.request(ref("a"), "openSession", [ref("a")]),
    router.request(ref("a"), "sendUserMessage", [ref("a"), { text: "hi" }]),
  ];
  const rejected = together.map((request) =>
    expect(request).rejects.toMatchObject({ code: "RUNTIME_EXITED" }),
  );
  await flush();
  const second = world.processes()[1]!;
  expect(second.methods()).toEqual(["appendThreadNote"]);
  second.crash();
  await Promise.all(rejected);
  expect(second.methods()).toEqual(["appendThreadNote"]);
  await flush();

  // The third process saves the note, then crashes while A's request is open.
  world.holdWhen = (process, request) =>
    process === world.processes()[2] && request.method === "openSession";
  world.onRequest = (process, request) => {
    if (process === world.processes()[2] && request.method === "openSession") process.crash();
  };
  await expect(router.request(ref("a"), "openSession", [ref("a")])).rejects.toMatchObject({
    code: "RUNTIME_EXITED",
  });
  const third = world.processes()[2]!;
  expect(third.methods()).toEqual(["appendThreadNote", "openSession"]);
  expect(third.requests[0]!.params).toEqual([ref("a"), INTERRUPTED_NOTE]);
  await flush();

  // The fourth process gets no note, for A or for the thread that was not running.
  world.onRequest = undefined;
  world.holdWhen = undefined;
  await router.request(ref("a"), "openSession", [ref("a")]);
  await router.request(ref("idle"), "openSession", [ref("idle")]);
  expect(world.processes()[3]!.methods()).toEqual(["openSession", "openSession"]);
});

test("a restarting process shows restarting to the whole family until it is ready", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("child"), "a");
  await open(world, "a");
  world.processes()[0]!.crash();
  await flush();
  world.gated = true;
  const opening = router.request(ref("a"), "openSession", [ref("a")]);
  await flush();
  expect(router.statusOf(ref("a"))).toBe("restarting");
  expect(router.statusOf(ref("child"))).toBe("restarting");
  expect(router.statusOf(ref("other"))).toBeUndefined();
  world.processes()[1]!.sendReady();
  await opening;
  expect(router.statusOf(ref("a"))).toBeUndefined();
});

test("a user restart kills only its family and ends its work like a crash", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("queued"), "running");
  await open(world, "running", "queued", "other");
  world.running.add(keyOf("running"));
  world.queued.set(keyOf("queued"), [{ id: "m1" }]);
  const [busyFamily, otherFamily] = world.processes();
  world.call(busyFamily!, "runtime.childStarted", [700]);
  world.table = [{ pid: 701, pgid: 700, startTime: startedAt(0) }];
  busyFamily!.answerPings = false;
  await elapse(world, HEARTBEAT_INTERVAL_MS + BUSY_AFTER_MS + HEARTBEAT_INTERVAL_MS);
  expect(router.statusOf(ref("running"))).toBe("busy");
  const otherRequests = otherFamily!.requests.length;

  router.restart(ref("queued"));
  await flush();

  expect(busyFamily!.killed).toEqual(["SIGKILL"]);
  expect(world.signals).toEqual([700]);
  expect(otherFamily!.killed).toEqual([]);
  expect(otherFamily!.requests).toHaveLength(otherRequests);
  expect(world.markedNotRunning).toEqual(["running"]);
  expect(world.movedQueues.get("queued")).toEqual([{ id: "m1" }]);
  expect(world.lost.at(-1)?.cause).toBe("user");
  expect(world.processes()).toHaveLength(2);
  // The user caused it: no status, and the guard does not count it.
  expect(router.statusOf(ref("running"))).toBeUndefined();
  expect(router.crashCountOf(ref("running"))).toBe(0);
});

test("a restart request for a family that is not busy does nothing", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "ready");
  await router.createSession(ws, { title: "stopped" }, undefined);
  world.threads.add("stopped");
  await archive(world, "stopped");
  const spawnedBefore = world.spawned.length;
  const [ready] = world.processes();

  router.restart(ref("ready"));
  router.restart(ref("stopped"));
  await flush();
  expect(world.spawned).toHaveLength(spawnedBefore);
  expect(ready!.killed).toEqual([]);
  expect(world.markedNotRunning).toEqual([]);
  expect(ready!.methods().filter((m) => m === "appendThreadNote")).toEqual([]);
});

/** Uses the family (which starts its process if needed), then crashes that process. */
async function crashFamily(world: World, id: string): Promise<void> {
  await world.router.request(ref(id), "openSession", [ref(id)]);
  current(world).crash();
  await flush();
}

test("a user restart does not count toward the crash-loop guard", async () => {
  const world = new World();
  const router = world.makeRouter();
  await crashFamily(world, "a");
  await crashFamily(world, "a");
  expect(router.crashCountOf(ref("a"))).toBe(2);
  for (let index = 0; index < 3; index += 1) {
    await router.request(ref("a"), "openSession", [ref("a")]);
    current(world).answerPings = false;
    await elapse(world, HEARTBEAT_INTERVAL_MS + BUSY_AFTER_MS + HEARTBEAT_INTERVAL_MS);
    expect(router.statusOf(ref("a"))).toBe("busy");
    router.restart(ref("a"));
    await flush();
    expect(router.statusOf(ref("a"))).toBeUndefined();
  }
  // Two crashed processes, then one started by each of the three requests.
  expect(world.processes()).toHaveLength(5);
  expect(router.crashCountOf(ref("a"))).toBe(2);
});

test("a crashed workspace runtime restarts and its waiting requests are rejected", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.holdMethods.add("rs.getRuntimeSnapshot");
  const waiting = router.requestWorkspace("rs.getRuntimeSnapshot", [ws]);
  const rejected = expect(waiting).rejects.toMatchObject({ code: "RUNTIME_EXITED" });
  await flush();
  world.processes("workspace")[0]!.crash();
  await rejected;
  await flush();

  world.holdMethods.clear();
  // Nothing starts until the next request.
  expect(world.processes("workspace")).toHaveLength(1);
  await router.requestWorkspace("rs.getRuntimeSnapshot", [ws]);
  const workspaceProcesses = world.processes("workspace");
  expect(workspaceProcesses).toHaveLength(2);
  expect(workspaceProcesses[1]!.methods()).toEqual(["rs.getRuntimeSnapshot"]);
});

test("three crashes in a row with no completed turn refuse further starts until Restart", async () => {
  const world = new World();
  const router = world.makeRouter();
  await crashFamily(world, "a");
  await crashFamily(world, "a");
  expect(router.statusOf(ref("a"))).toBe("stoppedUnexpectedly");
  await crashFamily(world, "a");
  expect(world.processes()).toHaveLength(3);
  expect(router.statusOf(ref("a"))).toBe("crashLoop");
  await expect(router.request(ref("a"), "sendUserMessage", [])).rejects.toMatchObject({
    code: "RUNTIME_CRASH_LOOP",
  });
  expect(world.processes()).toHaveLength(3);

  router.restart(ref("a"));
  await flush();
  expect(router.crashCountOf(ref("a"))).toBe(0);
  expect(world.processes()).toHaveLength(3);
  await router.request(ref("a"), "openSession", [ref("a")]);
  expect(world.processes()).toHaveLength(4);
  expect(router.statusOf(ref("a"))).toBeUndefined();
});

test("a completed turn resets the crash count", async () => {
  const world = new World();
  const router = world.makeRouter();
  router.subscribe(ref("a"), () => undefined);
  await crashFamily(world, "a");
  await crashFamily(world, "a");
  expect(router.crashCountOf(ref("a"))).toBe(2);
  await router.request(ref("a"), "openSession", [ref("a")]);
  current(world).emit({
    kind: "event",
    seq: 1,
    subscription: "w::a",
    event: { type: "runCompleted", sessionRef: ref("a"), timestamp: "t", snapshot: {} },
  });
  await flush();
  expect(router.crashCountOf(ref("a"))).toBe(0);
  current(world).crash();
  await flush();
  await crashFamily(world, "a");
  // A request after each of the four crashes started a new process.
  await router.request(ref("a"), "openSession", [ref("a")]);
  expect(world.processes()).toHaveLength(5);
  expect(router.statusOf(ref("a"))).toBeUndefined();
});

test("an exit main asked for is not a crash", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  world.running.add(keyOf("a"));
  world.queued.set(keyOf("a"), [{ id: "m1" }]);
  await archive(world, "a");
  expect(router.processes()).toEqual([]);
  expect(world.lost).toEqual([{ ids: ["a"], cause: "stop" }]);
  expect(world.markedNotRunning).toEqual([]);
  expect(world.movedQueues.size).toBe(0);
  expect(router.statusOf(ref("a"))).toBeUndefined();
  expect(router.crashCountOf(ref("a"))).toBe(0);
  // No note is waiting for the thread's next use.
  await router.request(ref("a"), "openSession", [ref("a")]);
  expect(world.processes()[1]!.methods()).toEqual(["openSession"]);

  // Quit asks the remaining processes to stop; a blocked one is killed when the budget ends.
  await open(world, "b");
  const blocked = world.processes()[2]!;
  blocked.answerShutdown = false;
  const quitting = router.shutdownAll(4_000);
  await flush();
  expect(blocked.killed).toEqual([]);
  world.clock.advance(4_000);
  await quitting;
  expect(blocked.killed).toEqual(["SIGKILL"]);
  expect(router.statusOf(ref("b"))).toBeUndefined();
  expect(router.crashCountOf(ref("b"))).toBe(0);
});

test("a request that arrives while a family stops waits for the stop and starts a new process", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  const [first] = world.processes();
  first!.answerShutdown = false;
  await archive(world, "a");
  expect(first!.messages.some((m) => m.kind === "shutdown")).toBe(true);

  // The thread is opened again before the stopping process has exited.
  const reopened = router.request(ref("a"), "openSession", [ref("a")]);
  await flush();
  expect(first!.methods().filter((m) => m === "openSession")).toHaveLength(1);
  first!.exit(0, null);
  await reopened;
  expect(world.processes()).toHaveLength(2);
  expect(world.processes()[1]!.methods()).toEqual(["openSession"]);
});

test("a view relay for a stopping process is refused and never starts another process", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  const [first] = world.processes();
  first!.answerShutdown = false;
  await archive(world, "a");
  const late = router.request(ref("a"), "views.close", [], { ifRunning: true });
  first!.exit(0, null);
  await expect(late).rejects.toMatchObject({ code: "RUNTIME_EXITED" });
  await flush();
  expect(world.processes()).toHaveLength(1);
  expect(first!.methods()).not.toContain("views.close");
});

test("a request waiting for a process to start is rejected when that process exits", async () => {
  const world = new World();
  world.gated = true;
  const router = world.makeRouter();
  const waiting = router.requestWorkspace("rs.getRuntimeSnapshot", [ws]);
  await flush();
  world.processes("workspace")[0]!.crash();
  await expect(waiting).rejects.toMatchObject({ code: "RUNTIME_EXITED" });
});

test("a runtime with another protocol version fails the waiting request with both versions", async () => {
  const world = new World();
  world.protocolVersion = 2;
  const router = world.makeRouter();
  await expect(router.request(ref("a"), "openSession", [ref("a")])).rejects.toThrow(
    /version 2.*version 1/,
  );
  await flush();
  expect(world.processes()).toHaveLength(1);
  expect(router.crashCountOf(ref("a"))).toBe(0);
});

test("a workspace runtime that keeps crashing is not started again by a later request", async () => {
  const world = new World();
  const router = world.makeRouter();
  // Each request starts a process that crashes before it answers.
  world.holdMethods.add("rs.getRuntimeSnapshot");
  for (let index = 0; index < 3; index += 1) {
    const waiting = router.requestWorkspace("rs.getRuntimeSnapshot", [ws]);
    const rejected = expect(waiting).rejects.toMatchObject({ code: "RUNTIME_EXITED" });
    await flush();
    world.processes("workspace").at(-1)!.crash();
    await rejected;
    await flush();
  }
  await expect(router.requestWorkspace("rs.getRuntimeSnapshot", [ws])).rejects.toMatchObject({
    code: "RUNTIME_CRASH_LOOP",
  });
  expect(world.processes("workspace")).toHaveLength(3);
});

test("a change to main's settings reaches running processes without waiting for a request", async () => {
  const world = new World();
  let disabled: string[] = [];
  let flags: Record<string, string> = {};
  const router = world.makeRouter({
    runtimeConfig: () => ({ disabledBuiltins: disabled }),
    sessionFlags: () => flags,
  });
  await open(world, "a");
  const [first] = world.processes();
  const configs = () => first!.messages.filter((m) => m.kind === "config").map((m) => m.config);
  const before = configs().length;
  const requests = first!.requests.length;
  disabled = ["pi-gui-scheduled-tasks"];
  flags = { "parent-session": "p1" };
  router.configChanged();
  expect(first!.requests).toHaveLength(requests);
  expect(configs().slice(before)).toEqual([
    {
      disabledBuiltins: ["pi-gui-scheduled-tasks"],
      extensionFlagValues: { [keyOf("a")]: { "parent-session": "p1" } },
    },
  ]);
  // Nothing changed since: nothing more is sent.
  router.configChanged();
  expect(configs()).toHaveLength(before + 1);
});

test("a family asked to stop is asked once, while it closes its sessions", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  const [first] = world.processes();
  first!.answerShutdown = false;
  await archive(world, "a");
  await router.archived(ref("a"));
  await flush();
  expect(first!.messages.filter((m) => m.kind === "shutdown")).toHaveLength(1);
});

// ---------------------------------------------------------------- child processes

/** A start time as `ps` would print it, `ms` after the fake clock's start. */
test("a process whose first thread failed to start is asked to stop and still ended at quit", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.failMethods.add("createSession");
  await expect(router.createSession(ws, { title: "new" }, undefined)).rejects.toThrow(
    "createSession failed",
  );
  await flush();
  const [failed] = world.processes();
  expect(failed!.messages.filter((m) => m.kind === "shutdown")).toHaveLength(1);
  expect(failed!.exited).toBe(true);

  // It stays alive: quit waits for it, and it is killed when its stop's budget ends.
  const stubborn = new World();
  const stubbornRouter = stubborn.makeRouter();
  stubborn.failMethods.add("createSession");
  stubborn.onRequest = (process) => {
    process.answerShutdown = false;
  };
  await expect(stubbornRouter.createSession(ws, { title: "new" }, undefined)).rejects.toThrow(
    "createSession failed",
  );
  const [alive] = stubborn.processes();
  const quitting = stubbornRouter.shutdownAll(STOP_BUDGET_MS);
  await flush();
  expect(alive!.killed).toEqual([]);
  stubborn.clock.advance(STOP_BUDGET_MS);
  await quitting;
  expect(alive!.killed).toEqual(["SIGKILL"]);
});

const startedAt = (ms: number) => new Date(ms).toString();

test("a process group whose leader exited is ended when its family crashes", async () => {
  const world = new World();
  world.makeRouter();
  await open(world, "a");
  const [first] = world.processes();
  // A shell command left `sleep 300 &` behind: the shell (leader 700) exited, sleep is still
  // in its group.
  world.call(first!, "runtime.childStarted", [700]);
  world.table = [{ pid: 701, pgid: 700, startTime: startedAt(0) }];
  await flush();
  first!.crash();
  await flush();
  expect(world.signals).toEqual([700]);
});

test("a process group id that now names a later process is not ended", async () => {
  const world = new World();
  world.makeRouter();
  await open(world, "a");
  const [first] = world.processes();
  world.call(first!, "runtime.childStarted", [700]);
  await flush();
  // The group ended and an unrelated process started later with pid 700, as its own group.
  world.clock.advance(5_000);
  world.table = [{ pid: 700, pgid: 700, startTime: startedAt(5_000) }];
  first!.crash();
  await flush();
  expect(world.signals).toEqual([]);
});

// ---------------------------------------------------------------- recovery across restarts
