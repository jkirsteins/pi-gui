import {
  RuntimeClient,
  RuntimeExitedError,
  sessionKeyOf,
  type HostHandler,
  type RuntimeConfigUpdate,
  type RuntimeProcessHandle,
} from "@pi-gui/pi-sdk-driver/process";
import type {
  CreateSessionOptions,
  ExtensionFlagValues,
  SessionDriverEvent,
  SessionQueuedMessage,
  SessionRef,
  WorkspaceRef,
} from "@pi-gui/session-driver";

import type { RuntimeStatus } from "../../contracts/desktop-state";
import {
  inspectProcesses as inspectSystemProcesses,
  signalProcess,
  type ProcessInfo,
  type SignalTarget,
} from "./process-inspection";

export type { RuntimeStatus };
type FamilyState = "stopped" | "starting" | "ready" | "busy" | "restarting" | "crashLoop";

export const HEARTBEAT_INTERVAL_MS = 500;
export const BUSY_AFTER_MS = 1_000;
export const CRASH_LIMIT = 3;
export const INTERRUPTED_NOTE = {
  customType: "pi-gui:runtime-interrupted",
  text: "Interrupted: the pi runtime stopped unexpectedly",
} as const;

export interface RouterClock {
  now(): number;
  setTimeout(handler: () => void, ms: number): unknown;
  clearTimeout(timer: unknown): void;
}

export const systemClock: RouterClock = {
  now: () => Date.now(),
  setTimeout: (handler, ms) => setTimeout(handler, ms),
  clearTimeout: (timer) => clearTimeout(timer as NodeJS.Timeout),
};

/** What the router needs to know about threads, which main's store owns. */
export interface RouterThreads {
  /** Shown in a window, running, has queued messages, or waits on a question or dialog. */
  isInUse(ref: SessionRef): boolean;
  isRunning(ref: SessionRef): boolean;
  queuedMessages(ref: SessionRef): readonly SessionQueuedMessage[];
  closeQuestions(refs: readonly SessionRef[]): void;
  markNotRunning(ref: SessionRef): void;
}

export interface RuntimeRouterOptions {
  spawn(spec: {
    readonly kind: "family" | "workspace";
    readonly label: string;
  }): RuntimeProcessHandle;
  readonly clock?: RouterClock;
  readonly hostHandlers: Readonly<Record<string, HostHandler>>;
  runtimeConfig(): RuntimeConfigUpdate;
  sessionFlags(ref: SessionRef): ExtensionFlagValues | undefined;
  /** The saved orchestration link: the thread that started `ref`, if any. */
  parentOf(ref: SessionRef): SessionRef | undefined;
  readonly threads: RouterThreads;
  onEvent(event: SessionDriverEvent, subscription: string): Promise<void>;
  onStatusChanged(): void;
  /** A family's process is gone, with the threads it held open. */
  onProcessLost?(refs: readonly SessionRef[], expected: boolean): void;
  readonly idleGraceMs: number;
  readonly crashLimit?: number;
  /** Lists the processes on the machine, to check a child's identity before ending it. */
  inspectProcesses?(): Promise<ProcessInfo[]>;
  /** Ends a process or a process group. */
  signal?(target: SignalTarget): void;
  log?(message: string, error?: unknown): void;
}

interface Instance {
  readonly client: RuntimeClient;
  readonly handle: RuntimeProcessHandle;
  readonly opened: Map<string, SessionRef>;
  readonly watched: Set<string>;
  lastConfig: string | undefined;
  readonly lastFlags: Map<string, string>;
  expected: boolean;
  endedByUser: boolean;
  ready: boolean;
  heartbeat: unknown;
  outstandingPing: { n: number; sentAt: number } | undefined;
  nextPing: number;
  /** Why the process never became usable (another protocol version); set before it exits. */
  startError: Error | undefined;
  /** Child processes the runtime started that may still run, by pid. */
  readonly children: Map<number, ChildRecord>;
  /** Resolves when the process has exited. */
  readonly exited: Promise<void>;
  markExited(): void;
}

/**
 * A child process a runtime started. A group (`detached`) stays recorded after its leader exits,
 * because processes it started in the background are still in it.
 */
interface ChildRecord {
  readonly pid: number;
  readonly group: boolean;
  /** As the system listed it when the child was reported; proves a pid was not reused. */
  startTime: string | undefined;
  leaderExited: boolean;
}

/** Above this many records, the next report prunes the records of processes that are gone. */
const CHILD_RECORDS_BEFORE_PRUNE = 64;

