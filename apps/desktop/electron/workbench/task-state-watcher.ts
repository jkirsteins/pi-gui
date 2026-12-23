import { existsSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import { TASK_DIR } from "../../../../plugins/lifecycle/src/state";

const COALESCE_MS = 50;

interface Entry {
  watcher?: FSWatcher;
  folder?: string;
  timer?: ReturnType<typeof setTimeout>;
}

/** Folders from the worktree down to the lifecycle task folder. */
function chain(root: string): string[] {
  const folders = [root];
  let current = root;
  for (const part of TASK_DIR.split(/[\\/]/)) {
    current = join(current, part);
    folders.push(current);
  }
  return folders;
}

/** Reports a change of `state.json` in each synced worktree, also before its folders exist. */
export class TaskStateWatcher {
  private readonly entries = new Map<string, Entry>();
  private disposed = false;

  constructor(private readonly onChange: (root: string) => void) {}

  sync(roots: readonly string[]): void {
    const wanted = new Set(roots);
    for (const [root, entry] of this.entries) {
      if (wanted.has(root)) continue;
      this.close(entry);
      this.entries.delete(root);
    }
    for (const root of wanted) {
      let entry = this.entries.get(root);
      if (!entry) {
        entry = {};
        this.entries.set(root, entry);
      }
      if (!entry.watcher) this.attach(root, entry);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.entries.values()) this.close(entry);
    this.entries.clear();
  }

  private close(entry: Entry): void {
    entry.watcher?.close();
    entry.watcher = undefined;
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = undefined;
  }

  /** Watches the deepest existing folder of the chain; an event there moves the watch further down. */
  private attach(root: string, entry: Entry): void {
    if (this.disposed) return;
    entry.watcher?.close();
    entry.watcher = undefined;
    const folders = chain(root);
    const taskFolder = folders[folders.length - 1]!;
    const folder = [...folders].reverse().find((candidate) => existsSync(candidate));
    if (!folder) return;
    entry.folder = folder;
    try {
      const watcher = watch(folder, (_event, name) => {
        if (this.disposed || this.entries.get(root) !== entry) return;
        if (folder !== taskFolder) {
          this.attach(root, entry);
          if (entry.folder === taskFolder) this.schedule(root, entry);
          return;
        }
        if (!name || String(name) === "state.json") this.schedule(root, entry);
      });
      watcher.on("error", () => {
        watcher.close();
        if (entry.watcher === watcher) entry.watcher = undefined;
      });
      watcher.unref();
      entry.watcher = watcher;
    } catch {
      entry.watcher = undefined;
    }
    // A deeper folder may have been created between the check and the watch.
    const deeper = folders[folders.indexOf(folder) + 1];
    if (entry.watcher && deeper && existsSync(deeper)) this.attach(root, entry);
  }

  private schedule(root: string, entry: Entry): void {
    if (entry.timer) return;
    entry.timer = setTimeout(() => {
      entry.timer = undefined;
      if (!this.disposed && this.entries.get(root) === entry) this.onChange(root);
    }, COALESCE_MS);
  }
}
