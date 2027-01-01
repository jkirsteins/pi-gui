import { join } from "node:path";
import type { TaskReport } from "../../../contracts/task-report";
import { readJsonWithBackup, writeFileAtomicQueued } from "../../persistence/atomic-file-write";

interface TaskReportsFile {
  readonly version: 1;
  readonly reports: readonly TaskReport[];
}

function decode(value: unknown): TaskReportsFile {
  const file = value as Partial<TaskReportsFile> | null;
  if (file?.version !== 1 || !Array.isArray(file.reports)) {
    throw new Error("Invalid task-reports.json; original data was retained.");
  }
  return file as TaskReportsFile;
}

/** Keeps the report of every task that closed, oldest first, in `task-reports.json`. */
export class TaskReportStore {
  private reports: TaskReport[] = [];
  private readonly filePath: string;

  constructor(userDataDir: string) {
    this.filePath = join(userDataDir, "task-reports.json");
  }

  async load(): Promise<void> {
    const result = await readJsonWithBackup(this.filePath);
    if (result.value === undefined && !result.corrupted) return;
    if (result.corrupted && !result.recovered) {
      throw new Error(`Invalid task reports at ${this.filePath}; original data was retained.`);
    }
    this.reports = [...decode(result.value).reports];
  }

  list(): readonly TaskReport[] {
    return this.reports;
  }

  async add(report: TaskReport): Promise<void> {
    this.reports.push(report);
    const payload: TaskReportsFile = { version: 1, reports: this.reports };
    await writeFileAtomicQueued(this.filePath, `${JSON.stringify(payload, null, 2)}\n`, decode);
  }
}