interface Held {
  opened: SessionRef[];
  watched: Set<string>;
  running: SessionRef[];
  /** Main's queued messages per thread when the process was lost, before anything replaced them. */
  queued: Map<string, readonly SessionQueuedMessage[]>;
  /** The threads that were in use when the process was lost; closing their questions must not drop them. */
  inUse: Set<string>;
}

interface Family {
  key: string;
  readonly kind: "family" | "workspace";
  readonly label: string;
  state: FamilyState;
  process: Instance | undefined;
  crashCount: number;
  readonly refs: Map<string, SessionRef>;
  inFlight: number;
  idleTimer: unknown;
  /** Resolved and replaced on every state change. */
  changed: Settled;
  /** The process a recovery is reopening the family's sessions in; requests wait for it. */
  recoveringInstance: Instance | undefined;
  /** Ending the children of the family's last process, if it had any; a new one starts after. */
  childrenEnding: Promise<void> | undefined;
  /** What the process held when the guard stopped restarts, for Restart. */
  crashed: Held | undefined;
  /** Carried across crashes that happen during recovery itself, until recovery completes. */
  held: Held | undefined;
}

interface Settled {
  readonly promise: Promise<void>;
  done: boolean;
  resolve(): void;
}

function deferred(): Settled {
  let resolveInner!: () => void;
  const promise = new Promise<void>((r) => {
    resolveInner = r;
  });
  const settled: Settled = {
    promise,
    done: false,
    resolve: () => {
      settled.done = true;
      resolveInner();
    },
  };
  return settled;
}

function exitSignal(): { exited: Promise<void>; markExited(): void } {
  let markExited!: () => void;
  const exited = new Promise<void>((resolve) => {
    markExited = resolve;
  });
  return { exited, markExited };
}

export class RuntimeCrashLoopError extends Error {
  readonly code = "RUNTIME_CRASH_LOOP";
  constructor() {
    super("The pi runtime keeps crashing");
    this.name = "RuntimeCrashLoopError";
  }
}

export interface RuntimeProcessInfo {
  readonly kind: "family" | "workspace";
  readonly family: string;
  readonly pid: number | undefined;
  readonly state: FamilyState;
  readonly sessionKeys: readonly string[];
  /** Child processes it started that may still run. */
  readonly children: number;
}

/** Routes requests to one runtime process per thread family, plus one workspace runtime. */
export class RuntimeRouter {
  private readonly clock: RouterClock;
  private readonly families = new Map<string, Family>();
  private readonly pendingLinks = new Map<string, SessionRef>();
  private readonly listeners = new Map<
    string,
    Set<(event: SessionDriverEvent) => void | Promise<void>>
  >();
  /** Where a thread lives before its family key is known: a thread being created, say. */
  private readonly homes = new Map<string, Family>();
  private workspace: Family | undefined;
  private nextTemporaryFamily = 1;
  private readonly crashLimit: number;
  private quitting = false;

  constructor(private readonly options: RuntimeRouterOptions) {
    this.clock = options.clock ?? systemClock;
    this.crashLimit = options.crashLimit ?? CRASH_LIMIT;
  }

  // ---------------------------------------------------------------- routing

  /** The key of the root thread whose family `ref` belongs to. */
  familyKeyOf(ref: SessionRef): string {
    let current = ref;
    const seen = new Set<string>();
    for (;;) {
      const key = sessionKeyOf(current);
      seen.add(key);
      const saved = this.options.parentOf(current);
      if (saved) this.pendingLinks.delete(key);
      const parent = saved ?? this.pendingLinks.get(key);
      if (!parent || seen.has(sessionKeyOf(parent))) return key;
      current = parent;
    }
  }

  private familyFor(ref: SessionRef): Family {
    const key = this.familyKeyOf(ref);
    let family = this.families.get(key) ?? this.homes.get(key);
    if (!family) {
      family = this.newFamily(key, "family", `family ${key}`);
      this.families.set(key, family);
    }
    family.refs.set(sessionKeyOf(ref), ref);
    return family;
  }

  private newFamily(key: string, kind: "family" | "workspace", label: string): Family {
    return {
      key,
      kind,
      label,
      state: "stopped",
      process: undefined,
      crashCount: 0,
      refs: new Map(),
      inFlight: 0,
      idleTimer: undefined,
      changed: deferred(),
      recoveringInstance: undefined,
      childrenEnding: undefined,
      crashed: undefined,
      held: undefined,
    };
  }

  // --------------------------------------------------------------- requests

