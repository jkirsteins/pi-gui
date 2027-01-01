import { join } from "node:path";
import type { SessionRef } from "@pi-gui/session-driver";
import type { TaskStageEntry } from "../../../contracts/task-report";
import { readJsonWithBackup, writeFileAtomicQueued } from "../../persistence/atomic-file-write";

export interface TrackedWorktree {
  readonly path: string;
  readonly branchName: string;
  readonly projectPath: string;
  readonly owner: { readonly workspaceId: string; readonly sessionId: string };
  readonly createdAt: string;
  /** The worktree and its scratch folder were marked, while empty, to keep a running total. */
  readonly totalsKept?: true;
  /** The start of each stage of the task, as the app saw its task state change. */
  readonly stages?: readonly TaskStageEntry[];
  readonly retiredAt?: string;
  readonly removedAt?: string;
}

export interface WorktreeTotals {
  readonly created: number;
  readonly removed: number;
}

interface TrackedWorktreesFile {
  readonly version: 1;
  readonly totals: WorktreeTotals;
  readonly worktrees: readonly TrackedWorktree[];
}

function decode(value: unknown): TrackedWorktreesFile {
  const file = value as Partial<TrackedWorktreesFile> | null;
  if (file?.version !== 1 || !Array.isArray(file.worktrees) || !file.totals) {
    throw new Error("Invalid tracked-worktrees.json; original data was retained.");
  }
  return file as TrackedWorktreesFile;
}

export type WorktreeRemover = (worktree: TrackedWorktree) => Promise<void>;

/** Records the worktrees pi-gui makes with a thread and removes each one when its owner is archived. */
export class WorktreeTracker {
  private worktrees: TrackedWorktree[] = [];
  private totals: WorktreeTotals = { created: 0, removed: 0 };
  private removalQueue: Promise<void> = Promise.resolve();

  private readonly filePath: string;

  constructor(
    userDataDir: string,
    private readonly remove: WorktreeRemover,
    private readonly onChange: () => void,
  ) {
    this.filePath = join(userDataDir, "tracked-worktrees.json");
  }

  async load(): Promise<void> {
    const result = await readJsonWithBackup(this.filePath);
    if (result.value === undefined && !result.corrupted) return;
    if (result.corrupted && !result.recovered) {
      throw new Error(`Invalid tracked worktrees at ${this.filePath}; original data was retained.`);
    }
    const file = decode(result.value);
    this.worktrees = [...file.worktrees];
    this.totals = file.totals;
  }

  getTotals(): WorktreeTotals {
    return this.totals;
  }

  /** Worktrees whose owner was archived, by folder, with the project each was made from. Their threads are read-only. */
  retiredWorktrees(): ReadonlyMap<string, string> {
    return new Map(
      this.worktrees
        .filter((entry) => entry.retiredAt !== undefined)
        .map((entry) => [entry.path, entry.projectPath] as const),
    );
  }

  /** The worktrees whose owner is not archived. */
  live(): readonly TrackedWorktree[] {
    return this.worktrees.filter((entry) => entry.retiredAt === undefined);
  }

  async record(entry: Omit<TrackedWorktree, "createdAt">): Promise<void> {
    this.worktrees.push({ ...entry, createdAt: new Date().toISOString() });
    this.totals = { ...this.totals, created: this.totals.created + 1 };
    await this.save().catch(logWarning);
    this.onChange();
  }

  /** Records the stage the task in a live worktree is in now, when it is not the last one recorded. */
  async noteStage(path: string, stage: string): Promise<void> {
    const index = this.worktrees.findIndex(
      (entry) => entry.path === path && entry.retiredAt === undefined,
    );
    const entry = this.worktrees[index];
    if (!entry || entry.stages?.at(-1)?.stage === stage) return;
    this.worktrees[index] = {
      ...entry,
      stages: [...(entry.stages ?? []), { stage, at: new Date().toISOString() }],
    };
    await this.save().catch(logWarning);
  }

  /** Marks the worktree the thread owns, if any, and removes it in the background. */
  retire(owner: SessionRef): void {
    const index = this.worktrees.findIndex(
      (entry) =>
        entry.retiredAt === undefined &&
        entry.owner.workspaceId === owner.workspaceId &&
        entry.owner.sessionId === owner.sessionId,
    );
    const entry = this.worktrees[index];
    if (!entry) return;
    const retired = { ...entry, retiredAt: new Date().toISOString() };
    this.worktrees[index] = retired;
    this.removalQueue = this.removalQueue.then(async () => {
      // A retirement that is not on disk would lose the read-only state at a restart: remove nothing.
      try {
        await this.save();
      } catch (error) {
        logWarning(error);
        const at = this.worktrees.findIndex((candidate) => candidate.path === retired.path);
        if (at >= 0) this.worktrees[at] = entry;
        this.onChange();
        return;
      }
      try {
        await this.remove(retired);
      } catch (error) {
        console.warn(`pi-gui: kept worktree ${retired.path}: ${errorMessage(error)}`);
        this.onChange();
        return;
      }
      this.markRemoved(retired.path);
      await this.save().catch(logWarning);
      this.onChange();
    });
  }

  /** Resolves when every queued removal has finished. */
  idle(): Promise<void> {
    return this.removalQueue;
  }

  private markRemoved(path: string): void {
    const index = this.worktrees.findIndex((entry) => entry.path === path);
    const entry = this.worktrees[index];
    if (!entry || entry.removedAt) return;
    this.worktrees[index] = { ...entry, removedAt: new Date().toISOString() };
    this.totals = { ...this.totals, removed: this.totals.removed + 1 };
  }

  private async save(): Promise<void> {
    const payload: TrackedWorktreesFile = {
      version: 1,
      totals: this.totals,
      worktrees: this.worktrees,
    };
    await writeFileAtomicQueued(this.filePath, `${JSON.stringify(payload, null, 2)}\n`, decode);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function logWarning(error: unknown): void {
  console.warn(`pi-gui: tracked worktrees were not saved: ${errorMessage(error)}`);
}
