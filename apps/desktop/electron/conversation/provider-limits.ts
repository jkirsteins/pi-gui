import { sessionKey } from "@pi-gui/session-driver";
import type { LimitBilling, SessionDriverEvent, SessionPlanLimit } from "@pi-gui/session-driver";
import type { ProviderLimitStatus } from "../../contracts/limit-status";

type ProviderLimitEvent = Extract<SessionDriverEvent, { type: "providerLimit" }>;

interface Timed {
  resetsAt?: string;
  timer?: ReturnType<typeof setTimeout>;
}

interface ProviderEntry extends Timed {
  readonly kind: "refused" | "extraUsage";
  readonly provider: string;
  billing?: LimitBilling;
  modelName?: string;
  /** Sessions whose run failed after a refused event. */
  readonly stopped: Set<string>;
}

/** One period of one plan window. */
interface PlanWindow extends Timed {
  readonly provider: string;
  readonly billing?: LimitBilling;
  readonly windowMinutes: number;
  resetsAt: string;
  usedPercent: number;
  notified: boolean;
  /** Past its reset. Kept, so that a late reading of the same period is known. */
  expired: boolean;
}

interface Account {
  entry?: ProviderEntry;
  readonly windows: Map<number, PlanWindow>;
  /** Resets of the reached limits that already notified. */
  reachedResets: number[];
  /** Extra usage that starts before this does not notify again. */
  extraUsageQuietUntil?: number;
}

const MAX_TIMER_MS = 2 ** 31 - 1;
/** Reset times of one period differ by about a second between responses. */
const RESET_TOLERANCE_MS = 5 * 60_000;
const APPROACHING_PERCENT = 80;
const ANTHROPIC_PLAN = "anthropic-plan";

/** The bridge and the built-in provider on a plan sign-in are one Anthropic plan. */
function accountKey(provider: string, billing?: LimitBilling): string {
  if (provider === "claude-bridge") return ANTHROPIC_PLAN;
  if (provider === "anthropic" && billing !== "apiKey") return ANTHROPIC_PLAN;
  return provider;
}

function samePeriod(a: number, b: number): boolean {
  return Math.abs(a - b) <= RESET_TOLERANCE_MS;
}

/**
 * The app-wide limit status per account. Lives in memory only: the SDK driver reports each
 * response's class and plan windows, and this keeps one status per account from them.
 */
export class ProviderLimitTracker {
  private readonly accounts = new Map<string, Account>();
  private published = "[]";

  constructor(
    private readonly hooks: {
      /** The published list changed. */
      readonly changed: (statuses: readonly ProviderLimitStatus[]) => void;
      /** Something to notify about started. */
      readonly started: (status: ProviderLimitStatus) => void;
      readonly now?: () => number;
    },
  ) {}

  statuses(): ProviderLimitStatus[] {
    return [...this.accounts.values()].flatMap((account) => [
      ...(account.entry ? [entryStatus(account.entry)] : []),
      ...[...account.windows.values()]
        .filter((window) => !window.expired && window.usedPercent >= APPROACHING_PERCENT)
        .filter((window) => !hidden(account, window))
        .map(windowStatus),
    ]);
  }

  handle(event: SessionDriverEvent): void {
    if (event.type === "runFailed") {
      this.noteRunFailed(event);
      return;
    }
    if (event.type !== "providerLimit") return;
    const account = this.account(accountKey(event.provider, event.billing));
    for (const limit of event.limits ?? []) this.readWindow(account, event, limit);
    const started: ProviderLimitStatus[] = [];
    const entry = this.applyState(account, event);
    if (entry) started.push(entryStatus(entry));
    for (const window of account.windows.values()) {
      if (window.notified || window.usedPercent < APPROACHING_PERCENT) continue;
      window.notified = true;
      if (!hidden(account, window)) started.push(windowStatus(window));
    }
    this.publish();
    for (const status of started) this.hooks.started(status);
  }

  dispose(): void {
    for (const account of this.accounts.values()) {
      clearTimeout(account.entry?.timer);
      for (const window of account.windows.values()) clearTimeout(window.timer);
    }
    this.accounts.clear();
  }

  private account(key: string): Account {
    let account = this.accounts.get(key);
    if (!account) {
      account = { windows: new Map(), reachedResets: [] };
      this.accounts.set(key, account);
    }
    return account;
  }

  private readWindow(account: Account, event: ProviderLimitEvent, limit: SessionPlanLimit): void {
    const { windowMinutes, usedPercent, resetsAt } = limit;
    const known = account.windows.get(windowMinutes);
    if (!resetsAt) {
      if (known && !known.expired) known.usedPercent = Math.max(known.usedPercent, usedPercent);
      return;
    }
    const resetMs = Date.parse(resetsAt);
    if (!(resetMs > this.now())) return;
    if (known) {
      const knownMs = Date.parse(known.resetsAt);
      if (samePeriod(resetMs, knownMs)) {
        if (!known.expired) known.usedPercent = Math.max(known.usedPercent, usedPercent);
        return;
      }
      if (resetMs < knownMs) return;
      clearTimeout(known.timer);
    }
    const window: PlanWindow = {
      provider: event.provider,
      ...(event.billing ? { billing: event.billing } : {}),
      windowMinutes,
      resetsAt,
      usedPercent,
      notified: false,
      expired: false,
    };
    account.windows.set(windowMinutes, window);
    this.armTimer(window, () => (window.expired = true));
  }

