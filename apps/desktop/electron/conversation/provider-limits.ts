import { sessionKey } from "@pi-gui/session-driver";
import type { LimitBilling, SessionDriverEvent } from "@pi-gui/session-driver";
import type { ProviderLimitStatus } from "../../contracts/limit-status";

interface ProviderEntry {
  kind: ProviderLimitStatus["kind"];
  billing?: LimitBilling;
  resetsAt?: string;
  modelName?: string;
  /** Sessions whose run failed after a refused event. */
  readonly stopped: Set<string>;
  timer?: ReturnType<typeof setTimeout>;
}

const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * The app-wide limit status per provider. Lives in memory only: the SDK driver reports each
 * response's class, and this keeps one status per provider from them.
 */
export class ProviderLimitTracker {
  private readonly entries = new Map<string, ProviderEntry>();

  constructor(
    private readonly hooks: {
      /** The published list changed. */
      readonly changed: (statuses: readonly ProviderLimitStatus[]) => void;
      /** A status started: the provider had none of this kind before. */
      readonly started: (status: ProviderLimitStatus) => void;
      readonly now?: () => number;
    },
  ) {}

  statuses(): ProviderLimitStatus[] {
    return [...this.entries.entries()].map(([provider, entry]) => ({
      provider,
      kind: entry.kind,
      ...(entry.billing ? { billing: entry.billing } : {}),
      ...(entry.resetsAt ? { resetsAt: entry.resetsAt } : {}),
      ...(entry.modelName ? { modelName: entry.modelName } : {}),
      stoppedThreads: entry.kind === "refused" ? entry.stopped.size : 0,
    }));
  }

  handle(event: SessionDriverEvent): void {
    if (event.type === "runFailed") {
      this.noteRunFailed(event);
      return;
    }
    if (event.type !== "providerLimit") return;
    const { provider } = event;
    const entry = this.entries.get(provider);
    switch (event.state) {
      case "refused": {
        if (entry?.kind === "refused") {
          let changed = this.adopt(entry, event);
          if (event.resetsAt && event.resetsAt !== entry.resetsAt) {
            entry.resetsAt = event.resetsAt;
            this.armTimer(provider, entry);
            changed = true;
          }
          if (changed) this.publish();
          return;
        }
        this.clear(provider);
        const next: ProviderEntry = {
          kind: "refused",
          ...(event.billing ? { billing: event.billing } : {}),
          ...(event.resetsAt ? { resetsAt: event.resetsAt } : {}),
          ...(event.modelName ? { modelName: event.modelName } : {}),
          stopped: new Set(),
        };
        this.entries.set(provider, next);
        this.armTimer(provider, next);
        this.publish();
        this.hooks.started(this.statusOf(provider));
        return;
      }
      case "extraUsage": {
        if (entry?.kind === "extraUsage") {
          if (this.adopt(entry, event)) this.publish();
          return;
        }
        this.clear(provider);
        this.entries.set(provider, {
          kind: "extraUsage",
          ...(event.billing ? { billing: event.billing } : {}),
          ...(event.modelName ? { modelName: event.modelName } : {}),
          stopped: new Set(),
        });
        this.publish();
        this.hooks.started(this.statusOf(provider));
        return;
      }
      case "plan":
        if (entry) {
          this.clear(provider);
          this.publish();
        }
        return;
      case "served":
        if (entry?.kind === "refused") {
          this.clear(provider);
          this.publish();
        }
        return;
    }
  }

  dispose(): void {
    for (const entry of this.entries.values()) clearTimeout(entry.timer);
    this.entries.clear();
  }

  private noteRunFailed(event: Extract<SessionDriverEvent, { type: "runFailed" }>): void {
    if (!event.limitProvider) return;
    const entry = this.entries.get(event.limitProvider);
    if (entry?.kind !== "refused") return;
    const key = sessionKey(event.sessionRef);
    if (entry.stopped.has(key)) return;
    entry.stopped.add(key);
    this.publish();
  }

  private adopt(
    entry: ProviderEntry,
    event: Extract<SessionDriverEvent, { type: "providerLimit" }>,
  ): boolean {
    let changed = false;
    if (event.billing && entry.billing !== event.billing) {
      entry.billing = event.billing;
      changed = true;
    }
    if (event.modelName && entry.modelName !== event.modelName) {
      entry.modelName = event.modelName;
      changed = true;
    }
    return changed;
  }

  private statusOf(provider: string): ProviderLimitStatus {
    return this.statuses().find((status) => status.provider === provider)!;
  }

  private clear(provider: string): void {
    const entry = this.entries.get(provider);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.entries.delete(provider);
  }

  private armTimer(provider: string, entry: ProviderEntry): void {
    clearTimeout(entry.timer);
    entry.timer = undefined;
    if (!entry.resetsAt) return;
    const resetMs = Date.parse(entry.resetsAt);
    if (!Number.isFinite(resetMs)) return;
    const wait = Math.min(MAX_TIMER_MS, Math.max(0, resetMs - (this.hooks.now ?? Date.now)()));
    entry.timer = setTimeout(() => {
      if (this.entries.get(provider) !== entry) return;
      if (resetMs - (this.hooks.now ?? Date.now)() > 1000) {
        this.armTimer(provider, entry);
        return;
      }
      this.clear(provider);
      this.publish();
    }, wait);
    entry.timer.unref?.();
  }

  private publish(): void {
    this.hooks.changed(this.statuses());
  }
}
