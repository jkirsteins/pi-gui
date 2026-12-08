import { expect, test } from "@playwright/test";
import type { RuntimeProcessHandle } from "@pi-gui/pi-sdk-driver/process";
import {
  BUSY_AFTER_MS,
  HEARTBEAT_INTERVAL_MS,
  INTERRUPTED_NOTE,
  RuntimeRouter,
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

type Message = { kind: string; [key: string]: unknown };

class FakeProcess implements RuntimeProcessHandle {
  readonly requests: { id: number; method: string; params: unknown[] }[] = [];
  readonly messages: Message[] = [];
  readonly killed: string[] = [];
  answerPings = true;
  answerShutdown = true;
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
    const message = raw as Message & {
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
      this.exit(0, null);
    } else if (message.kind === "request") {
      const request = { id: message.id!, method: message.method!, params: message.params! };
      this.requests.push(request);
      this.world.onRequest?.(this, request);
      const respond = (): void => {
        queueMicrotask(() =>
          this.deliver({
            kind: "response",
            id: request.id,
            ok: true,
            value: this.world.answer(request.method, request.params),
          }),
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
  readonly signals: ({ pid: number } | { pgid: number })[] = [];
  onRequest?: (process: FakeProcess, request: { method: string; params: unknown[] }) => void;
  private nextCallId = 1000;
  /** A call the runtime makes into main, as `process` sends it. */
  call(process: FakeProcess, method: string, params: unknown[]): void {
    process.emit({ kind: "call", id: this.nextCallId++, method, params, wantsResponse: false });
  }
  readonly spawned: { kind: string; label: string; process: FakeProcess }[] = [];
  readonly holdMethods = new Set<string>();
  gated = false;
  nextPid = 100;
  readonly links = new Map<string, string>();
  readonly inUse = new Set<string>();
  readonly running = new Set<string>();
  readonly queued = new Map<string, { id: string }[]>();
  readonly closedQuestions: string[][] = [];
  readonly markedNotRunning: string[] = [];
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
        isInUse: (target) => {
          const key = `${target.workspaceId}::${target.sessionId}`;
          return this.inUse.has(key) || (this.questions.get(key)?.length ?? 0) > 0;
        },
        isRunning: (target) => this.running.has(`${target.workspaceId}::${target.sessionId}`),
        queuedMessages: (target) =>
          (this.queued.get(`${target.workspaceId}::${target.sessionId}`) ?? []) as never,
        closeQuestions: (refs) => {
          this.closedQuestions.push(refs.map((entry) => entry.sessionId));
          for (const entry of refs)
            this.questions.delete(`${entry.workspaceId}::${entry.sessionId}`);
        },
        markNotRunning: (target) => {
          this.running.delete(`${target.workspaceId}::${target.sessionId}`);
          this.markedNotRunning.push(target.sessionId);
        },
      },
      onEvent: async (event) => {
        this.events.push(event);
      },
      onStatusChanged: () => {
        this.statusChanges.push(this.spawned.length);
      },
      idleGraceMs: 60_000,
      inspectProcesses: async () => {
        this.inspections.push(this.table.length);
        return this.table.map((entry) => ({ ...entry }));
      },
      signal: (target) => {
        this.signals.push(target);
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
    world.inUse.add(keyOf(id));
    await world.router.request(ref(id), "openSession", [ref(id)]);
  }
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

test("a family process is kept while a thread is in use and stopped after the grace period", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  const process = world.processes()[0]!;
  const shutdowns = () => process.messages.filter((m) => m.kind === "shutdown").length;

  // Hidden but running.
  world.inUse.delete(keyOf("a"));
  world.running.add(keyOf("a"));
  world.inUse.add(keyOf("a"));
  router.usageChanged();
  world.clock.advance(3_600_000);
  expect(shutdowns()).toBe(0);

  // Running ends and queued messages remain.
  world.running.delete(keyOf("a"));
  world.queued.set(keyOf("a"), [{ id: "q" }]);
  router.usageChanged();
  world.clock.advance(3_600_000);
  expect(shutdowns()).toBe(0);

  // A question is pending.
  world.queued.delete(keyOf("a"));
  router.usageChanged();
  world.clock.advance(3_600_000);
  expect(shutdowns()).toBe(0);

  // A request from main is in flight.
  world.inUse.delete(keyOf("a"));
  world.holdMethods.add("slow");
  const slow = router.request(ref("a"), "slow", []);
  await flush();
  world.clock.advance(3_600_000);
  expect(shutdowns()).toBe(0);
  process.release();
  await slow;
  await flush();

  // None of it holds: stopped only after the grace period.
  world.clock.advance(59_999);
  expect(shutdowns()).toBe(0);
  world.clock.advance(2);
  expect(shutdowns()).toBe(1);
});

test("work for a thread of a stopped family starts the family's process", async () => {
  const world = new World();
  const router = world.makeRouter({ idleGraceMs: 0 });
  await router.createSession(ws, { title: "lead" }, undefined);
  await router.createSession(ws, { title: "child" }, { parent: ref("lead") });
  world.links.set(keyOf("child"), "lead");
  world.clock.advance(1);
  await flush();
  expect(router.processes()).toEqual([]);

  // A scheduled task fires for the lead.
  await router.request(ref("lead"), "sendUserMessage", [ref("lead"), { text: "tick" }]);
  expect(world.processes()).toHaveLength(2);
  expect(world.processes()[1]!.methods()).toEqual(["sendUserMessage"]);

  world.clock.advance(1);
  await flush();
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

  world.clock.advance(3_600_000);
  await flush();
  expect(workspaceProcess!.messages.some((m) => m.kind === "shutdown")).toBe(false);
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

test("a crash reopens the family's sessions and ends running turns as interrupted without re-running them", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("queued"), "running");
  world.links.set(keyOf("asking"), "running");
  const watching = router.subscribe(ref("running"), () => undefined);
  await open(world, "running", "queued", "asking", "other");
  await flush();
  world.running.add(keyOf("running"));
  world.queued.set(keyOf("queued"), [{ id: "m1" }]);
  // "asking" is in use only through the question it waits on.
  world.inUse.delete(keyOf("asking"));
  world.questions.set(keyOf("asking"), ["pick a color"]);
  const [first, other] = world.processes();
  world.holdMethods.add("sendUserMessage");
  const pending = router.request(ref("running"), "sendUserMessage", [
    ref("running"),
    { text: "go" },
  ]);
  const rejected = expect(pending).rejects.toMatchObject({ code: "RUNTIME_EXITED" });
  await flush();

  // The new process is held before it reports ready.
  world.gated = true;
  first!.crash();
  await rejected;
  await flush();

  // Pending requests rejected, the question closed, the running thread no longer running.
  expect(world.questions.has(keyOf("asking"))).toBe(false);
  expect(world.markedNotRunning).toEqual(["running"]);
  expect(world.processes()).toHaveLength(3);
  const second = world.processes()[2]!;
  // Until the new process is ready, every thread of the family shows restarting, nothing else.
  for (const id of ["running", "queued", "asking"]) {
    expect(router.statusOf(ref(id))).toBe("restarting");
  }
  expect(router.statusOf(ref("other"))).toBeUndefined();
  expect(second.methods()).toEqual([]);

  second.sendReady();
  await flush();
  expect(second.methods()).toEqual([
    "openSession",
    "watchSession",
    "openSession",
    "replaceQueuedMessages",
    "watchSession",
    "openSession",
    "appendThreadNote",
  ]);
  expect(second.requests.filter((r) => r.method === "openSession").map((r) => r.params)).toEqual([
    [ref("running")],
    [ref("queued")],
    [ref("asking")],
  ]);
  expect(second.requests.find((r) => r.method === "appendThreadNote")!.params).toEqual([
    ref("running"),
    INTERRUPTED_NOTE,
  ]);
  expect(second.requests.find((r) => r.method === "replaceQueuedMessages")!.params).toEqual([
    ref("queued"),
    [{ id: "m1" }],
  ]);
  // The interrupted turn's message is not sent again.
  expect(second.methods()).not.toContain("sendUserMessage");
  expect(router.statusOf(ref("running"))).toBeUndefined();
  expect(other!.requests.map((r) => r.method)).toEqual(["openSession"]);
  watching();
});

test("a restarting process shows restarting to the whole family until it is ready", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  world.gated = true;
  world.processes()[0]!.crash();
  await flush();
  expect(router.statusOf(ref("a"))).toBe("restarting");
  world.processes()[1]!.sendReady();
  await flush();
  expect(router.statusOf(ref("a"))).toBeUndefined();
});

test("a user restart kills only its family and recovers it like a crash", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("queued"), "running");
  await open(world, "running", "queued", "other");
  world.running.add(keyOf("running"));
  world.queued.set(keyOf("queued"), [{ id: "m1" }]);
  const [busyFamily, otherFamily] = world.processes();
  busyFamily!.answerPings = false;
  await elapse(world, HEARTBEAT_INTERVAL_MS + BUSY_AFTER_MS + HEARTBEAT_INTERVAL_MS);
  expect(router.statusOf(ref("running"))).toBe("busy");
  const otherRequests = otherFamily!.requests.length;

  // The new process is held before it reports ready.
  world.gated = true;
  router.restart(ref("queued"));
  await flush();

  expect(busyFamily!.killed).toEqual(["SIGKILL"]);
  expect(otherFamily!.killed).toEqual([]);
  expect(world.markedNotRunning).toEqual(["running"]);
  const replacement = world.processes()[2]!;
  expect(router.statusOf(ref("running"))).toBe("restarting");
  expect(router.statusOf(ref("queued"))).toBe("restarting");
  expect(router.statusOf(ref("other"))).toBeUndefined();
  expect(replacement.methods()).toEqual([]);

  replacement.sendReady();
  await flush();
  expect(otherFamily!.requests).toHaveLength(otherRequests);
  expect(replacement.methods()).toEqual([
    "openSession",
    "openSession",
    "replaceQueuedMessages",
    "watchSession",
    "appendThreadNote",
  ]);
  expect(replacement.methods()).not.toContain("sendUserMessage");
  expect(router.statusOf(ref("running"))).toBeUndefined();
  expect(router.crashCountOf(ref("running"))).toBe(0);
});

