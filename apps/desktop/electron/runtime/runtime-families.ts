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

import { section } from "../diagnostics/lag-probe-active";
import type { RuntimeStatus } from "../../contracts/desktop-state";
import {
  inspectProcesses as inspectSystemProcesses,
  signalProcessGroup,
  type ProcessInfo,
} from "./process-inspection";

export type { RuntimeStatus };
type FamilyState = "stopped" | "starting" | "ready" | "busy" | "crashed" | "crashLoop";

export const HEARTBEAT_INTERVAL_MS = 500;
export const BUSY_AFTER_MS = 1_000;
export const CRASH_LIMIT = 3;
/** How long a process asked to stop may take before main kills it. */
export const STOP_BUDGET_MS = 5_000;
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
  isRunning(ref: SessionRef): boolean;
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
  /**
   * A family's process is gone, with the threads it held open: stopped by main, crashed, or
   * killed by the user's Restart pi.
   */
  onProcessLost?(refs: readonly SessionRef[], cause: "stop" | "crash" | "user"): void;
  /** Whether a thread of the family with this root key is still unarchived. */
  hasUnarchivedThread?(familyKey: string): Promise<boolean>;
  readonly crashLimit?: number;
  /** Lists the processes on the machine, to check a child's identity before ending it. */
  inspectProcesses?(): Promise<ProcessInfo[]>;
  /** Ends a process or a process group. */
  signal?(pgid: number): void;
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
  /** Main killed it after it did not stop in time: its groups are ended as after a crash. */
  forced: boolean;
  endedByUser: boolean;
  ready: boolean;
  heartbeat: unknown;
  outstandingPing: { n: number; sentAt: number } | undefined;
  nextPing: number;
  /** Why the process never became usable (another protocol version); set before it exits. */
  startError: Error | undefined;
  /**
   * Process groups the runtime's commands started (pi's shell and MCP servers start each command
   * as a group), by group id, with main's clock when the start was reported. A group stays here
   * after its leader exits: processes it left in the background are still in it.
   */
  readonly childGroups: Map<number, number>;
  /** The interrupted note being saved in this process, by thread: every request waits for it. */
  readonly noteSaves: Map<string, Promise<void>>;
  /** The held thread messages being handed to this process, by thread: every request waits for it. */
  readonly heldHandOvers: Map<string, Promise<void>>;
  /** Resolves when the process has exited. */
  readonly exited: Promise<void>;
  markExited(): void;
}