  /** A request for one thread, run in its family's process (started on demand). */
  async request<T>(
    ref: SessionRef,
    method: string,
    params: readonly unknown[] = [],
    options?: { signal?: AbortSignal; ifRunning?: boolean },
  ): Promise<T> {
    const family = this.familyFor(ref);
    const result = await this.run<T>(family, ref, method, params, options);
    this.afterRequest(family, ref, method, params, result);
    return result;
  }

  /** A request no thread owns, run in the workspace runtime. */
  requestWorkspace<T>(
    method: string,
    params: readonly unknown[] = [],
    options?: { signal?: AbortSignal },
  ): Promise<T> {
    this.workspace ??= this.newFamily("workspace", "workspace", "workspace");
    return this.run<T>(this.workspace, undefined, method, params, options);
  }

  /** Creates a thread. A child is created in its parent's family; any other thread starts its own. */
  async createSession<T extends { ref: SessionRef }>(
    workspace: WorkspaceRef,
    options: CreateSessionOptions | undefined,
    context?: { readonly parent?: SessionRef },
  ): Promise<T> {
    if (context?.parent) {
      const family = this.familyFor(context.parent);
      const snapshot = await this.run<T>(family, context.parent, "createSession", [
        workspace,
        options,
      ]);
      this.pendingLinks.set(sessionKeyOf(snapshot.ref), context.parent);
      this.afterRequest(family, snapshot.ref, "createSession", [], snapshot);
      return snapshot;
    }
    const temporary = this.newFamily(`new:${this.nextTemporaryFamily++}`, "family", "new thread");
    this.families.set(temporary.key, temporary);
    try {
      const snapshot = await this.run<T>(temporary, undefined, "createSession", [
        workspace,
        options,
      ]);
      this.adopt(temporary, snapshot.ref);
      this.afterRequest(temporary, snapshot.ref, "createSession", [], snapshot);
      return snapshot;
    } catch (error) {
      this.usageChanged();
      throw error;
    }
  }

  /** Forks in the source's process, then hands the fork to a family of its own. */
  async forkSession<T extends { snapshot: { ref: SessionRef } }>(
    sourceRef: SessionRef,
    options: unknown,
  ): Promise<T> {
    const result = await this.request<T>(sourceRef, "forkSession", [sourceRef, options]);
    const forkRef = result.snapshot.ref;
    await this.request(sourceRef, "closeSession", [forkRef]).catch((error: unknown) =>
      this.options.log?.("closing a fork in its source's process failed", error),
    );
    const source = this.families.get(this.familyKeyOf(sourceRef));
    source?.refs.delete(sessionKeyOf(forkRef));
    source?.process?.opened.delete(sessionKeyOf(forkRef));
    this.homes.delete(sessionKeyOf(forkRef));
    return result;
  }

  private adopt(temporary: Family, ref: SessionRef): void {
    this.families.delete(temporary.key);
    this.homes.delete(sessionKeyOf(ref));
    temporary.key = sessionKeyOf(ref);
    this.families.set(temporary.key, temporary);
    temporary.refs.set(sessionKeyOf(ref), ref);
  }

  private afterRequest(
    family: Family,
    ref: SessionRef,
    method: string,
    _params: readonly unknown[],
    _result: unknown,
  ): void {
    const instance = family.process;
    if (!instance) return;
    if (method === "openSession" || method === "createSession") {
      const key = sessionKeyOf(ref);
      instance.opened.set(key, ref);
      family.refs.set(key, ref);
      if (this.listeners.has(key)) this.watch(instance, ref).catch(() => undefined);
    }
  }

  private async run<T>(
    family: Family,
    ref: SessionRef | undefined,
    method: string,
    params: readonly unknown[],
    options?: { signal?: AbortSignal; ifRunning?: boolean },
  ): Promise<T> {
    family.inFlight += 1;
    this.cancelIdle(family);
    try {
      // A relay to a process that already runs (extension views): never start or wait for one.
      const instance = options?.ifRunning
        ? this.runningProcess(family)
        : await this.ensureProcess(family);
      this.pushConfig(instance, ref);
      const result = await instance.client.request<T>(method, params, options);
      if (family.kind === "workspace") family.crashCount = 0;
      return result;
    } finally {
      family.inFlight -= 1;
      this.usageChanged();
    }
  }

  private runningProcess(family: Family): Instance {
    const instance = family.process;
    if (!instance?.ready || instance.expected || instance.client.exited) {
      throw new RuntimeExitedError("The pi runtime is not running");
    }
    return instance;
  }