test("a restart request for a family that is not busy does nothing", async () => {
  const world = new World();
  const router = world.makeRouter({ idleGraceMs: 0 });
  await open(world, "ready");
  await router.createSession(ws, { title: "stopped" }, undefined);
  world.clock.advance(1);
  await flush();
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

async function crashFamily(world: World, id: string): Promise<void> {
  const current = world
    .processes()
    .filter((p) => !p.exited)
    .at(-1)!;
  current.crash();
  await flush();
  void id;
}

test("a user restart does not count toward the crash-loop guard", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  await crashFamily(world, "a");
  await crashFamily(world, "a");
  expect(router.crashCountOf(ref("a"))).toBe(2);
  for (let index = 0; index < 3; index += 1) {
    const current = world
      .processes()
      .filter((p) => !p.exited)
      .at(-1)!;
    current.answerPings = false;
    await elapse(world, HEARTBEAT_INTERVAL_MS + BUSY_AFTER_MS + HEARTBEAT_INTERVAL_MS);
    expect(router.statusOf(ref("a"))).toBe("busy");
    router.restart(ref("a"));
    await flush();
    expect(router.statusOf(ref("a"))).toBeUndefined();
  }
  expect(world.processes()).toHaveLength(6);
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
  await router.requestWorkspace("rs.getRuntimeSnapshot", [ws]);
  const workspaceProcesses = world.processes("workspace");
  expect(workspaceProcesses).toHaveLength(2);
  expect(workspaceProcesses[1]!.methods()).toEqual(["rs.getRuntimeSnapshot"]);
});

test("three crashes in a row with no completed turn stop automatic restarts", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  // The first and second crash are followed by a new process each.
  await crashFamily(world, "a");
  await crashFamily(world, "a");
  expect(world.processes()).toHaveLength(3);
  expect(router.statusOf(ref("a"))).toBeUndefined();
  // The third crash in a row starts no fourth process.
  await crashFamily(world, "a");
  expect(world.processes()).toHaveLength(3);
  expect(router.statusOf(ref("a"))).toBe("crashLoop");
  expect(router.processes()).toEqual([]);
  await expect(router.request(ref("a"), "sendUserMessage", [])).rejects.toMatchObject({
    code: "RUNTIME_CRASH_LOOP",
  });

  router.restart(ref("a"));
  await flush();
  expect(world.processes()).toHaveLength(4);
  expect(router.statusOf(ref("a"))).toBeUndefined();
  expect(router.crashCountOf(ref("a"))).toBe(0);
});

