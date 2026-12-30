import type { SessionDriverEvent } from "@pi-gui/session-driver";
import {
  PROTOCOL_VERSION,
  RuntimeExitedError,
  decodeError,
  encodeError,
  type MainToRuntime,
  type RuntimeConfigUpdate,
  type RuntimeProcessHandle,
  type RuntimeToMain,
} from "./protocol.js";

export type HostHandler = (params: unknown[], context: { signal: AbortSignal }) => unknown;

export interface RuntimeClientOptions {
  readonly handle: RuntimeProcessHandle;
  readonly hostHandlers: Readonly<Record<string, HostHandler>>;
  /** Delivered one at a time per session; the runtime sends the next only after this settles. */
  readonly onEvent?: (event: SessionDriverEvent, subscription: string) => void | Promise<void>;
  readonly onPong?: (n: number) => void;
  /** Sees every call from the runtime before its handler runs. */
  readonly onHostCall?: (method: string, params: unknown[]) => void;
  readonly onExit?: (info: { code: number | null; signal: string | null }) => void;
  readonly protocolVersion?: number;
  readonly onError?: (error: unknown) => void;
}

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
  callbacks: Map<number, (...args: unknown[]) => unknown>;
  detach(): void;
}

/** Main's side of one runtime process. */
export class RuntimeClient {
  readonly ready: Promise<void>;
  private readonly handle: RuntimeProcessHandle;
  private readonly options: RuntimeClientOptions;
  private readonly pending = new Map<number, Pending>();
  private readonly hostCalls = new Map<number, AbortController>();
  private readonly eventQueues = new Map<string, Promise<void>>();
  private readonly callbacksByRequest = new Map<
    number,
    Map<number, (...args: unknown[]) => unknown>
  >();
  private nextRequestId = 1;
  private nextCallbackId = 1;
  private exitedFlag = false;
  private resolveReady!: () => void;
  private rejectReady!: (error: Error) => void;

  constructor(options: RuntimeClientOptions) {
    this.options = options;
    this.handle = options.handle;
    this.ready = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.ready.catch(() => undefined);
    this.handle.onMessage((raw) => this.receive(raw as RuntimeToMain));
    this.handle.onExit((info) => this.handleExit(info));
  }

  get pid(): number | undefined {
    return this.handle.pid;
  }

  get exited(): boolean {
    return this.exitedFlag;
  }

