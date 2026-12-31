import type { Exec } from "../../../../plugins/lifecycle/src/exec";
import {
  loopText,
  progressLine,
  progressShort,
  readProgressFacts,
} from "../../../../plugins/lifecycle/src/progress";
import { readState } from "../../../../plugins/lifecycle/src/state";
import type { TaskProgressView } from "../../contracts/desktop-state";

export interface TaskProgressDeps {
  readonly now: () => number;
  /** Lead threads to compute now: session key and project folder. */
  readonly leads: () => readonly { readonly key: string; readonly path: string }[];
  readonly exec: Exec;
  readonly execTimeoutMs: number;
  readonly changed: () => void;
  readonly warn: (message: string, error?: unknown) => void;
  /** The disk size to show for a task that takes a lot of space, else nothing. */
  readonly heavy?: (path: string) => string | undefined;
}

export const TASK_PROGRESS_EXEC_TIMEOUT_MS = 10_000;

const sameView = (a: TaskProgressView | undefined, b: TaskProgressView | undefined) =>
  a?.line === b?.line &&
  a?.short === b?.short &&
  a?.stageShort === b?.stageShort &&
  a?.loop === b?.loop &&
  a?.disk === b?.disk;

/** Computes each lead thread's progress from its task facts. It never runs a check. */
export class TaskProgressOwner {
  private views = new Map<string, TaskProgressView>();
  private running: Promise<void> | undefined;

  constructor(private readonly deps: TaskProgressDeps) {}

  private readonly exec: Exec = (cmd, args, options) =>
    this.deps.exec(cmd, args, { ...options, timeoutMs: this.deps.execTimeoutMs });

  /** A call during a pass returns that pass. */
  tick(): Promise<void> {
    this.running ??= this.pass().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  /** Waits for a running pass, then runs one that started after this call. */
  async refresh(): Promise<void> {
    await this.running?.catch(() => undefined);
    return this.tick();
  }

  progressFor(key: string): TaskProgressView | undefined {
    return this.views.get(key);
  }

  private async pass(): Promise<void> {
    const next = new Map<string, TaskProgressView>();
    let changed = false;
    for (const lead of this.deps.leads()) {
      if (next.has(lead.key)) continue;
      try {
        const size = this.deps.heavy?.(lead.path);
        const state = readState(lead.path);
        if (!state || state.stage === "discuss" || state.stage === "done") {
          // A task without progress still shows a size worth knowing.
          if (size)
            next.set(lead.key, { line: `Disk ${size}`, short: size, stageShort: size, disk: size });
          continue;
        }
        const facts = await readProgressFacts(lead.path, state, this.exec);
        const now = this.deps.now();
        const loop = loopText(facts);
        // The size comes first: a narrow row cuts the end of the line.
        const sized = (text: string) => (size ? `${size} - ${text}` : text);
        next.set(lead.key, {
          line: `${size ? `Disk ${size} | ` : ""}${progressLine(state, facts, now)}`,
          short: sized(progressShort(state, facts, now, false)),
          stageShort: sized(progressShort(state, facts, now, true)),
          ...(loop ? { loop } : {}),
          ...(size ? { disk: size } : {}),
        });
      } catch (error) {
        this.deps.warn(`task progress failed for ${lead.path}`, error);
      }
    }
    for (const [key, view] of next) if (!sameView(view, this.views.get(key))) changed = true;
    for (const key of this.views.keys()) if (!next.has(key)) changed = true;
    this.views = next;
    if (changed) this.deps.changed();
  }
}