  private async ensureProcess(family: Family): Promise<Instance> {
    for (;;) {
      if (this.quitting) throw new RuntimeExitedError("pi-gui is quitting");
      if (family.state === "crashLoop") throw new RuntimeCrashLoopError();
      if (family.state === "stopped") {
        // A recovery whose new process could not start (another protocol version) resumes.
        if (family.held) {
          this.recover(family, family.held, "resume").catch((error: unknown) =>
            this.options.log?.("recovery failed", error),
          );
        } else {
          this.startProcess(family, "starting");
        }
      }
      const current = family.process;
      if (!current) {
        await family.changed.promise;
        continue;
      }
      // A process main asked to stop takes no new work: wait for it to exit, then start anew.
      if (current.expected && !current.startError) {
        await current.exited;
        continue;
      }
      if (
        current.ready &&
        family.recoveringInstance !== current &&
        (family.state === "ready" || family.state === "busy")
      ) {
        return current;
      }
      // Starting, or reopening sessions after a crash. If this process exits first, the request
      // fails: it never silently moves on to whatever process comes next.
      const exitedFirst = await Promise.race([
        current.exited.then(() => true),
        family.changed.promise.then(() => false),
      ]);
      if (!exitedFirst) continue;
      if (current.startError) throw current.startError;
      if (current.expected) continue;
      throw new RuntimeExitedError();
    }
  }

  private pushConfig(
    instance: Instance,
    refs: SessionRef | readonly SessionRef[] | undefined,
  ): void {
    const config = this.options.runtimeConfig();
    const signature = JSON.stringify(config);
    const update: RuntimeConfigUpdate = {};
    if (signature !== instance.lastConfig) {
      instance.lastConfig = signature;
      if (config.disabledBuiltins) update.disabledBuiltins = config.disabledBuiltins;
      if (config.bundledMcpServers) update.bundledMcpServers = config.bundledMcpServers;
    }
    const flagRefs = refs === undefined ? [] : "sessionId" in refs ? [refs] : refs;
    for (const ref of flagRefs) {
      const key = sessionKeyOf(ref);
      const flags = this.options.sessionFlags(ref) ?? {};
      const flagSignature = JSON.stringify(flags);
      if (instance.lastFlags.get(key) !== flagSignature) {
        instance.lastFlags.set(key, flagSignature);
        update.extensionFlagValues = { ...update.extensionFlagValues, [key]: flags };
      }
    }
    if (Object.keys(update).length > 0) instance.client.sendConfig(update);
  }

  // ------------------------------------------------------------------ watch

  /** Delivers a thread's events to `listener`; works before and after the thread is open. */
  subscribe(
    ref: SessionRef,
    listener: (event: SessionDriverEvent) => void | Promise<void>,
  ): () => void {
    const key = sessionKeyOf(ref);
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(listener);
    const family = this.families.get(this.familyKeyOf(ref));
    const instance = family?.process;
    if (instance?.opened.has(key)) this.watch(instance, ref).catch(() => undefined);
    return () => {
      set.delete(listener);
      if (set.size > 0) return;
      this.listeners.delete(key);
      const current = this.families.get(this.familyKeyOf(ref))?.process;
      if (current?.watched.delete(key) && !current.client.exited) {
        void current.client.request("unwatchSession", [ref]).catch(() => undefined);
      }
    };
  }

  private async watch(instance: Instance, ref: SessionRef): Promise<void> {
    const key = sessionKeyOf(ref);
    if (instance.watched.has(key)) return;
    instance.watched.add(key);
    try {
      await instance.client.request("watchSession", [ref]);
    } catch (error) {
      instance.watched.delete(key);
      if (!(error instanceof RuntimeExitedError)) {
        this.options.log?.(`watching ${key} failed`, error);
      }
    }
  }

  private async deliver(event: SessionDriverEvent, key: string): Promise<void> {
    for (const listener of [...(this.listeners.get(key) ?? [])]) {
      try {
        await listener(event);
      } catch (error) {
        this.options.log?.(`an event listener for ${key} failed`, error);
      }
    }
    await this.options.onEvent(event, key);
  }

  // -------------------------------------------------------------- lifecycle

