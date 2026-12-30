import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  PROTOCOL_VERSION,
  decodeError,
  encodeError,
  isRuntimeMethod,
  isWireFunction,
  isWireSignal,
  sessionKeyOf,
  type MainToRuntime,
  type RuntimeConfigUpdate,
  type RuntimePort,
  type RuntimeToMain,
} from "./protocol.js";

type AnyFn = (...args: unknown[]) => unknown;

/** What the host needs from a driver: methods by name, an event stream, and a way to close. */
export interface RuntimeDriverLike {
  subscribe(
    ref: SessionRef,
    listener: (event: SessionDriverEvent) => void | Promise<void>,
  ): () => void;
  closeAllSessions?(): Promise<void>;
  readonly runtimeSupervisor?: object;
}

/** The values main pushes. The driver reads them through these accessors on every session load. */
export class RuntimeConfigState {
  private disabled = new Set<string>();
  private apiKeys: Readonly<Record<string, string>> = {};
  private claudeReady = true;
  private bundled: RuntimeConfigUpdate["bundledMcpServers"] = [];
  private flags: Readonly<Record<string, Readonly<Record<string, boolean | string>>>> = {};

  private lostGeneration = 0;
  private readonly lostListeners = new Set<() => void>();

  apply(update: RuntimeConfigUpdate): void {
    if (
      update.sharedMcpLostGeneration !== undefined &&
      update.sharedMcpLostGeneration > this.lostGeneration
    ) {
      this.lostGeneration = update.sharedMcpLostGeneration;
      for (const listener of [...this.lostListeners]) listener();
    }
    if (update.providerApiKeys) this.apiKeys = update.providerApiKeys;
    if (update.claudeCodeReady !== undefined) this.claudeReady = update.claudeCodeReady;
    if (update.disabledBuiltins) this.disabled = new Set(update.disabledBuiltins);
    if (update.bundledMcpServers) this.bundled = update.bundledMcpServers;
    if (update.extensionFlagValues) this.flags = { ...this.flags, ...update.extensionFlagValues };
  }

  providerApiKey = (providerId: string): string | undefined => this.apiKeys[providerId];

  claudeCodeReady = (): boolean => this.claudeReady;

  isBuiltinEnabled = (name: string): boolean => !this.disabled.has(name);

  bundledMcpServers(): NonNullable<RuntimeConfigUpdate["bundledMcpServers"]> {
    return this.bundled ?? [];
  }

  /** Listens for main's MCP hub being lost; returns how to stop listening. */
  onSharedMcpServersLost = (listener: () => void): (() => void) => {
    this.lostListeners.add(listener);
    return () => this.lostListeners.delete(listener);
  };

  extensionFlagValuesFor(ref: SessionRef): Readonly<Record<string, boolean | string>> | undefined {
    return this.flags[sessionKeyOf(ref)];
  }
}

export interface RuntimeHostServices {
  readonly config: RuntimeConfigState;
  /** A call into main; rejects with main's error. Aborting `signal` cancels the call in main. */
  callMain(method: string, params: unknown[], options?: { signal?: AbortSignal }): Promise<unknown>;
  /** A call into main that expects no answer. */
  notifyMain(method: string, params: unknown[]): void;
}

export type RuntimeRequestHandler = (params: unknown[], signal: AbortSignal) => unknown;

export interface RuntimeHostOptions {
  readonly port: RuntimePort;
  readonly pid?: number;
  /** Builds the driver once the host exists, so the driver can call main. */
  buildDriver(services: RuntimeHostServices): RuntimeDriverLike | Promise<RuntimeDriverLike>;
  /** Extra requests (extension views) that are not driver methods. */
  extraHandlers?(
    services: RuntimeHostServices,
    driver: RuntimeDriverLike,
  ): Record<string, RuntimeRequestHandler>;
  /** Runs before `ready` is sent, for the test start gate. */
  beforeReady?(): Promise<void>;
  /** Called after shutdown has closed the sessions. */
  onShutdown?(): void;
}

export interface RuntimeHost {
  readonly services: RuntimeHostServices;
  ready: Promise<void>;
}