test("a completed turn resets the crash count", async () => {
  const world = new World();
  const router = world.makeRouter();
  await router.subscribe(ref("a"), () => undefined);
  await open(world, "a");
  await flush();
  await crashFamily(world, "a");
  await crashFamily(world, "a");
  expect(router.crashCountOf(ref("a"))).toBe(2);
  const current = world
    .processes()
    .filter((p) => !p.exited)
    .at(-1)!;
  current.emit({
    kind: "event",
    seq: 1,
    subscription: "w::a",
    event: { type: "runCompleted", sessionRef: ref("a"), timestamp: "t", snapshot: {} },
  });
  await flush();
  expect(router.crashCountOf(ref("a"))).toBe(0);
  await crashFamily(world, "a");
  await crashFamily(world, "a");
  expect(world.processes()).toHaveLength(5);
  expect(router.statusOf(ref("a"))).toBeUndefined();
});

test("an exit main asked for is not a crash", async () => {
  const world = new World();
  const router = world.makeRouter({ idleGraceMs: 0 });
  await open(world, "a");
  world.inUse.delete(keyOf("a"));
  world.running.add(keyOf("a"));
  world.running.delete(keyOf("a"));
  router.usageChanged();
  world.clock.advance(1);
  await flush();
  expect(router.processes()).toEqual([]);
  expect(world.processes()).toHaveLength(1);
  expect(world.markedNotRunning).toEqual([]);
  expect(router.crashCountOf(ref("a"))).toBe(0);

  // Quit asks the remaining process to stop; a blocked one is killed when the budget ends.
  await open(world, "b");
  const blocked = world.processes()[1]!;
  blocked.answerShutdown = false;
  const quitting = router.shutdownAll(4_000);
  await flush();
  expect(blocked.killed).toEqual([]);
  world.clock.advance(4_000);
  await quitting;
  expect(blocked.killed).toEqual(["SIGKILL"]);
  expect(world.processes()).toHaveLength(2);
  expect(router.crashCountOf(ref("b"))).toBe(0);
});