  private startProcess(family: Family, reason: "starting" | "restarting"): Instance {
    const handle = this.options.spawn({ kind: family.kind, label: family.label });
    const instance: Instance = {
      client: undefined as unknown as RuntimeClient,
      handle,
      opened: new Map(),
      watched: new Set(),
      lastConfig: undefined,
      lastFlags: new Map(),
      expected: false,
      endedByUser: false,
      ready: false,
      heartbeat: undefined,
      outstandingPing: undefined,
      nextPing: 1,
      startError: undefined,
      children: new Map(),
      ...exitSignal(),
    };
    (instance as { client: RuntimeClient }).client = new RuntimeClient({
      handle,
      hostHandlers: {
        ...this.options.hostHandlers,
        "runtime.childStarted": ([child]) => {
          const { pid, group } = child as { pid: number; group: boolean };
          this.recordChild(instance, pid, group);
        },
        "runtime.childExited": ([pid]) => {
          const record = instance.children.get(pid as number);
          if (!record) return;
          // A group keeps its record: its background processes are still in it.
          if (record.group) record.leaderExited = true;
          else instance.children.delete(record.pid);
        },
      },
      onEvent: async (event, subscription) => {
        if (event.type === "runCompleted") family.crashCount = 0;
        await this.deliver(event, subscription);
      },
      onPong: (n) => this.handlePong(family, instance, n),
      onHostCall: (method, params) => {
        if (method !== "views.changed") return;
        const target = (params[0] as { target?: SessionRef } | undefined)?.target;
        // A session the runtime started itself (a thread being created, or an extension's
        // newSession or fork in place) lives where it was published. A fork made through
        // forkSession is handed to its own family afterwards.
        if (target) this.homes.set(sessionKeyOf(target), family);
      },
      onExit: () => this.handleExit(family, instance),
      onError: (error) => this.options.log?.("a runtime call failed", error),
    });
    family.process = instance;
    // Requests waiting for a process wake up for this one, even when the state stays the same.
    if (family.state === reason) this.signalChange(family);
    else this.setState(family, reason);
    instance.client.ready.then(
      () => {
        if (family.process !== instance) return;
        instance.ready = true;
        const config = this.options.runtimeConfig();
        instance.lastConfig = JSON.stringify(config);
        instance.client.sendConfig({
          ...(config.disabledBuiltins ? { disabledBuiltins: config.disabledBuiltins } : {}),
          ...(config.bundledMcpServers ? { bundledMcpServers: config.bundledMcpServers } : {}),
        });
        this.scheduleHeartbeat(family, instance);
        if (reason === "starting") this.setState(family, "ready");
        else this.signalChange(family);
      },
      (error: unknown) => {
        // Another protocol version: the process can never work. It is not a crash; the requests
        // waiting for it fail with this error, and the next request tries a new process.
        if (error instanceof RuntimeExitedError) return;
        instance.startError = error instanceof Error ? error : new Error(String(error));
        instance.expected = true;
      },
    );
    return instance;
  }

  private signalChange(family: Family): void {
    const previous = family.changed;
    family.changed = deferred();
    previous.resolve();
  }

  private setState(family: Family, state: FamilyState): void {
    if (family.state === state) return;
    family.state = state;
    this.signalChange(family);
    this.options.onStatusChanged();
    if (state === "ready") this.evaluateIdle(family);
  }

  private scheduleHeartbeat(family: Family, instance: Instance): void {
    instance.heartbeat = this.clock.setTimeout(() => {
      if (family.process !== instance) return;
      const outstanding = instance.outstandingPing;
      if (outstanding) {
        if (
          this.clock.now() - outstanding.sentAt > BUSY_AFTER_MS &&
          (family.state === "ready" || family.state === "restarting")
        ) {
          this.setState(family, "busy");
        }
      } else {
        const n = instance.nextPing++;
        instance.outstandingPing = { n, sentAt: this.clock.now() };
        instance.client.ping(n);
      }
      this.scheduleHeartbeat(family, instance);
    }, HEARTBEAT_INTERVAL_MS);
  }

  private handlePong(family: Family, instance: Instance, n: number): void {
    if (instance.outstandingPing?.n !== n) return;
    instance.outstandingPing = undefined;
    if (family.process === instance && family.state === "busy") {
      this.setState(family, family.recoveringInstance === instance ? "restarting" : "ready");
    }
  }

  private stopHeartbeat(instance: Instance): void {
    if (instance.heartbeat !== undefined) this.clock.clearTimeout(instance.heartbeat);
    instance.heartbeat = undefined;
  }