/** Runs inside a runtime process: serves main's requests against a driver. */
export function startRuntimeHost(options: RuntimeHostOptions): RuntimeHost {
  const { port } = options;
  const post = (message: RuntimeToMain): void => port.postMessage(message);
  const config = new RuntimeConfigState();
  let nextCallId = 1;
  let nextSeq = 1;
  const calls = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  const acks = new Map<number, () => void>();
  const running = new Map<number, AbortController>();
  const watched = new Map<string, () => void>();
  let extra: Record<string, RuntimeRequestHandler> = {};

  const services: RuntimeHostServices = {
    config,
    callMain(method, params, callOptions) {
      const id = nextCallId++;
      return new Promise<unknown>((resolve, reject) => {
        const signal = callOptions?.signal;
        const onAbort = (): void => {
          if (calls.delete(id)) {
            post({ kind: "cancel", id });
            reject(abortError());
          }
        };
        if (signal?.aborted) {
          reject(abortError());
          return;
        }
        calls.set(id, {
          resolve: (value) => {
            signal?.removeEventListener("abort", onAbort);
            resolve(value);
          },
          reject: (error) => {
            signal?.removeEventListener("abort", onAbort);
            reject(error);
          },
        });
        signal?.addEventListener("abort", onAbort, { once: true });
        post({ kind: "call", id, method, params });
      });
    },
    notifyMain(method, params) {
      post({ kind: "call", id: nextCallId++, method, params, wantsResponse: false });
    },
  };

  const revive = (value: unknown, controller: AbortController): unknown => {
    if (isWireFunction(value)) {
      return (...args: unknown[]) => services.callMain("callback", [value.__fn, args]);
    }
    if (isWireSignal(value)) {
      if (value.aborted) controller.abort();
      return controller.signal;
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
    if (Object.getPrototypeOf(value) !== Object.prototype) return value;
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) out[key] = revive(inner, controller);
    return out;
  };

  const handleRequest = async (
    message: Extract<MainToRuntime, { kind: "request" }>,
  ): Promise<void> => {
    const controller = new AbortController();
    running.set(message.id, controller);
    try {
      const target = await driverReady;
      const params = message.params.map((param) => revive(param, controller));
      const value = await dispatch(target, message.method, params, controller.signal);
      post({ kind: "response", id: message.id, ok: true, value });
    } catch (error) {
      post({ kind: "response", id: message.id, ok: false, error: encodeError(error) });
    } finally {
      running.delete(message.id);
    }
  };

  const dispatch = async (
    target: RuntimeDriverLike,
    method: string,
    params: unknown[],
    signal: AbortSignal,
  ): Promise<unknown> => {
    const handler = extra[method];
    if (handler) return handler(params, signal);
    if (!isRuntimeMethod(method)) throw new Error(`Unknown runtime method ${method}`);
    switch (method) {
      case "watchSession":
        watchSession(target, params[0] as SessionRef);
        return undefined;
      case "unwatchSession":
        unwatchSession(params[0] as SessionRef);
        return undefined;
      case "closeSessions":
        await target.closeAllSessions?.();
        return undefined;
      default:
    }
    if (method.startsWith("rs.")) {
      const supervisor = target.runtimeSupervisor as Record<string, unknown> | undefined;
      const fn = supervisor?.[method.slice(3)];
      if (typeof fn !== "function") throw new Error(`Unknown runtime method ${method}`);
      return (fn as AnyFn).apply(supervisor, params);
    }
    const fn = (target as unknown as Record<string, unknown>)[method];
    if (typeof fn !== "function") throw new Error(`Unknown runtime method ${method}`);
    return (fn as AnyFn).apply(target, params);
  };

  const watchSession = (target: RuntimeDriverLike, ref: SessionRef): void => {
    const key = sessionKeyOf(ref);
    watched.get(key)?.();
    const unsubscribe = target.subscribe(ref, (event) => {
      const seq = nextSeq++;
      return new Promise<void>((resolve) => {
        acks.set(seq, resolve);
        post({ kind: "event", seq, event, subscription: key });
      });
    });
    watched.set(key, unsubscribe);
  };

  const unwatchSession = (ref: SessionRef): void => {
    const key = sessionKeyOf(ref);
    watched.get(key)?.();
    watched.delete(key);
  };

  // One shutdown: a second request must not exit while the first still closes sessions.
  let shuttingDown: Promise<void> | undefined;
  const shutdown = (): Promise<void> => (shuttingDown ??= closeAndExit());
  const closeAndExit = async (): Promise<void> => {
    for (const unsubscribe of watched.values()) unsubscribe();
    watched.clear();
    for (const release of acks.values()) release();
    acks.clear();
    try {
      await (await driverReady).closeAllSessions?.();
    } finally {
      options.onShutdown?.();
    }
  };

  port.onMessage((raw) => {
    const message = raw as MainToRuntime;
    switch (message.kind) {
      case "config":
        config.apply(message.config);
        break;
      case "request":
        handleRequest(message).catch(() => undefined);
        break;
      case "cancelRequest":
        running.get(message.id)?.abort();
        break;
      case "response": {
        const pending = calls.get(message.id);
        if (!pending) break;
        calls.delete(message.id);
        if (message.ok) pending.resolve(message.value);
        else pending.reject(decodeError(message.error));
        break;
      }
      case "eventAck": {
        const release = acks.get(message.seq);
        acks.delete(message.seq);
        release?.();
        break;
      }
      case "ping":
        post({ kind: "pong", n: message.n });
        break;
      case "shutdown":
        shutdown().catch(() => undefined);
        break;
    }
  });

  const driverReady: Promise<RuntimeDriverLike> = Promise.resolve(
    options.buildDriver(services),
  ).then((built) => {
    extra = options.extraHandlers?.(services, built) ?? {};
    return built;
  });

  const ready = (async () => {
    await options.beforeReady?.();
    await driverReady;
    post({ kind: "ready", protocolVersion: PROTOCOL_VERSION, pid: options.pid ?? process.pid });
  })();
  return { services, ready };
}

function abortError(): Error {
  const error = new Error("The call was aborted");
  error.name = "AbortError";
  return error;
}
