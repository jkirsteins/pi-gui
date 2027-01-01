import type { ThreadActivity, TranscriptMessage } from "../../contracts/desktop-state";
import { activityExcerpt, activityFromTranscript, oneActivityLine } from "./thread-activity";

export const ACTIVITY_REFRESH_MS = 15_000;
export const ACTIVITY_SUMMARY_EVERY_MS = 180_000;
export const ACTIVITY_SUMMARY_HOLD_MS = 60_000;

export interface ThreadActivityDeps {
  readonly now: () => number;
  readonly setInterval: (fn: () => void, ms: number) => unknown;
  readonly clearInterval: (handle: unknown) => void;
  readonly isRunning: (key: string) => boolean;
  readonly transcriptFor: (key: string) => readonly TranscriptMessage[];
  readonly titleFor: (key: string) => string;
  /** False for a thread stopped for its billing: it sends nothing until the user acts. */
  readonly mayAsk: (key: string) => boolean;
  readonly summarize: (input: { title: string; excerpt: string }) => Promise<string | null>;
  readonly changed: () => void;
  readonly warn: (message: string, error?: unknown) => void;
}

interface Entry {
  activity?: ThreadActivity;
  runStartedAt: number;
  lastSummaryAt: number;
  summaryShownAt?: number;
  requestSeq: number;
  inFlight: boolean;
  /** Id of the last transcript item before this run; output after it belongs to this run. */
  boundaryId: string | undefined;
  runEndHandled: boolean;
}

/** Keeps each running thread's one-line activity. It has no access to sessions, so it cannot affect a run. */
export class ThreadActivityOwner {
  private readonly entries = new Map<string, Entry>();
  private handle: unknown;

  constructor(private readonly deps: ThreadActivityDeps) {}

  runStarted(key: string): void {
    const now = this.deps.now();
    const entry = this.entry(key);
    entry.runStartedAt = now;
    entry.lastSummaryAt = now;
    entry.summaryShownAt = undefined;
    entry.boundaryId = this.deps.transcriptFor(key).at(-1)?.id;
    entry.runEndHandled = false;
    // Drops the answer of any request made before this run.
    entry.requestSeq += 1;
    entry.inFlight = false;
    if (this.handle === undefined) {
      this.handle = this.deps.setInterval(() => this.tick(), ACTIVITY_REFRESH_MS);
    }
  }

  runEnded(key: string): void {
    const entry = this.entry(key);
    if (entry.runEndHandled) {
      return;
    }
    entry.runEndHandled = true;
    const changed = this.refreshOutput(key, entry, false);
    if (changed) {
      this.deps.changed();
    }
    this.requestSummary(key, entry);
  }

  tick(): void {
    const now = this.deps.now();
    let changed = false;
    let anyRunning = false;
    for (const [key, entry] of this.entries) {
      if (!this.deps.isRunning(key)) {
        continue;
      }
      anyRunning = true;
      changed = this.refreshOutput(key, entry, true) || changed;
      if (now - entry.lastSummaryAt >= ACTIVITY_SUMMARY_EVERY_MS && !entry.inFlight) {
        entry.lastSummaryAt = now;
        this.requestSummary(key, entry);
      }
    }
    if (changed) {
      this.deps.changed();
    }
    if (!anyRunning && ![...this.entries.values()].some((entry) => entry.inFlight)) {
      this.stopInterval();
    }
  }

  activityFor(key: string): ThreadActivity | undefined {
    return this.entries.get(key)?.activity;
  }

  forget(key: string): void {
    this.entries.delete(key);
  }

  dispose(): void {
    this.stopInterval();
    this.entries.clear();
  }

  private entry(key: string): Entry {
    let entry = this.entries.get(key);
    if (!entry) {
      const now = this.deps.now();
      entry = {
        runStartedAt: now,
        lastSummaryAt: now,
        requestSeq: 0,
        inFlight: false,
        boundaryId: undefined,
        runEndHandled: false,
      };
      this.entries.set(key, entry);
    }
    return entry;
  }

  private stopInterval(): void {
    if (this.handle !== undefined) {
      this.deps.clearInterval(this.handle);
      this.handle = undefined;
    }
  }

  private refreshOutput(key: string, entry: Entry, honourHold: boolean): boolean {
    if (
      honourHold &&
      entry.summaryShownAt !== undefined &&
      this.deps.now() - entry.summaryShownAt < ACTIVITY_SUMMARY_HOLD_MS
    ) {
      return false;
    }
    const text = activityFromTranscript(this.runItems(key, entry));
    if (!text || (entry.activity?.text === text && entry.activity.source === "output")) {
      return false;
    }
    entry.activity = { text, source: "output" };
    return true;
  }

  private runItems(key: string, entry: Entry): readonly TranscriptMessage[] {
    const transcript = this.deps.transcriptFor(key);
    if (entry.boundaryId === undefined) {
      return transcript;
    }
    const index = transcript.findIndex((item) => item.id === entry.boundaryId);
    return index === -1 ? transcript : transcript.slice(index + 1);
  }

  private requestSummary(key: string, entry: Entry): void {
    if (!this.deps.mayAsk(key)) {
      return;
    }
    entry.requestSeq += 1;
    const seq = entry.requestSeq;
    entry.inFlight = true;
    const input = {
      title: this.deps.titleFor(key),
      excerpt: activityExcerpt(this.deps.transcriptFor(key)),
    };
    let request: Promise<string | null>;
    try {
      request = this.deps.summarize(input);
    } catch (error) {
      request = Promise.reject(error);
    }
    void request
      .then((answer) => {
        if (this.entries.get(key) !== entry || entry.requestSeq !== seq) {
          return;
        }
        entry.inFlight = false;
        const text = answer ? oneActivityLine(answer) : undefined;
        if (!text) {
          this.deps.warn("Thread activity summary returned no text.");
          return;
        }
        entry.activity = { text, source: "summary" };
        entry.summaryShownAt = this.deps.now();
        this.deps.changed();
      })
      .catch((error: unknown) => {
        if (this.entries.get(key) === entry && entry.requestSeq === seq) {
          entry.inFlight = false;
        }
        this.deps.warn("Thread activity summary failed.", error);
      });
  }
}