  private handleExit(family: Family, instance: Instance): void {
    instance.markExited();
    this.stopHeartbeat(instance);
    // Whatever its commands started ends with it, whatever the reason it stopped. A new process
    // for the family starts only after this, so nothing of the old one still acts.
    const records = [...instance.children.values()];
    instance.children.clear();
    const ending = records.length > 0 ? this.endChildren(records) : undefined;
    if (family.recoveringInstance === instance) family.recoveringInstance = undefined;
    if (family.process !== instance) return;
    family.childrenEnding = ending;
    family.process = undefined;
    this.options.onProcessLost?.([...instance.opened.values()], instance.expected);
    // Expected exits include a new process with another protocol version: a recovery that was
    // in progress keeps what it holds and resumes with the next request.
    if (instance.expected) {
      this.setState(family, "stopped");
      return;
    }
    const previous = family.held;
    const opened = new Map<string, SessionRef>();
    for (const ref of previous?.opened ?? []) opened.set(sessionKeyOf(ref), ref);
    for (const [key, ref] of instance.opened) opened.set(key, ref);
    // Read main's queues now: the new process's first snapshots report empty queues. A thread
    // the last recovery already reopened and watched reports its queue from that process.
    const queued = new Map(previous?.queued ?? []);
    const inUse = new Set(previous?.inUse ?? []);
    for (const [key, ref] of opened) {
      if (!queued.has(key)) queued.set(key, [...this.options.threads.queuedMessages(ref)]);
      if (this.options.threads.isInUse(ref)) inUse.add(key);
    }
    this.recover(
      family,
      {
        opened: [...opened.values()],
        watched: new Set([...(previous?.watched ?? []), ...instance.watched]),
        running: previous?.running ?? [],
        queued,
        inUse,
      },
      instance.endedByUser ? "user" : "crash",
    ).catch((error: unknown) => this.options.log?.("recovery failed", error));
  }

  private inspect(): Promise<ProcessInfo[]> {
    return (this.options.inspectProcesses ?? inspectSystemProcesses)();
  }

  private signal(target: SignalTarget): void {
    try {
      (this.options.signal ?? signalProcess)(target);
    } catch (error) {
      this.options.log?.("ending a runtime's child process failed", error);
    }
  }

  private recordChild(instance: Instance, pid: number, group: boolean): void {
    const record: ChildRecord = { pid, group, startTime: undefined, leaderExited: false };
    instance.children.set(pid, record);
    const pruning = instance.children.size > CHILD_RECORDS_BEFORE_PRUNE;
    this.inspect()
      .then((list) => {
        const self = list.find((entry) => entry.pid === pid);
        if (self) record.startTime = self.startTime;
        else if (group) record.leaderExited = true;
        else if (instance.children.get(pid) === record) instance.children.delete(pid);
        if (pruning) this.pruneChildren(instance, list);
      })
      .catch((error: unknown) => this.options.log?.("listing processes failed", error));
  }

  /** Drops records of groups with no member left and of single processes that are gone. */
  private pruneChildren(instance: Instance, list: readonly ProcessInfo[]): void {
    for (const [pid, record] of instance.children) {
      const alive = record.group
        ? list.some((entry) => entry.pgid === pid)
        : list.some((entry) => entry.pid === pid);
      if (!alive) instance.children.delete(pid);
    }
  }

  /**
   * Ends recorded children, from one list of the system's processes. A pid can be reused once
   * its process is gone, so a process is ended only if it is provably the one recorded.
   */
  private async endChildren(records: readonly ChildRecord[]): Promise<void> {
    if (records.length === 0) return;
    let list: ProcessInfo[];
    try {
      list = await this.inspect();
    } catch (error) {
      this.options.log?.("listing processes failed; leaving a runtime's children", error);
      return;
    }
    for (const record of records) {
      const self = list.find((entry) => entry.pid === record.pid);
      if (record.group) {
        if (self) {
          if (record.startTime !== undefined && self.startTime === record.startTime) {
            this.signal({ pgid: record.pid });
          } else {
            this.options.log?.(`not ending process group ${record.pid}: its pid was reused`);
          }
        } else if (list.some((entry) => entry.pgid === record.pid)) {
          // No process can take a pid that still names a process group: this is the group.
          this.signal({ pgid: record.pid });
        }
      } else if (self && record.startTime !== undefined && self.startTime === record.startTime) {
        this.signal({ pid: record.pid });
      }
    }
  }

  // -------------------------------------------------------------- recovery

