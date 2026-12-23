import { existsSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import { OLD_TASK_DIR, TASK_DIR } from "../../../../plugins/lifecycle/src/state";

const COALESCE_MS = 50;

interface Entry {
  readonly root: string;
  /** The task folder this entry watches, relative to the root. */
  readonly rel: string;
  watcher?: FSWatcher;
  folder?: string;
  timer?: ReturnType<typeof setTimeout>;
}

/** Folders from the worktree down to the lifecycle task folder. */
function chain(root: string, rel: string): string[] {
  const folders = [root];
  let current = root;
  for (const part of rel.split(/[\\/]/)) {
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

  /** Watches both folders the lifecycle's `taskDir` can return, so a fallback to the old one is seen. */
  sync(roots: readonly string[]): void {
    const wanted = new Map<string, { root: string; rel: string }>();
    for (const root of roots) {
      for (const rel of [TASK_DIR, OLD_TASK_DIR]) wanted.set(`${root}\0${rel}`, { root, rel });
    }
    for (const [key, entry] of this.entries) {
      if (wanted.has(key)) continue;
      this.close(entry);
      this.entries.delete(key);
    }
    for (const [key, { root, rel }] of wanted) {
      let entry = this.entries.get(key);
      if (!entry) {
        entry = { root, rel };
        this.entries.set(key, entry);
      }
      if (!entry.watcher) this.attach(key, entry);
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
  private attach(key: string, entry: Entry): void {
    if (this.disposed) return;
    entry.watcher?.close();
    entry.watcher = undefined;
    const folders = chain(entry.root, entry.rel);
    const taskFolder = folders[folders.length - 1]!;
    const folder = [...folders].reverse().find((candidate) => existsSync(candidate));
    if (!folder) return;
    entry.folder = folder;
    try {
      const watcher = watch(folder, (_event, name) => {
        if (this.disposed || this.entries.get(key) !== entry) return;
        if (folder !== taskFolder) {
          this.attach(key, entry);
          if (entry.folder === taskFolder) this.schedule(key, entry);
          return;
        }
        if (!name || String(name) === "state.json") this.schedule(key, entry);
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
    if (entry.watcher && deeper && existsSync(deeper)) this.attach(key, entry);
  }

  private schedule(key: string, entry: Entry): void {
    if (entry.timer) return;
    entry.timer = setTimeout(() => {
      entry.timer = undefined;
      if (!this.disposed && this.entries.get(key) === entry) this.onChange(entry.root);
    }, COALESCE_MS);
  }
}