test("a request that arrives while a family stops waits for the stop and starts a new process", async () => {
  const world = new World();
  const router = world.makeRouter({ idleGraceMs: 0 });
  await open(world, "a");
  const [first] = world.processes();
  first!.answerShutdown = false;
  world.inUse.delete(keyOf("a"));
  router.usageChanged();
  world.clock.advance(1);
  await flush();
  expect(first!.messages.some((m) => m.kind === "shutdown")).toBe(true);

  // The thread is opened again before the stopping process has exited.
  world.inUse.add(keyOf("a"));
  const reopened = router.request(ref("a"), "openSession", [ref("a")]);
  await flush();
  expect(first!.methods().filter((m) => m === "openSession")).toHaveLength(1);
  first!.exit(0, null);
  await reopened;
  expect(world.processes()).toHaveLength(2);
  expect(world.processes()[1]!.methods()).toEqual(["openSession"]);
});

test("recovery re-applies the queue main held before the crash, after the new process reports an empty one", async () => {
  const world = new World();
  const router = world.makeRouter();
  router.subscribe(ref("a"), (event) => {
    if (event.type === "sessionUpdated") {
      world.queued.set(keyOf("a"), [...(event.snapshot.queuedMessages ?? [])] as never);
    }
  });
  await open(world, "a");
  await flush();
  world.queued.set(keyOf("a"), [{ id: "m1" }]);
  // A freshly opened session has no queue, and its watch says so first.
  world.onRequest = (process, request) => {
    if (request.method === "watchSession") {
      process.emit({
        kind: "event",
        seq: 1,
        subscription: keyOf("a"),
        event: {
          type: "sessionUpdated",
          sessionRef: ref("a"),
          timestamp: "t",
          snapshot: { queuedMessages: [] },
        },
      });
    }
  };
  world.processes()[0]!.crash();
  await flush();
  const replacement = world.processes()[1]!;
  const replaced = replacement.requests.find((r) => r.method === "replaceQueuedMessages");
  expect(replaced?.params).toEqual([ref("a"), [{ id: "m1" }]]);
  expect(replacement.methods().indexOf("replaceQueuedMessages")).toBeLessThan(
    replacement.methods().indexOf("watchSession"),
  );
});