  private async recover(
    family: Family,
    held: Held,
    kind: "crash" | "user" | "manual" | "resume",
  ): Promise<void> {
    const refs = held.opened;
    if (family.kind === "family" && kind !== "resume") {
      this.options.threads.closeQuestions(refs);
      const newlyStopped = refs.filter(
        (ref) =>
          this.options.threads.isRunning(ref) &&
          !held.running.some((entry) => sessionKeyOf(entry) === sessionKeyOf(ref)),
      );
      for (const ref of newlyStopped) this.options.threads.markNotRunning(ref);
      held.running = [...held.running, ...newlyStopped];
    }
    if (kind === "crash") {
      family.crashCount += 1;
      if (family.crashCount >= this.crashLimit) {
        family.crashed = held;
        family.held = undefined;
        family.recoveringInstance = undefined;
        this.setState(family, "crashLoop");
        return;
      }
    } else if (kind === "manual") {
      family.crashCount = 0;
      family.crashed = undefined;
    }
    family.held = held;
    this.setState(family, "restarting");
    // Nothing the old process started may still act when the new one reports the interruption.
    const ending = family.childrenEnding;
    if (ending) {
      await ending;
      if (family.held !== held || this.processOf(family)) return;
    }
    const instance = this.startProcess(family, "restarting");
    family.recoveringInstance = instance;
    try {
      await instance.client.ready;
      const queuedOf = (ref: SessionRef) => held.queued.get(sessionKeyOf(ref)) ?? [];
      const inUse = refs.filter(
        (ref) =>
          held.inUse.has(sessionKeyOf(ref)) ||
          this.options.threads.isInUse(ref) ||
          queuedOf(ref).length > 0 ||
          held.running.some((entry) => sessionKeyOf(entry) === sessionKeyOf(ref)),
      );
      for (const ref of inUse) {
        if (!this.isCurrent(family, instance)) return;
        const key = sessionKeyOf(ref);
        try {
          this.pushConfig(instance, ref);
          await instance.client.request("openSession", [ref]);
          instance.opened.set(key, ref);
          // The queue goes back before the watch, so main never sees it empty.
          const queued = queuedOf(ref);
          if (queued.length > 0) {
            await instance.client
              .request("replaceQueuedMessages", [ref, queued])
              .catch((error: unknown) => {
                if (error instanceof RuntimeExitedError) throw error;
                this.options.log?.("re-applying queued messages failed", error);
              });
          }
          // A re-applied queue is watched even with no listener, so main's queue comes from this
          // process from now on, and a later crash never replays a message it started.
          if (queued.length > 0 || this.listeners.has(key) || held.watched.has(key)) {
            await this.watch(instance, ref);
          }
          if (!this.isCurrent(family, instance)) return;
          held.queued.delete(key);
        } catch (error) {
          if (error instanceof RuntimeExitedError) return;
          this.options.log?.(`reopening ${key} failed`, error);
        }
      }
      for (const ref of [...held.running]) {
        if (!this.isCurrent(family, instance)) return;
        await instance.client
          .request("appendThreadNote", [ref, INTERRUPTED_NOTE])
          .catch((error: unknown) => {
            if (error instanceof RuntimeExitedError) throw error;
            this.options.log?.("saving the interrupted note failed", error);
          });
        // Saved once: a later crash does not add it again.
        held.running = held.running.filter((entry) => sessionKeyOf(entry) !== sessionKeyOf(ref));
      }
    } catch (error) {
      if (!(error instanceof RuntimeExitedError)) this.options.log?.("recovery failed", error);
      return;
    }
    if (!this.isCurrent(family, instance)) return;
    family.held = undefined;
    family.recoveringInstance = undefined;
    if (family.state === "busy") this.signalChange(family);
    else this.setState(family, "ready");
  }

  private processOf(family: Family): Instance | undefined {
    return family.process;
  }

  private isCurrent(family: Family, instance: Instance): boolean {
    return family.process === instance;
  }

  // ----------------------------------------------------------- user actions

  /** Restart pi for a busy family, or Restart after the crash guard stopped restarts. */
  restart(ref: SessionRef): void {
    const family = this.families.get(this.familyKeyOf(ref));
    if (!family) return;
    if (family.state === "busy" && family.process) {
      family.process.endedByUser = true;
      family.process.client.kill("SIGKILL");
    } else if (family.state === "crashLoop" && family.crashed) {
      this.recover(family, family.crashed, "manual").catch((error: unknown) =>
        this.options.log?.("recovery failed", error),
      );
    }
  }

  // ------------------------------------------------------------------ idle

  /** Call when a thread's use may have changed: shown, running, queued, or a question. */
  usageChanged(): void {
    for (const family of this.families.values()) this.evaluateIdle(family);
  }

  private familyInUse(family: Family): boolean {
    if (family.inFlight > 0) return true;
    for (const ref of family.refs.values()) {
      if (this.options.threads.isInUse(ref)) return true;
    }
    return false;
  }

  private cancelIdle(family: Family): void {
    if (family.idleTimer === undefined) return;
    this.clock.clearTimeout(family.idleTimer);
    family.idleTimer = undefined;
  }