  /** The refused or extra-usage status of the event. Returns it when it is one to notify about. */
  private applyState(account: Account, event: ProviderLimitEvent): ProviderEntry | undefined {
    const entry = account.entry;
    switch (event.state) {
      case "refused": {
        const resetMs = event.resetsAt ? Date.parse(event.resetsAt) : undefined;
        if (resetMs !== undefined && resetMs <= this.now()) return undefined;
        const current = entry?.kind === "refused" ? entry : undefined;
        if (current) adopt(current, event);
        const next = current ?? this.replaceEntry(account, event, "refused");
        if (resetMs === undefined) return current ? undefined : next;
        const shownMs = current?.resetsAt ? Date.parse(current.resetsAt) : undefined;
        if (shownMs !== undefined && resetMs < shownMs && !samePeriod(resetMs, shownMs)) {
          return undefined;
        }
        if (current && (shownMs === undefined || resetMs > shownMs)) {
          current.resetsAt = event.resetsAt;
          this.armEntry(account, current);
        }
        account.reachedResets = account.reachedResets.filter(
          (reset) => reset + RESET_TOLERANCE_MS > this.now(),
        );
        if (account.reachedResets.some((reset) => samePeriod(reset, resetMs))) return undefined;
        account.reachedResets.push(resetMs);
        // A reset that only completes a line already shown is not news.
        return current && shownMs === undefined ? undefined : next;
      }
      case "extraUsage": {
        if (entry?.kind === "extraUsage") {
          adopt(entry, event);
          return undefined;
        }
        const next = this.replaceEntry(account, event, "extraUsage");
        if ((account.extraUsageQuietUntil ?? 0) > this.now()) return undefined;
        const resets = [...account.windows.values()]
          .map((window) => Date.parse(window.resetsAt))
          .filter((reset) => reset > this.now());
        account.extraUsageQuietUntil = resets.length > 0 ? Math.min(...resets) : undefined;
        return next;
      }
      case "plan":
        this.clearEntry(account);
        return undefined;
      case "served":
        if (entry?.kind === "refused") this.clearEntry(account);
        return undefined;
    }
  }

  private replaceEntry(
    account: Account,
    event: ProviderLimitEvent,
    kind: ProviderEntry["kind"],
  ): ProviderEntry {
    this.clearEntry(account);
    const entry: ProviderEntry = {
      kind,
      provider: event.provider,
      ...(event.billing ? { billing: event.billing } : {}),
      ...(kind === "refused" && event.resetsAt ? { resetsAt: event.resetsAt } : {}),
      ...(event.modelName ? { modelName: event.modelName } : {}),
      stopped: new Set(),
    };
    account.entry = entry;
    this.armEntry(account, entry);
    return entry;
  }

  private noteRunFailed(event: Extract<SessionDriverEvent, { type: "runFailed" }>): void {
    const provider = event.limitProvider;
    if (!provider) return;
    // A failed run has no billing type, so the plan's refusal is looked for first.
    const entry = [accountKey(provider), provider]
      .map((key) => this.accounts.get(key)?.entry)
      .find((candidate) => candidate?.kind === "refused");
    if (!entry) return;
    entry.stopped.add(sessionKey(event.sessionRef));
    this.publish();
  }

  private clearEntry(account: Account): void {
    clearTimeout(account.entry?.timer);
    account.entry = undefined;
  }

  private armEntry(account: Account, entry: ProviderEntry): void {
    this.armTimer(entry, () => this.clearEntry(account));
  }

  /** Runs `expire` and publishes at the holder's reset time. */
  private armTimer(holder: Timed, expire: () => void): void {
    clearTimeout(holder.timer);
    holder.timer = undefined;
    if (!holder.resetsAt) return;
    const resetMs = Date.parse(holder.resetsAt);
    if (!Number.isFinite(resetMs)) return;
    const wait = Math.min(MAX_TIMER_MS, Math.max(0, resetMs - this.now()));
    holder.timer = setTimeout(() => {
      if (resetMs - this.now() > 1000) {
        this.armTimer(holder, expire);
        return;
      }
      expire();
      this.publish();
    }, wait);
    holder.timer.unref?.();
  }

  private now(): number {
    return (this.hooks.now ?? Date.now)();
  }

  private publish(): void {
    const statuses = this.statuses();
    const next = JSON.stringify(statuses);
    if (next === this.published) return;
    this.published = next;
    this.hooks.changed(statuses);
  }
}

function adopt(entry: ProviderEntry, event: ProviderLimitEvent): void {
  if (event.billing) entry.billing = event.billing;
  if (event.modelName) entry.modelName = event.modelName;
}

/** While the limit is reached or billed, the line for that says it, not the approaching line. */
function hidden(account: Account, window: PlanWindow): boolean {
  const entry = account.entry;
  if (!entry) return false;
  if (
    entry.kind === "refused" &&
    entry.resetsAt &&
    samePeriod(Date.parse(entry.resetsAt), Date.parse(window.resetsAt))
  ) {
    return true;
  }
  return window.usedPercent >= 100;
}

function entryStatus(entry: ProviderEntry): ProviderLimitStatus {
  return {
    provider: entry.provider,
    kind: entry.kind,
    ...(entry.billing ? { billing: entry.billing } : {}),
    ...(entry.resetsAt ? { resetsAt: entry.resetsAt } : {}),
    ...(entry.modelName ? { modelName: entry.modelName } : {}),
    stoppedThreads: entry.kind === "refused" ? entry.stopped.size : 0,
  };
}

function windowStatus(window: PlanWindow): ProviderLimitStatus {
  return {
    provider: window.provider,
    kind: "approaching",
    ...(window.billing ? { billing: window.billing } : {}),
    resetsAt: window.resetsAt,
    windowMinutes: window.windowMinutes,
    usedPercent: window.usedPercent,
    stoppedThreads: 0,
  };
}