test("an extension view published while a family recovers is activated in the new process", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  world.holdMethods.add("openSession");
  world.processes()[0]!.crash();
  await flush();
  expect(router.statusOf(ref("a"))).toBe("restarting");
  const replacement = world.processes()[1]!;
  await router.request(ref("a"), "views.activate", [], { ifRunning: true });
  expect(replacement.methods()).toContain("views.activate");
  replacement.release();
});

test("a view relay for a stopping process is refused and never starts another process", async () => {
  const world = new World();
  const router = world.makeRouter({ idleGraceMs: 0 });
  await open(world, "a");
  const [first] = world.processes();
  first!.answerShutdown = false;
  world.inUse.delete(keyOf("a"));
  router.usageChanged();
  world.clock.advance(1);
  await flush();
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
  await router.requestWorkspace("rs.getRuntimeSnapshot", [ws]);
  for (let index = 0; index < 3; index += 1) {
    world.processes("workspace").at(-1)!.crash();
    await flush();
  }
  await expect(router.requestWorkspace("rs.getRuntimeSnapshot", [ws])).rejects.toMatchObject({
    code: "RUNTIME_CRASH_LOOP",
  });
  expect(world.processes("workspace")).toHaveLength(3);
});

test("a new process that blocks while its sessions reopen shows busy and can be restarted", async () => {
  const world = new World();
  const router = world.makeRouter();
  await open(world, "a");
  world.holdMethods.add("openSession");
  world.processes()[0]!.crash();
  await flush();
  const replacement = world.processes()[1]!;
  replacement.answerPings = false;
  expect(router.statusOf(ref("a"))).toBe("restarting");
  await elapse(world, HEARTBEAT_INTERVAL_MS + BUSY_AFTER_MS + HEARTBEAT_INTERVAL_MS);
  expect(router.statusOf(ref("a"))).toBe("busy");
  world.holdMethods.clear();
  router.restart(ref("a"));
  await flush();
  expect(replacement.killed).toEqual(["SIGKILL"]);
  expect(world.processes()).toHaveLength(3);
  await flush();
  expect(router.statusOf(ref("a"))).toBeUndefined();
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
  const router = world.makeRouter({ idleGraceMs: 0 });
  await open(world, "a");
  const [first] = world.processes();
  first!.answerShutdown = false;
  world.inUse.delete(keyOf("a"));
  router.usageChanged();
  world.clock.advance(1);
  await flush();
  router.usageChanged();
  world.clock.advance(1);
  await flush();
  expect(first!.messages.filter((m) => m.kind === "shutdown")).toHaveLength(1);
});

// ---------------------------------------------------------------- child processes

/** A family whose process reported children, as `runtime.childStarted` and `childExited`. */
async function withChildren(world: World, router: RuntimeRouter) {
  await open(world, "a");
  const [first] = world.processes();
  const started = async (pid: number, group: boolean) => {
    world.call(first!, "runtime.childStarted", [{ pid, group }]);
    await flush();
  };
  const exited = async (pid: number) => {
    world.call(first!, "runtime.childExited", [pid]);
    await flush();
  };
  void router;
  return { first: first!, started, exited };
}