  private evaluateIdle(family: Family): void {
    if (family.kind === "workspace") return;
    // Already asked to stop: it is closing its sessions and must not be asked again.
    if (family.process?.expected) return;
    if (!family.process || (family.state !== "ready" && family.state !== "busy")) {
      this.cancelIdle(family);
      return;
    }
    if (this.familyInUse(family)) {
      this.cancelIdle(family);
      return;
    }
    if (family.idleTimer !== undefined) return;
    family.idleTimer = this.clock.setTimeout(() => {
      family.idleTimer = undefined;
      if (this.familyInUse(family) || !family.process) return;
      this.stopFamily(family);
    }, this.options.idleGraceMs);
  }

  private stopFamily(family: Family): void {
    const instance = family.process;
    if (!instance || instance.expected) return;
    instance.expected = true;
    instance.client.shutdown();
  }

  /** Quit: asks every process to stop, and kills the ones still alive when `budgetMs` has passed. */
  async shutdownAll(budgetMs: number): Promise<void> {
    this.quitting = true;
    const families = [...this.families.values(), ...(this.workspace ? [this.workspace] : [])];
    const instances = families
      .map((family) => family.process)
      .filter((instance): instance is Instance => instance !== undefined);
    if (instances.length > 0) await this.stopAll(instances, budgetMs);
    // Every family's children end with the app, also those of a process that stopped earlier.
    await Promise.all(families.map((family) => family.childrenEnding));
  }

  private async stopAll(instances: readonly Instance[], budgetMs: number): Promise<void> {
    await new Promise<void>((resolve) => {
      let remaining = instances.length;
      const timer = this.clock.setTimeout(() => {
        for (const instance of instances) instance.client.kill("SIGKILL");
      }, budgetMs);
      for (const instance of instances) {
        instance.expected = true;
        instance.client.shutdown();
        instance.handle.onExit(() => {
          remaining -= 1;
          if (remaining === 0) {
            this.clock.clearTimeout(timer);
            resolve();
          }
        });
        if (instance.client.exited) {
          remaining -= 1;
        }
      }
      if (remaining === 0) {
        this.clock.clearTimeout(timer);
        resolve();
      }
    });
  }

  // ----------------------------------------------------------------- status

  statusOf(ref: SessionRef): RuntimeStatus | undefined {
    const family = this.families.get(this.familyKeyOf(ref));
    switch (family?.state) {
      case "starting":
      case "restarting":
      case "busy":
      case "crashLoop":
        return family.state;
      default:
        return undefined;
    }
  }

  /**
   * Main changed a value the runtimes cache (switched-off built-ins, bundled MCP servers, a
   * thread's extension flags): pushes it to every running process now, so an extension that
   * reloads or switches session on its own reads the current value.
   */
  configChanged(): void {
    for (const family of [...this.families.values(), ...(this.workspace ? [this.workspace] : [])]) {
      const instance = family.process;
      if (!instance?.ready || instance.expected || instance.client.exited) continue;
      this.pushConfig(instance, [...instance.opened.values()]);
    }
  }

  private sharedMcpLostGeneration = 0;

  /** Main's MCP hub was lost: tells every running process, now and on its next start. */
  sharedMcpServersLost(): void {
    this.sharedMcpLostGeneration += 1;
    const update = { sharedMcpLostGeneration: this.sharedMcpLostGeneration };
    for (const family of [...this.families.values(), ...(this.workspace ? [this.workspace] : [])]) {
      if (family.process?.ready) family.process.client.sendConfig(update);
    }
  }

  /** Whether any family shows a status now. */
  hasStatus(): boolean {
    return [...this.families.values()].some(
      (family) =>
        family.state === "starting" ||
        family.state === "restarting" ||
        family.state === "busy" ||
        family.state === "crashLoop",
    );
  }

  /** What the app reports for tests and diagnostics. */
  processes(): RuntimeProcessInfo[] {
    const all = [...this.families.values(), ...(this.workspace ? [this.workspace] : [])];
    return all.flatMap((family) =>
      family.process
        ? [
            {
              kind: family.kind,
              family: family.key,
              pid: family.process.handle.pid,
              state: family.state,
              sessionKeys: [...family.process.opened.keys()],
              children: family.process.children.size,
            },
          ]
        : [],
    );
  }

  /** The threads of a workspace that some family process holds open. */
  openSessionsOf(workspaceId: string): SessionRef[] {
    return [...this.families.values()].flatMap((family) =>
      [...(family.process?.opened.values() ?? [])].filter((ref) => ref.workspaceId === workspaceId),
    );
  }

  crashCountOf(ref: SessionRef): number {
    return this.families.get(this.familyKeyOf(ref))?.crashCount ?? 0;
  }
}
