import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { SlowEndOfRunStep } from "@pi-gui/session-driver";

export const END_OF_RUN_LOG_FILE = "end-of-run.jsonl";

/** Appends one JSON line per slow end-of-run step to `<user data>/logs/end-of-run.jsonl`. */
export class EndOfRunLog {
  private readonly dir: string;
  private chain: Promise<void> = Promise.resolve();

  constructor(userDataDir: string) {
    this.dir = join(userDataDir, "logs");
  }

  record(step: SlowEndOfRunStep): void {
    const line = {
      at: new Date().toISOString(),
      workspaceId: step.sessionRef.workspaceId,
      sessionId: step.sessionRef.sessionId,
      step: step.step,
      source: step.source,
      durationMs: step.durationMs,
    };
    console.warn("[pi-gui] slow end-of-run step", line);
    this.chain = this.chain
      .then(async () => {
        await mkdir(this.dir, { recursive: true });
        await appendFile(join(this.dir, END_OF_RUN_LOG_FILE), `${JSON.stringify(line)}\n`);
      })
      .catch((error: unknown) => {
        console.warn("[pi-gui] could not write the end-of-run log", error);
      });
  }
}