test("a process group whose leader exited is ended when its family stops or crashes", async () => {
  for (const how of ["stop", "crash"] as const) {
    const world = new World();
    const router = world.makeRouter({ idleGraceMs: 0 });
    // A shell command that left `sleep 300 &` behind: the shell (leader) exits, sleep stays.
    world.table = [{ pid: 700, pgid: 700, startTime: "t700" }];
    const { first, started, exited } = await withChildren(world, router);
    await started(700, true);
    world.table = [{ pid: 701, pgid: 700, startTime: "t701" }];
    await exited(700);
    if (how === "stop") {
      world.inUse.delete(keyOf("a"));
      router.usageChanged();
      world.clock.advance(1);
    } else {
      first.crash();
    }
    await flush();
    expect(world.signals, how).toEqual([{ pgid: 700 }]);
  }
});

test("a process group leader whose pid was reused is not signalled", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.table = [{ pid: 700, pgid: 700, startTime: "t700" }];
  const { first, started } = await withChildren(world, router);
  await started(700, true);
  // The group ended and an unrelated process got pid 700, as the leader of its own group.
  world.table = [{ pid: 700, pgid: 700, startTime: "other" }];
  first.crash();
  await flush();
  expect(world.signals).toEqual([]);
});

test("a process group with no member left is not signalled", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.table = [{ pid: 700, pgid: 700, startTime: "t700" }];
  const { first, started, exited } = await withChildren(world, router);
  await started(700, true);
  world.table = [];
  await exited(700);
  first.crash();
  await flush();
  expect(world.signals).toEqual([]);
});

test("a single child whose pid was reused is not signalled, and a live one is", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.table = [
    { pid: 800, pgid: 1, startTime: "t800" },
    { pid: 801, pgid: 1, startTime: "t801" },
  ];
  const { first, started } = await withChildren(world, router);
  await started(800, false);
  await started(801, false);
  world.table = [
    { pid: 800, pgid: 1, startTime: "reused" },
    { pid: 801, pgid: 1, startTime: "t801" },
  ];
  first.crash();
  await flush();
  expect(world.signals).toEqual([{ pid: 801 }]);
});

test("records of children that are gone are pruned once a family has many", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.table = Array.from({ length: 70 }, (_, index) => ({
    pid: 1000 + index,
    pgid: 1,
    startTime: `t${index}`,
  }));
  const { first, started } = await withChildren(world, router);
  for (let index = 0; index < 64; index += 1) await started(1000 + index, false);
  // All but one of them are gone, without their exit being reported.
  world.table = [{ pid: 1000, pgid: 1, startTime: "t0" }, ...world.table.slice(64)];
  const before = world.inspections.length;
  expect(router.processes()[0]!.children).toBe(64);
  await started(1064, false);
  expect(world.inspections.length).toBe(before + 1);
  expect(router.processes()[0]!.children).toBe(2);
  first.crash();
  await flush();
  // Only the live ones are left to end: the survivor and the newest.
  expect(world.signals).toEqual([{ pid: 1000 }, { pid: 1064 }]);
  expect(world.inspections.at(-1)).toBe(world.table.length);
});

// ---------------------------------------------------------------- recovery across restarts

test("a new process with another protocol version during recovery fails the waiting request, and the next request resumes the recovery", async () => {
  const world = new World();
  const router = world.makeRouter();
  router.subscribe(ref("a"), () => undefined);
  await open(world, "a");
  await flush();
  world.running.add(keyOf("a"));
  world.queued.set(keyOf("a"), [{ id: "m1" }]);
  world.gated = true;
  world.processes()[0]!.crash();
  await flush();
  const waiting = router.request(ref("a"), "getSessionTree", [ref("a")]);
  const failed = expect(waiting).rejects.toThrow(/version 2.*version 1/);
  await flush();
  world.protocolVersion = 2;
  world.processes()[1]!.sendReady();
  await failed;
  await flush();

  world.protocolVersion = 1;
  world.gated = false;
  await router.request(ref("a"), "getSessionTree", [ref("a")]);
  const third = world.processes()[2]!;
  expect(third.methods()).toEqual([
    "openSession",
    "replaceQueuedMessages",
    "watchSession",
    "appendThreadNote",
    "getSessionTree",
  ]);
  expect(third.requests.find((r) => r.method === "replaceQueuedMessages")!.params).toEqual([
    ref("a"),
    [{ id: "m1" }],
  ]);
  expect(router.statusOf(ref("a"))).toBeUndefined();
  expect(router.crashCountOf(ref("a"))).toBe(1);
});

