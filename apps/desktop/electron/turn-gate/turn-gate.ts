import type { TurnSlotSettings } from "../../contracts/desktop-state";
import { DEFAULT_TURN_SLOT_SETTINGS } from "../../contracts/desktop-state";
import type { DiskLevel } from "./disk-monitor";

export type TurnStarter = "user" | "agent" | "schedule";
type Priority = "user" | "normal" | "low";
export type TurnWaitReason = "slot" | "load" | "disk-low" | "disk-critical";

export interface TurnGateFacts {
  isRunning(key: string): boolean;
  hasOpenDialog(key: string): boolean;
  isViewed(key: string): boolean;
  isLowPriorityChild(key: string): boolean;
  runningKeys(): Iterable<string>;
  /** The thread is in a pausing or paused tree: nothing starts in it before Resume. */
  isPaused(key: string): boolean;
  /** The key of the thread's top-level ancestor, or the key itself. */
  taskOf(key: string): string;
  /** Keys of threads with a queued message. */
  queuedKeys(): Iterable<string>;
  now(): number;
}

/** A task loses its place after its whole tree has been idle this long. */
export const TASK_IDLE_GRACE_MS = 30_000;

interface StartRequest {
  readonly key: string;
  readonly source: "main" | "driver";
  /** The queued message a driver request asks for. */
  readonly messageId?: string;
  readonly order: number;
  priority: Priority;
  readonly exempt: boolean;
  forced: boolean;
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
}

const MAX_NOTED_MESSAGES = 1000;

/**
 * Decides when an agent-started turn may begin. It reads facts about the threads and
 * never writes them; a held start waits here and the thread's own status and queue stay as they are.
 */
export class TurnGate {
  private settings: TurnSlotSettings = DEFAULT_TURN_SLOT_SETTINGS;
  private loadHigh = false;
  private diskLevel: DiskLevel = "normal";
  private nextOrder = 0;
  private requests: StartRequest[] = [];
  /** Thread key -> the driver message of the grant, undefined for a main grant. */
  private readonly reservations = new Map<string, string | undefined>();
  private reasons = new Map<string, TurnWaitReason>();
  private nextRank = 0;
  /** Task key -> its rank; a lower rank started earlier. */
  private readonly ranks = new Map<string, number>();
  /** Task key -> when its whole tree was first seen idle. */
  private readonly idleSince = new Map<string, number>();
  private readonly starters = new Map<string, TurnStarter>();

  constructor(
    private readonly facts: TurnGateFacts,
    private readonly onChange: () => void,
  ) {}

  request(key: string, starter: "agent" | "schedule"): { held: boolean; ready: Promise<void> } {
    let request!: StartRequest;
    const ready = new Promise<void>((resolve, reject) => {
      request = this.createRequest(key, "main", starter, resolve, reject);
    });
    this.requests.push(request);
    this.walk();
    const held = this.requests.includes(request);
    if (held) {
      this.onChange();
    }
    return { held, ready };
  }