interface Family {
  key: string;
  readonly kind: "family" | "workspace";
  readonly label: string;
  state: FamilyState;
  process: Instance | undefined;
  crashCount: number;
  readonly refs: Map<string, SessionRef>;
  /** Resolved and replaced on every state change. */
  changed: Settled;
  /** Ending the children of the family's lost process, if it had any; a new one starts after. */
  childrenEnding: Promise<void> | undefined;
  /** Threads that were running when the process was lost: each gets the note on next use. */
  readonly interrupted: Map<string, SessionRef>;
  /** Thread messages held for a thread's next run; they go to its next process before its first request. */
  readonly held: Map<string, { readonly ref: SessionRef; messages: SessionQueuedMessage[] }>;
  /** The process now starting replaces one that crashed or was restarted. */
  afterCrash: boolean;
  /** The last process exited unexpectedly (not by the user's Restart pi). */
  unexpected: boolean;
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
      changed: deferred(),
      childrenEnding: undefined,
      interrupted: new Map(),
      held: new Map(),
      afterCrash: false,
      unexpected: false,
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
      // A process that started is stopped, and stays listed so quit still waits for it.
      if (temporary.process) this.stopInstance(temporary.process, STOP_BUDGET_MS);
      else this.families.delete(temporary.key);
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
    // A relay to a process that already runs (extension views): never start or wait for one.
    const instance = options?.ifRunning
      ? this.runningProcess(family)
      : await this.ensureProcess(family);
    this.pushConfig(instance, ref);
    const key = ref ? sessionKeyOf(ref) : undefined;
    if (ref && key && family.interrupted.has(key)) await this.saveNote(family, instance, ref);
    if (ref && key && family.held.has(key)) await this.handOverHeld(family, instance, ref);
    const result = await instance.client.request<T>(method, params, options);
    if (family.kind === "workspace") family.crashCount = 0;
    return result;
  }

  /**
   * Saves the interrupted note before the thread's first request in this process; concurrent
   * requests share one save. The marker is cleared only once the note is saved, so a process that
   * exits first leaves it for the next one. Any other failure is logged and not retried.
   */
  private saveNote(family: Family, instance: Instance, ref: SessionRef): Promise<void> {
    const key = sessionKeyOf(ref);
    const pending = instance.noteSaves.get(key);
    if (pending) return pending;
    const save = instance.client.request("appendThreadNote", [ref, INTERRUPTED_NOTE]).then(
      () => {
        family.interrupted.delete(key);
      },
      (error: unknown) => {
        if (error instanceof RuntimeExitedError) throw error;
        this.options.log?.("saving the interrupted note failed", error);
        family.interrupted.delete(key);
      },
    );
    const settled = save.finally(() => instance.noteSaves.delete(key));
    instance.noteSaves.set(key, settled);
    return settled;
  }

  /**
   * Keeps thread messages for the thread's next run, which may start in a process that does not
   * exist yet. Nothing is started and nothing is sent.
   */
  holdThreadMessages(ref: SessionRef, messages: readonly SessionQueuedMessage[]): void {
    if (messages.length === 0) return;
    const family = this.familyFor(ref);
    const key = sessionKeyOf(ref);
    const entry = family.held.get(key);
    if (entry) entry.messages.push(...messages);
    else family.held.set(key, { ref, messages: [...messages] });
  }

  /**
   * Hands the thread's held messages to the process before the thread's first request in it;
   * concurrent requests share one hand-over. Only the messages handed over are dropped, and only
   * once the process confirmed them, so a process that exits first leaves them for the next one.
   * Any other failure is logged and the handed messages are dropped, as a failed note is.
   */
  private handOverHeld(family: Family, instance: Instance, ref: SessionRef): Promise<void> {
    const key = sessionKeyOf(ref);
    const pending = instance.heldHandOvers.get(key);
    if (pending) return pending;
    const entry = family.held.get(key);
    if (!entry) return Promise.resolve();
    const handed = [...entry.messages];
    const forget = () => {
      entry.messages = entry.messages.filter((message) => !handed.includes(message));
      if (entry.messages.length === 0) family.held.delete(key);
    };
    const handOver = instance.client
      .request("holdThreadMessagesForNextRun", [ref, handed])
      .then(forget, (error: unknown) => {
        if (error instanceof RuntimeExitedError) throw error;
        this.options.log?.("handing over held thread messages failed", error);
        forget();
      });
    const settled = handOver.finally(() => instance.heldHandOvers.delete(key));
    instance.heldHandOvers.set(key, settled);
    return settled;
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
      if (this.quitting) throw new RuntimeExitedError("The app is quitting");
      if (family.state === "crashLoop") throw new RuntimeCrashLoopError();
      if (!family.process && (family.state === "stopped" || family.state === "crashed")) {
        // Nothing the lost process started may still act when the new one starts.
        const ending = family.childrenEnding;
        if (ending) {
          await ending;
          if (family.childrenEnding === ending) family.childrenEnding = undefined;
          continue;
        }
        this.startProcess(family, family.state === "crashed");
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
      if (current.ready && (family.state === "ready" || family.state === "busy")) {
        return current;
      }
      // Starting. If this process exits first, the request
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
      if (config.providerApiKeys) update.providerApiKeys = config.providerApiKeys;
      if (config.claudeCodeReady !== undefined) update.claudeCodeReady = config.claudeCodeReady;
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

  private startProcess(family: Family, afterCrash: boolean): Instance {
    const handle = this.options.spawn({ kind: family.kind, label: family.label });
    const instance: Instance = {
      client: undefined as unknown as RuntimeClient,
      handle,
      opened: new Map(),
      watched: new Set(),
      lastConfig: undefined,
      lastFlags: new Map(),
      expected: false,
      forced: false,
      endedByUser: false,
      ready: false,
      heartbeat: undefined,
      outstandingPing: undefined,
      nextPing: 1,
      startError: undefined,
      childGroups: new Map(),
      noteSaves: new Map(),
      heldHandOvers: new Map(),
      ...exitSignal(),
    };
    (instance as { client: RuntimeClient }).client = new RuntimeClient({
      handle,
      hostHandlers: {
        ...this.options.hostHandlers,
        "runtime.childStarted": ([pgid]) => {
          instance.childGroups.set(pgid as number, this.clock.now());
        },
      },
      onEvent: (event, subscription) =>
        section(`runtime.receive:event:${event.type}`, async () => {
          if (event.type === "runCompleted") family.crashCount = 0;
          await this.deliver(event, subscription);
        }),
      onPong: (n) => this.handlePong(family, instance, n),
      onHostCall: (method, params) => {
        if (method !== "views.changed") return;
        const target = (params[0] as { target?: SessionRef } | undefined)?.target;
        // A session the runtime started itself (a thread being created, or an extension's
        // newSession or fork in place) lives where it was published. A fork made through
        // forkSession is handed to its own family afterwards.
        if (target) this.homes.set(sessionKeyOf(target), family);
      },
      onExit: (info) => this.handleExit(family, instance, info),
      onError: (error) => this.options.log?.("a runtime call failed", error),
    });
    family.process = instance;
    family.afterCrash = afterCrash;
    this.setState(family, "starting");
    instance.client.ready.then(
      () => {
        if (family.process !== instance) return;
        instance.ready = true;
        const config = this.options.runtimeConfig();
        instance.lastConfig = JSON.stringify(config);
        instance.client.sendConfig({
          ...(config.disabledBuiltins ? { disabledBuiltins: config.disabledBuiltins } : {}),
          ...(config.providerApiKeys ? { providerApiKeys: config.providerApiKeys } : {}),
          ...(config.claudeCodeReady !== undefined
            ? { claudeCodeReady: config.claudeCodeReady }
            : {}),
          ...(config.bundledMcpServers ? { bundledMcpServers: config.bundledMcpServers } : {}),
        });
        this.scheduleHeartbeat(family, instance);
        family.afterCrash = false;
        family.unexpected = false;
        this.setState(family, "ready");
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
  }

  private scheduleHeartbeat(family: Family, instance: Instance): void {
    instance.heartbeat = this.clock.setTimeout(() => {
      if (family.process !== instance) return;
      const outstanding = instance.outstandingPing;
      if (outstanding) {
        if (this.clock.now() - outstanding.sentAt > BUSY_AFTER_MS && family.state === "ready") {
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
      this.setState(family, "ready");
    }
  }

  private stopHeartbeat(instance: Instance): void {
    if (instance.heartbeat !== undefined) this.clock.clearTimeout(instance.heartbeat);
    instance.heartbeat = undefined;
  }

  private handleExit(
    family: Family,
    instance: Instance,
    info: { code: number | null; signal: string | null },
  ): void {
    instance.markExited();
    this.stopHeartbeat(instance);
    if (family.process !== instance) return;
    family.process = undefined;
    const refs = [...instance.opened.values()];
    // Only a runtime that exits with code 0 after a stop has ended its own groups. Otherwise
    // nobody did: end them here, and start a new process only after that.
    const lost = !instance.expected || instance.forced || info.code !== 0 || info.signal !== null;
    if (lost && instance.childGroups.size > 0) {
      family.childrenEnding = this.endChildGroups(new Map(instance.childGroups));
    }
    if (instance.expected) {
      this.options.onProcessLost?.(refs, "stop");
      this.setState(family, "stopped");
      return;
    }
    for (const ref of refs) {
      if (this.options.threads.isRunning(ref)) family.interrupted.set(sessionKeyOf(ref), ref);
    }
    const cause = instance.endedByUser ? "user" : "crash";
    this.options.onProcessLost?.(refs, cause);
    family.unexpected = cause === "crash";
    if (cause === "crash") family.crashCount += 1;
    this.setState(family, family.crashCount >= this.crashLimit ? "crashLoop" : "crashed");
  }

  /**
   * Ends the process groups a runtime's commands started, from one list of the system's
   * processes. A group id is skipped if no process is in it, or if its id now names a process
   * that started more than a second after the group was reported: the id was reused.
   */
  private async endChildGroups(groups: ReadonlyMap<number, number>): Promise<void> {
    let list: ProcessInfo[];
    try {
      list = await (this.options.inspectProcesses ?? inspectSystemProcesses)();
    } catch (error) {
      this.options.log?.("listing processes failed; leaving a runtime's children", error);
      return;
    }
    for (const [pgid, reportedAt] of groups) {
      if (!list.some((entry) => entry.pgid === pgid)) continue;
      const leader = list.find((entry) => entry.pid === pgid);
      if (leader && Date.parse(leader.startTime) > reportedAt + 1_000) {
        this.options.log?.(`not ending process group ${pgid}: its id was reused`);
        continue;
      }
      try {
        (this.options.signal ?? signalProcessGroup)(pgid);
      } catch (error) {
        this.options.log?.(`ending process group ${pgid} failed`, error);
      }
    }
  }

  // ----------------------------------------------------------- user actions

  /** Restart pi for a busy family, or Restart after the crash guard stopped restarts. */
  restart(ref: SessionRef): void {
    const family = this.families.get(this.familyKeyOf(ref));
    if (!family) return;
    if (family.state === "busy" && family.process) {
      family.process.endedByUser = true;
      family.process.client.kill("SIGKILL");
    } else if (family.state === "crashLoop") {
      family.crashCount = 0;
      this.setState(family, "stopped");
    }
  }

  // ------------------------------------------------------------------ stop

  /** The thread was archived: when no thread of its family is left unarchived, stop the family. */
  async archived(ref: SessionRef): Promise<void> {
    const key = this.familyKeyOf(ref);
    const family = this.families.get(key);
    if (!family || !this.options.hasUnarchivedThread) return;
    if (await this.options.hasUnarchivedThread(key)) return;
    // The process may have exited while the catalog was read.
    const instance = family.process;
    if (!instance) return;
    this.stopInstance(instance, STOP_BUDGET_MS);
  }

  /**
   * Asks a process to stop once: it closes its sessions, ends its process groups and exits. One
   * still alive after `budgetMs` is killed, and its groups are ended as after a crash.
   */
  private stopInstance(instance: Instance, budgetMs: number): void {
    if (instance.expected || instance.client.exited) return;
    instance.expected = true;
    if (!instance.ready) {
      // It holds no session yet: nothing to close.
      instance.forced = true;
      instance.client.kill("SIGKILL");
      return;
    }
    instance.client.shutdown();
    const timer = this.clock.setTimeout(() => {
      if (instance.client.exited) return;
      instance.forced = true;
      instance.client.kill("SIGKILL");
    }, budgetMs);
    instance.exited.then(() => this.clock.clearTimeout(timer)).catch(() => undefined);
  }

  /** Quit: stops every process within `budgetMs`, and ends every family's lost children. */
  async shutdownAll(budgetMs: number): Promise<void> {
    this.quitting = true;
    const families = [...this.families.values(), ...(this.workspace ? [this.workspace] : [])];
    const instances = families
      .map((family) => family.process)
      .filter((instance): instance is Instance => instance !== undefined);
    for (const instance of instances) this.stopInstance(instance, budgetMs);
    await Promise.all(instances.map((instance) => instance.exited));
    await Promise.all(families.map((family) => family.childrenEnding));
  }

  // ----------------------------------------------------------------- status

  /** True when the thread's process can answer for its commands: ready, or busy as today. */
  acceptsCommands(ref: SessionRef): boolean {
    // The same lookup as request routing, without creating a family: a thread an extension
    // made in another family's process lives in that process.
    const key = this.familyKeyOf(ref);
    const state = (this.families.get(key) ?? this.homes.get(key))?.state;
    return state === "ready" || state === "busy";
  }

  statusOf(ref: SessionRef): RuntimeStatus | undefined {
    const family = this.families.get(this.familyKeyOf(ref));
    return family ? this.statusOfFamily(family) : undefined;
  }

  private statusOfFamily(family: Family): RuntimeStatus | undefined {
    switch (family.state) {
      case "starting":
        return family.afterCrash ? "restarting" : "starting";
      case "crashed":
        return family.unexpected ? "stoppedUnexpectedly" : undefined;
      case "busy":
      case "crashLoop":
        return family.state;
      default:
        return undefined;
    }
  }

  /** The workspace runtime's status, for Settings. */
  workspaceStatus(): "starting" | "restarting" | undefined {
    const status = this.workspace ? this.statusOfFamily(this.workspace) : undefined;
    return status === "starting" || status === "restarting" ? status : undefined;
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
    return [...this.families.values()].some((family) => this.statusOfFamily(family));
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
