export type ActionStatus =
  | { readonly phase: "idle" }
  | {
      readonly phase: "pending";
      readonly key: string;
      readonly label: string;
      readonly indicatorVisible: boolean;
      readonly origin?: string;
    }
  | {
      readonly phase: "failed";
      readonly key: string;
      readonly error: string;
      readonly origin?: string;
    };

export type ActionResult = { readonly ok: true } | { readonly ok: false; readonly error: unknown };

export interface ActionTicket {
  readonly key: string;
  readonly id: number;
}

export interface ActionTimers {
  readonly set: (callback: () => void, ms: number) => unknown;
  readonly clear: (handle: unknown) => void;
}

export interface ActionTracker {
  /** With `replacePending`, a pending ticket for the key is replaced; only the newest settles the key. */
  begin(
    key: string,
    label: string,
    options?: {
      readonly replacePending?: boolean;
      /** Starts beside a pending ticket: the newest one shows as pending, and a failure of any shows. */
      readonly beside?: boolean;
      readonly origin?: string;
      /** The result shows at the click, so the indicator never becomes visible. */
      readonly quiet?: boolean;
    },
  ): ActionTicket | null;
  settle(ticket: ActionTicket, result: ActionResult): void;
  /** Ends the ticket's pending state now; a later failed settle still records the failure. */
  release(ticket: ActionTicket): void;
  status(key: string): ActionStatus;
  /** The keys that are pending or failed now. */
  activeKeys(): readonly string[];
  /** Every pending or failed status among the keys, in key order. */
  statuses(keys: readonly string[]): readonly ActionStatus[];
  dismiss(key: string): void;
  subscribe(listener: () => void): () => void;
}

export const IDLE_ACTION_STATUS: ActionStatus = { phase: "idle" };

const ELECTRON_INVOKE_PREFIX = /^Error invoking remote method '[^']*': (?:Error: )?/;

/** The message the user should see: Electron's invoke prefix is not part of it. */
export function describeActionError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(ELECTRON_INVOKE_PREFIX, "");
}

export function createActionTracker(
  options: { readonly indicatorDelayMs?: number; readonly timers?: ActionTimers } = {},
): ActionTracker {
  const indicatorDelayMs = options.indicatorDelayMs ?? 150;
  const timers: ActionTimers = options.timers ?? {
    set: (callback, ms) => setTimeout(callback, ms),
    clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  const statuses = new Map<string, ActionStatus>();
  const tickets = new Map<string, { id: number; timer: unknown }>();
  const released = new Set<number>();
  /** Failures that came while a newer ticket was pending; they show once it ends. */
  const late = new Map<string, string>();
  const listeners = new Set<() => void>();
  let nextId = 1;

  const notify = () => {
    for (const listener of [...listeners]) {
      listener();
    }
  };

  return {
    begin(key, label, beginOptions) {
      const pending = tickets.get(key);
      if (pending) {
        if (beginOptions?.beside) released.add(pending.id);
        else if (!beginOptions?.replacePending) {
          return null;
        }
        timers.clear(pending.timer);
      }
      const id = nextId++;
      const timer = timers.set(() => {
        const current = statuses.get(key);
        if (tickets.get(key)?.id === id && current?.phase === "pending") {
          statuses.set(key, { ...current, indicatorVisible: !beginOptions?.quiet });
          notify();
        }
      }, indicatorDelayMs);
      tickets.set(key, { id, timer });
      const origin = beginOptions?.origin;
      statuses.set(key, {
        phase: "pending",
        key,
        label,
        indicatorVisible: false,
        ...(origin === undefined ? {} : { origin }),
      });
      notify();
      return { key, id };
    },
    release(ticket) {
      const entry = tickets.get(ticket.key);
      if (entry?.id !== ticket.id) {
        return;
      }
      timers.clear(entry.timer);
      tickets.delete(ticket.key);
      statuses.delete(ticket.key);
      released.add(ticket.id);
      notify();
    },
    settle(ticket, result) {
      if (released.delete(ticket.id)) {
        if (result.ok) return;
        if (tickets.has(ticket.key)) {
          late.set(ticket.key, describeActionError(result.error));
        } else {
          statuses.set(ticket.key, {
            phase: "failed",
            key: ticket.key,
            error: describeActionError(result.error),
          });
          notify();
        }
        return;
      }
      const entry = tickets.get(ticket.key);
      if (!entry || entry.id !== ticket.id) {
        return;
      }
      timers.clear(entry.timer);
      tickets.delete(ticket.key);
      const pendingStatus = statuses.get(ticket.key);
      const origin = pendingStatus?.phase === "pending" ? pendingStatus.origin : undefined;
      const lateError = late.get(ticket.key);
      late.delete(ticket.key);
      if (result.ok && lateError !== undefined) {
        statuses.set(ticket.key, { phase: "failed", key: ticket.key, error: lateError });
      } else if (result.ok) {
        statuses.delete(ticket.key);
      } else {
        statuses.set(ticket.key, {
          phase: "failed",
          key: ticket.key,
          error: describeActionError(result.error),
          ...(origin === undefined ? {} : { origin }),
        });
      }
      notify();
    },
    status(key) {
      return statuses.get(key) ?? IDLE_ACTION_STATUS;
    },
    activeKeys() {
      return [...statuses.keys()];
    },
    statuses(keys) {
      return keys.flatMap((key) => {
        const status = statuses.get(key);
        return status ? [status] : [];
      });
    },
    dismiss(key) {
      if (statuses.get(key)?.phase === "failed") {
        statuses.delete(key);
        notify();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