  request<T = unknown>(
    method: string,
    params: readonly unknown[] = [],
    options?: { signal?: AbortSignal },
  ): Promise<T> {
    if (this.exitedFlag) return Promise.reject(new RuntimeExitedError());
    const id = this.nextRequestId++;
    return new Promise<T>((resolve, reject) => {
      const callbacks = new Map<number, (...args: unknown[]) => unknown>();
      const signals: { signal: AbortSignal; listener: () => void }[] = [];
      const wireParams = params.map((param) =>
        this.encodeParam(param, callbacks, (signal) => {
          const listener = (): void => this.send({ kind: "cancelRequest", id });
          signal.addEventListener("abort", listener, { once: true });
          signals.push({ signal, listener });
        }),
      );
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        callbacks,
        detach: () => {
          for (const { signal, listener } of signals) signal.removeEventListener("abort", listener);
        },
      });
      this.callbacksByRequest.set(id, callbacks);
      this.send({ kind: "request", id, method, params: wireParams });
    });
  }

  sendConfig(config: RuntimeConfigUpdate): void {
    this.send({ kind: "config", config });
  }

  ping(n: number): void {
    this.send({ kind: "ping", n });
  }

  shutdown(): void {
    this.send({ kind: "shutdown" });
  }

  kill(signal: "SIGKILL" | "SIGTERM" = "SIGKILL"): void {
    if (!this.exitedFlag) this.handle.kill(signal);
  }

  private send(message: MainToRuntime): void {
    if (this.exitedFlag) return;
    this.handle.postMessage(message);
  }

  private encodeParam(
    value: unknown,
    callbacks: Map<number, (...args: unknown[]) => unknown>,
    onSignal: (signal: AbortSignal) => void,
  ): unknown {
    if (typeof value === "function") {
      const id = this.nextCallbackId++;
      callbacks.set(id, value as (...args: unknown[]) => unknown);
      return { __fn: id };
    }
    if (typeof AbortSignal !== "undefined" && value instanceof AbortSignal) {
      onSignal(value);
      // A signal aborted before the request leaves must arrive aborted: a listener added now
      // would never fire.
      return value.aborted ? { __signal: 1, aborted: true } : { __signal: 1 };
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
    if (Object.getPrototypeOf(value) !== Object.prototype) return value;
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      out[key] = this.encodeParam(inner, callbacks, onSignal);
    }
    return out;
  }

  private receive(message: RuntimeToMain): void {
    switch (message.kind) {
      case "ready":
        if (message.protocolVersion !== (this.options.protocolVersion ?? PROTOCOL_VERSION)) {
          const expected = this.options.protocolVersion ?? PROTOCOL_VERSION;
          this.rejectReady(
            new Error(
              `The pi runtime speaks protocol version ${message.protocolVersion}, but the app expects version ${expected}.`,
            ),
          );
          this.handle.kill("SIGKILL");
          return;
        }
        this.resolveReady();
        return;
      case "response": {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.settle(message.id);
        if (message.ok) pending.resolve(message.value);
        else pending.reject(decodeError(message.error));
        return;
      }
      case "call":
        this.handleCall(message).catch((error: unknown) => this.options.onError?.(error));
        return;
      case "cancel":
        this.hostCalls.get(message.id)?.abort();
        return;
      case "event":
        this.enqueueEvent(message.seq, message.event, message.subscription);
        return;
      case "pong":
        this.options.onPong?.(message.n);
        return;
    }
  }

  private settle(id: number): void {
    this.pending.get(id)?.detach();
    this.pending.delete(id);
    this.callbacksByRequest.delete(id);
  }

  private async handleCall(message: Extract<RuntimeToMain, { kind: "call" }>): Promise<void> {
    const controller = new AbortController();
    this.hostCalls.set(message.id, controller);
    try {
      this.options.onHostCall?.(message.method, message.params);
      const value = await this.runHostCall(message.method, message.params, controller.signal);
      if (message.wantsResponse !== false) {
        this.send({ kind: "response", id: message.id, ok: true, value });
      }
    } catch (error) {
      if (message.wantsResponse !== false) {
        this.send({ kind: "response", id: message.id, ok: false, error: encodeError(error) });
      } else {
        this.options.onError?.(error);
      }
    } finally {
      this.hostCalls.delete(message.id);
    }
  }

  private async runHostCall(
    method: string,
    params: unknown[],
    signal: AbortSignal,
  ): Promise<unknown> {
    if (method === "callback") {
      const [callbackId, args] = params as [number, unknown[]];
      for (const callbacks of this.callbacksByRequest.values()) {
        const fn = callbacks.get(callbackId);
        if (fn) return fn(...args);
      }
      return undefined;
    }
    const handler = this.options.hostHandlers[method];
    if (!handler) throw new Error(`Unknown host method ${method}`);
    return handler(params, { signal });
  }

  private enqueueEvent(seq: number, event: SessionDriverEvent, subscription: string): void {
    const key = subscription;
    const previous = this.eventQueues.get(key) ?? Promise.resolve();
    const next = previous.then(async () => {
      // The process exited while this event waited: nobody can answer what it asks for.
      if (this.exitedFlag) return;
      try {
        await this.options.onEvent?.(event, subscription);
      } catch (error) {
        this.options.onError?.(error);
      }
      this.send({ kind: "eventAck", seq });
    });
    this.eventQueues.set(key, next);
  }

  private handleExit(info: { code: number | null; signal: string | null }): void {
    if (this.exitedFlag) return;
    this.exitedFlag = true;
    this.rejectReady(new RuntimeExitedError());
    for (const controller of this.hostCalls.values()) controller.abort();
    this.hostCalls.clear();
    const waiting = [...this.pending.entries()];
    this.pending.clear();
    this.callbacksByRequest.clear();
    this.eventQueues.clear();
    for (const [, pending] of waiting) {
      pending.detach();
      pending.reject(new RuntimeExitedError());
    }
    this.options.onExit?.(info);
  }
}