  acquire(key: string, messageId: string, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      return Promise.reject(abortError());
    }
    const starter = this.starters.get(messageId) ?? "agent";
    return new Promise<void>((resolve, reject) => {
      const request = this.createRequest(key, "driver", starter, resolve, reject, messageId);
      this.requests.push(request);
      signal.addEventListener(
        "abort",
        () => {
          if (!this.requests.includes(request)) {
            return;
          }
          this.requests = this.requests.filter((candidate) => candidate !== request);
          reject(abortError());
          this.walk();
          this.onChange();
        },
        { once: true },
      );
      this.walk();
      if (this.requests.includes(request)) {
        this.onChange();
      }
    });
  }

  /** Ends the thread's reservation; a driver grant is ended only by its own message. */
  release(key: string, messageId?: string): void {
    if (!this.reservations.has(key)) {
      return;
    }
    if (messageId !== undefined && this.reservations.get(key) !== messageId) {
      return;
    }
    if (this.reservations.delete(key)) {
      this.walk();
      this.onChange();
    }
  }

  resume(key: string): void {
    const own = this.requests.filter((request) => request.key === key);
    if (own.length === 0) {
      return;
    }
    for (const request of own) {
      request.priority = "user";
      request.forced = true;
    }
    this.walk();
    this.onChange();
  }

  /** Rejects the thread's waiting main starts; driver requests withdraw themselves. */
  withdraw(key: string): boolean {
    const own = this.requests.filter((request) => request.key === key && request.source === "main");
    if (own.length === 0) {
      return false;
    }
    this.requests = this.requests.filter((request) => !own.includes(request));
    for (const request of own) {
      const error = new Error("The thread was stopped before its turn started.");
      error.name = "TurnStartWithdrawn";
      request.reject(error);
    }
    this.walk();
    this.onChange();
    return true;
  }

  noteQueued(messageId: string, starter: TurnStarter): void {
    this.starters.delete(messageId);
    this.starters.set(messageId, starter);
    if (this.starters.size > MAX_NOTED_MESSAGES) {
      const oldest = this.starters.keys().next().value;
      if (oldest !== undefined) {
        this.starters.delete(oldest);
      }
    }
  }

  pending(key: string): boolean {
    return this.requests.some((request) => request.key === key);
  }

  /** A start was granted for the thread and its turn has not begun running yet. */
  granted(key: string): boolean {
    return this.reservations.has(key);
  }

  hasWaiting(): boolean {
    return this.reasons.size > 0;
  }

  waitReason(key: string): TurnWaitReason | undefined {
    return this.reasons.get(key);
  }

  setSettings(settings: TurnSlotSettings, notify = true): void {
    this.settings = settings;
    this.walk();
    if (notify) this.onChange();
  }

  setLoadHigh(high: boolean): void {
    if (this.loadHigh === high) {
      return;
    }
    this.loadHigh = high;
    this.walk();
    this.onChange();
  }

  setDiskLevel(level: DiskLevel): void {
    if (this.diskLevel === level) {
      return;
    }
    this.diskLevel = level;
    this.walk();
    this.onChange();
  }

  /** Re-reads the facts and grants what can start. Never calls `onChange`. */
  update(): void {
    this.walk();
  }

  private createRequest(
    key: string,
    source: "main" | "driver",
    starter: TurnStarter,
    resolve: () => void,
    reject: (error: Error) => void,
    messageId?: string,
  ): StartRequest {
    const priority: Priority =
      starter === "user"
        ? "user"
        : starter === "schedule" || this.facts.isLowPriorityChild(key)
          ? "low"
          : "normal";
    return {
      key,
      source,
      order: this.nextOrder++,
      priority,
      exempt: this.facts.isViewed(key),
      forced: false,
      resolve,
      reject,
      ...(messageId !== undefined ? { messageId } : {}),
    };
  }

  private used(): number {
    const keys = new Set<string>(this.reservations.keys());
    for (const key of this.facts.runningKeys()) {
      if (!this.facts.hasOpenDialog(key)) {
        keys.add(key);
      }
    }
    return keys.size;
  }

  private rankTask(task: string): void {
    if (!this.ranks.has(task)) this.ranks.set(task, this.nextRank++);
  }

  private trackTasks(): void {
    const running = [...this.facts.runningKeys()];
    if (this.ranks.size === 0 && running.length === 0 && this.reservations.size === 0) {
      return;
    }
    const now = this.facts.now();
    const busy = new Set<string>();
    for (const key of [
      ...running,
      ...this.facts.queuedKeys(),
      ...this.reservations.keys(),
      ...this.requests.map((request) => request.key),
    ]) {
      busy.add(this.facts.taskOf(key));
    }
    for (const task of [...this.ranks.keys()]) {
      const since = this.idleSince.get(task);
      const expired = since !== undefined && now - since >= TASK_IDLE_GRACE_MS;
      if (busy.has(task)) {
        this.idleSince.delete(task);
        if (expired) this.ranks.delete(task);
      } else if (expired) {
        this.ranks.delete(task);
        this.idleSince.delete(task);
      } else if (since === undefined) {
        this.idleSince.set(task, now);
      }
    }
    for (const key of [...running, ...this.reservations.keys()]) {
      this.rankTask(this.facts.taskOf(key));
    }
  }

  private walk(): void {
    this.trackTasks();
    if (this.requests.length === 0 && this.reservations.size === 0) {
      this.reasons = new Map();
      return;
    }
    for (const key of [...this.reservations.keys()]) {
      // A paused thread holds no slot, also one granted just before the pause.
      if (this.facts.isRunning(key) || this.facts.isPaused(key)) {
        this.reservations.delete(key);
      }
    }
    const reasons = new Map<string, TurnWaitReason>();
    const seen = new Set<string>();
    let used = this.used();
    // Ranked tasks by rank, then unranked tasks by their first request; within a task, by order.
    const firstOrder = new Map<string, number>();
    for (const request of this.requests) {
      const task = this.facts.taskOf(request.key);
      firstOrder.set(task, Math.min(firstOrder.get(task) ?? request.order, request.order));
    }
    const sortKey = (request: StartRequest): [number, number, number] => {
      const task = this.facts.taskOf(request.key);
      const rank = this.ranks.get(task);
      return rank !== undefined
        ? [0, rank, request.order]
        : [1, firstOrder.get(task) ?? request.order, request.order];
    };
    const sorted = [...this.requests].sort((a, b) => {
      const [a0, a1, a2] = sortKey(a);
      const [b0, b1, b2] = sortKey(b);
      return a0 - b0 || a1 - b1 || a2 - b2;
    });
    for (const request of sorted) {
      // A paused tree starts nothing, not even the user's own start, and shows no wait reason.
      if (this.facts.isPaused(request.key)) {
        if (request.source === "main") {
          this.requests = this.requests.filter((candidate) => candidate !== request);
          const error = new Error("The thread is paused. Resume it to start a turn.");
          error.name = "TurnStartPaused";
          request.reject(error);
        }
        continue;
      }
      // Later requests of a thread wait behind its first, except the user's own start.
      if (seen.has(request.key) && request.priority !== "user") {
        continue;
      }
      seen.add(request.key);
      if (this.facts.isRunning(request.key)) {
        if (request.source === "main") {
          this.requests = this.requests.filter((candidate) => candidate !== request);
          request.resolve();
        }
        continue;
      }
      if (this.reservations.has(request.key)) {
        continue;
      }
      if (this.diskLevel === "critical" && !request.forced) {
        reasons.set(request.key, "disk-critical");
        continue;
      }
      if (
        this.diskLevel === "low" &&
        !request.forced &&
        !request.exempt &&
        request.priority === "low"
      ) {
        reasons.set(request.key, "disk-low");
        continue;
      }
      if (
        this.loadHigh &&
        !request.exempt &&
        request.priority === "low" &&
        used >= this.settings.loadFloor
      ) {
        reasons.set(request.key, "load");
        continue;
      }
      if (request.priority === "user" || !this.settings.capEnabled || used < this.settings.cap) {
        this.requests = this.requests.filter((candidate) => candidate !== request);
        this.reservations.set(request.key, request.messageId);
        this.rankTask(this.facts.taskOf(request.key));
        reasons.delete(request.key);
        used += 1;
        request.resolve();
        continue;
      }
      reasons.set(request.key, "slot");
    }
    this.reasons = reasons;
  }
}

export function isTurnStartWithdrawn(error: unknown): boolean {
  return error instanceof Error && error.name === "TurnStartWithdrawn";
}

export function isTurnStartPaused(error: unknown): boolean {
  return error instanceof Error && error.name === "TurnStartPaused";
}

function abortError(): Error {
  const error = new Error("The turn start was withdrawn");
  error.name = "AbortError";
  return error;
}

/** Mirrors `parseBrief` in plugins/lifecycle/src/roles.ts: the brief's first line names the role. */
export function isLowPriorityBrief(goal: string): boolean {
  const firstLine = goal.split("\n", 1)[0] ?? "";
  return /^Role:\s*(reviewer|babysitter)\b/i.test(firstLine.replace(/^[>*_`#\- ]+/, ""));
}
