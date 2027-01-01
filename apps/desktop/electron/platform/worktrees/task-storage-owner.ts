import { formatDiskSize } from "../../../contracts/disk-size";

export interface TaskStorageDeps {
  /** Open tasks whose folders keep a running total: the worktree first, then its other folders. */
  readonly tasks: () => readonly { readonly path: string; readonly folders: readonly string[] }[];
  readonly read: (folder: string) => Promise<number | undefined>;
  readonly changed: () => void;
}

/** Reads how much disk space each open task takes. A read is one cheap call per folder. */
export class TaskStorageOwner {
  private bytes = new Map<string, number>();
  private running: Promise<void> | undefined;

  constructor(private readonly deps: TaskStorageDeps) {}

  /** A call during a pass returns that pass. */
  tick(): Promise<void> {
    this.running ??= this.pass().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  bytesFor(path: string): number | undefined {
    return this.bytes.get(path);
  }

  private async pass(): Promise<void> {
    const next = new Map<string, number>();
    for (const task of this.deps.tasks()) {
      const [worktree, ...others] = await Promise.all(task.folders.map(this.deps.read));
      // Without the worktree's own total there is no honest number to show.
      if (worktree === undefined) continue;
      next.set(
        task.path,
        others.reduce<number>((sum, size) => sum + (size ?? 0), worktree),
      );
    }
    const shown = (map: Map<string, number>) =>
      [...map].map(([path, size]) => `${path}=${formatDiskSize(size)}`).join("\n");
    const changed = shown(next) !== shown(this.bytes);
    this.bytes = next;
    if (changed) this.deps.changed();
  }
}