/** A sessionUpdated event from `process` that reports `queued` as the thread's queue. */
function reportQueue(process: FakeProcess, id: string, queued: unknown[]): void {
  process.emit({
    kind: "event",
    seq: 1,
    subscription: keyOf(id),
    event: {
      type: "sessionUpdated",
      sessionRef: ref(id),
      timestamp: "t",
      snapshot: { status: "running", queuedMessages: queued },
    },
  });
}

test("a message the new process already started is not sent again after a second crash", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("b"), "a");
  router.subscribe(ref("a"), (event) => {
    if (event.type === "sessionUpdated") {
      world.queued.set(keyOf("a"), [...(event.snapshot.queuedMessages ?? [])] as never);
    }
  });
  await open(world, "a", "b");
  await flush();
  world.queued.set(keyOf("a"), [{ id: "q" }]);
  // In the second process, a's follow-up starts as soon as it is watched; b's reopen hangs.
  world.onRequest = (process, request) => {
    if (process === world.processes()[1] && request.method === "watchSession") {
      reportQueue(process, "a", []);
    }
  };
  world.holdWhen = (process, request) =>
    process === world.processes()[1] &&
    request.method === "openSession" &&
    (request.params[0] as { sessionId: string }).sessionId === "b";
  world.processes()[0]!.crash();
  await flush();
  expect(world.queued.get(keyOf("a"))).toEqual([]);
  world.processes()[1]!.crash();
  await flush();
  const replayed = world
    .processes()
    .flatMap((process) => process.requests.filter((r) => r.method === "replaceQueuedMessages"));
  expect(replayed).toHaveLength(1);
});

test("a queue not yet re-applied when a second crash hits is re-applied once", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("b"), "a");
  await open(world, "a", "b");
  world.queued.set(keyOf("a"), [{ id: "qa" }]);
  world.queued.set(keyOf("b"), [{ id: "qb" }]);
  world.holdWhen = (process, request) =>
    process === world.processes()[1] &&
    request.method === "openSession" &&
    (request.params[0] as { sessionId: string }).sessionId === "b";
  world.processes()[0]!.crash();
  await flush();
  world.processes()[1]!.crash();
  await flush();
  const forB = world
    .processes()
    .flatMap((process) =>
      process.requests.filter(
        (r) =>
          r.method === "replaceQueuedMessages" &&
          (r.params[0] as { sessionId: string }).sessionId === "b",
      ),
    );
  expect(forB.map((r) => r.params[1])).toEqual([[{ id: "qb" }]]);
  expect(router.statusOf(ref("a"))).toBeUndefined();
});

test("across two crashes the interrupted note is saved once per running thread", async () => {
  const world = new World();
  const router = world.makeRouter();
  world.links.set(keyOf("c"), "a");
  await open(world, "a", "c");
  world.running.add(keyOf("a"));
  world.running.add(keyOf("c"));
  const noteFor = (request: { method: string; params: unknown[] }) =>
    request.method === "appendThreadNote"
      ? (request.params[0] as { sessionId: string }).sessionId
      : undefined;
  // In the second process a's note is saved, then the process crashes before c's.
  world.holdWhen = (process, request) =>
    process === world.processes()[1] && noteFor(request) === "c";
  world.onRequest = (process, request) => {
    if (process === world.processes()[1] && noteFor(request) === "c") {
      setImmediate(() => process.crash());
    }
  };
  world.processes()[0]!.crash();
  await flush();
  await flush();
  expect(world.processes()).toHaveLength(3);
  const saved = world
    .processes()
    .flatMap((process) =>
      process.requests.filter((r) => noteFor(r) && !process.held.has(r.id)).map(noteFor),
    );
  expect(saved.sort()).toEqual(["a", "c"]);
  expect(router.statusOf(ref("a"))).toBeUndefined();
});
