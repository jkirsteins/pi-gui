import { sessionKey } from "@pi-gui/session-driver";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { ProviderLimitStatus } from "../../contracts/limit-status";

interface ProviderEntry {
  kind: ProviderLimitStatus["kind"];
  resetsAt?: string;
  model?: string;
  /** Sessions that got a refused event in this episode. */
  readonly refused: Set<string>;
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
      ...(entry.resetsAt ? { resetsAt: entry.resetsAt } : {}),
      ...(entry.model ? { model: entry.model } : {}),
      stoppedThreads: entry.kind === "refused" ? entry.stopped.size : 0,
    }));
  }

  /** Whether the session's run failure is covered by a provider's refused status. */
  isStoppedByLimit(sessionRef: SessionRef): boolean {
    const key = sessionKey(sessionRef);
    return [...this.entries.values()].some(
      (entry) => entry.kind === "refused" && entry.refused.has(key),
    );
  }

  handle(event: SessionDriverEvent): void {
    if (event.type === "runFailed") {
      this.noteRunFailed(event.sessionRef);
      return;
    }
    if (event.type !== "providerLimit") return;
    const { provider } = event;
    const key = sessionKey(event.sessionRef);
    const entry = this.entries.get(provider);
    switch (event.state) {
      case "refused": {
        if (entry?.kind === "refused") {
          entry.refused.add(key);
          if (event.resetsAt && event.resetsAt !== entry.resetsAt) {
            entry.resetsAt = event.resetsAt;
            this.armTimer(provider, entry);
            this.publish();
          }
          return;
        }
        this.clear(provider);
        const next: ProviderEntry = {
          kind: "refused",
          ...(event.resetsAt ? { resetsAt: event.resetsAt } : {}),
          ...(event.model ? { model: event.model } : {}),
          refused: new Set([key]),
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
          if (event.model && entry.model !== event.model) {
            entry.model = event.model;
            this.publish();
          }
          return;
        }
        this.clear(provider);
        this.entries.set(provider, {
          kind: "extraUsage",
          ...(event.model ? { model: event.model } : {}),
          refused: new Set(),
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

  private noteRunFailed(sessionRef: SessionRef): void {
    const key = sessionKey(sessionRef);
    let changed = false;
    for (const entry of this.entries.values()) {
      if (entry.kind === "refused" && entry.refused.has(key) && !entry.stopped.has(key)) {
        entry.stopped.add(key);
        changed = true;
      }
    }
    if (changed) this.publish();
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
