import { execFile } from "node:child_process";
import { existsSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import {
  BACKLOG_TASK_ID,
  type BacklogRepository,
  type BacklogResult,
  type BacklogTaskDetail,
  type BacklogTaskList,
} from "../../../contracts/backlog";
import type { ToolCommand } from "../../../../../plugins/lifecycle/src/exec";
import { BacklogCliError, parseStatuses, parseTaskList, parseTaskView } from "./backlog-cli";

const CONFIG_FILES = ["backlog/config.yml", "backlog.config.yml", ".backlog/config.yml"];
const ROOT_CONFIG_FILE = "backlog.config.yml";
const BACKLOG_FOLDERS = ["backlog", ".backlog"];
const CLI_TIMEOUT_MS = 10_000;
const CLI_MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
const ERROR_TEXT_LIMIT = 2_000;
const WATCH_DEBOUNCE_MS = 300;

export interface BacklogRepositoryRef {
  readonly id: string;
  readonly name: string;
  /** The repository's primary checkout. */
  readonly path: string;
}

export type BacklogRun = (cwd: string, args: readonly string[]) => Promise<{ stdout: string }>;

export interface BacklogOwnerOptions {
  /** The program that runs `backlog`; the bare name from PATH when absent. */
  readonly command?: ToolCommand;
  readonly repositories: () => readonly BacklogRepositoryRef[];
  readonly run?: BacklogRun;
  readonly hasBacklog?: (dir: string) => boolean;
  readonly onChanged: (subscriberId: number, repositoryId: string) => void;
  readonly debounceMs?: number;
  readonly watch?: typeof watch;
}

export function hasBacklogConfig(dir: string): boolean {
  return CONFIG_FILES.some((file) => existsSync(join(dir, file)));
}

const runBacklogCli =
  (tool: ToolCommand = { command: "backlog", args: [], env: {} }): BacklogRun =>
  (cwd, args) =>
    new Promise((resolve, reject) => {
      execFile(
        tool.command,
        [...tool.args, ...args],
        {
          cwd,
          env: { ...process.env, ...tool.env },
          timeout: CLI_TIMEOUT_MS,
          maxBuffer: CLI_MAX_OUTPUT_BYTES,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          if (!error) {
            resolve({ stdout });
            return;
          }
          const code = (error as NodeJS.ErrnoException).code;
          if (code === "ENOENT") {
            reject(new BacklogCliError("cli-missing", "Backlog.md CLI not found."));
            return;
          }
          const detail = (stderr.trim() || stdout.trim() || error.message).slice(
            0,
            ERROR_TEXT_LIMIT,
          );
          const kind = /not found/i.test(detail) ? "not-found" : "cli-error";
          reject(new BacklogCliError(kind, detail));
        },
      );
    });

interface CountEntry {
  readonly close: () => void;
  readonly counts: Promise<RepositoryCounts | null>;
}

interface RepositoryCounts {
  readonly taskCount: number;
  readonly inProgressCount: number;
}

export class BacklogOwner {
  private readonly run: BacklogRun;
  private readonly hasBacklog: (dir: string) => boolean;
  private readonly watchFolder: typeof watch;
  private readonly watchers = new Map<number, { repositoryId: string; close: () => void }>();
  private readonly countCache = new Map<string, CountEntry>();

  constructor(private readonly options: BacklogOwnerOptions) {
    this.run = options.run ?? runBacklogCli(options.command);
    this.hasBacklog = options.hasBacklog ?? hasBacklogConfig;
    this.watchFolder = options.watch ?? watch;
  }

  async listRepositories(input: { readonly counts: boolean }): Promise<BacklogRepository[]> {
    const repositories = this.options.repositories();
    const known = new Set(repositories.map((repository) => repository.id));
    for (const [id, entry] of this.countCache) {
      if (known.has(id)) continue;
      entry.close();
      this.countCache.delete(id);
    }
    return Promise.all(
      repositories.map(async (repository): Promise<BacklogRepository> => {
        const base = { id: repository.id, name: repository.name };
        if (!this.hasBacklog(repository.path)) return { ...base, hasBacklog: false };
        if (!input.counts) return { ...base, hasBacklog: true };
        const counts = await this.readCounts(repository);
        return counts ? { ...base, hasBacklog: true, ...counts } : { ...base, hasBacklog: true };
      }),
    );
  }

  async getTasks(repositoryId: string): Promise<BacklogResult<BacklogTaskList>> {
    const repository = this.requireRepository(repositoryId);
    return this.guard(async () => {
      const [list, statuses] = await Promise.all([
        this.run(repository.path, ["task", "list", "--json"]),
        this.run(repository.path, ["config", "get", "statuses"]),
      ]);
      return { statuses: parseStatuses(statuses.stdout), tasks: parseTaskList(list.stdout) };
    });
  }

  async getTask(repositoryId: string, taskId: string): Promise<BacklogResult<BacklogTaskDetail>> {
    if (!BACKLOG_TASK_ID.test(taskId)) {
      throw new Error("Invalid task id");
    }
    const repository = this.requireRepository(repositoryId);
    return this.guard(async () =>
      parseTaskView((await this.run(repository.path, ["task", "view", taskId, "--json"])).stdout),
    );
  }

  /** Watches the repository's backlog folder for `subscriberId`, replacing its earlier watch; null stops it. */
  watch(subscriberId: number, repositoryId: string | null): void {
    this.unwatch(subscriberId);
    if (repositoryId === null) return;
    const repository = this.requireRepository(repositoryId);
    const folders = BACKLOG_FOLDERS.map((folder) => join(repository.path, folder)).filter((dir) =>
      existsSync(dir),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const notify = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => this.options.onChanged(subscriberId, repositoryId),
        this.options.debounceMs ?? WATCH_DEBOUNCE_MS,
      );
    };
    const handles: FSWatcher[] = [];
    for (const folder of folders) {
      try {
        const handle = watch(folder, { recursive: true }, notify);
        handle.on("error", () => handle.close());
        handles.push(handle);
      } catch {
        // The folder vanished or cannot be watched; the view still works without live refresh.
      }
    }
    this.watchers.set(subscriberId, {
      repositoryId,
      close: () => {
        clearTimeout(timer);
        for (const handle of handles) handle.close();
      },
    });
  }

  unwatch(subscriberId: number): void {
    this.watchers.get(subscriberId)?.close();
    this.watchers.delete(subscriberId);
  }

  /** Counts stay cached until a change under the repository's backlog folders; failed reads are not kept. */
  private readCounts(repository: BacklogRepositoryRef): Promise<RepositoryCounts | null> {
    if (existsSync(join(repository.path, ROOT_CONFIG_FILE))) {
      this.countCache.get(repository.id)?.close();
      this.countCache.delete(repository.id);
      return this.computeCounts(repository);
    }
    const cached = this.countCache.get(repository.id);
    if (cached) return cached.counts;

    let entry: CountEntry | undefined;
    const handles: FSWatcher[] = [];
    const close = () => {
      for (const handle of handles) handle.close();
    };
    const drop = () => {
      close();
      if (entry !== undefined && this.countCache.get(repository.id) === entry) {
        this.countCache.delete(repository.id);
      }
    };

    for (const folder of BACKLOG_FOLDERS) {
      const dir = join(repository.path, folder);
      if (!existsSync(dir)) continue;
      try {
        const handle = this.watchFolder(dir, { recursive: true }, drop);
        handle.on("error", drop);
        handles.push(handle);
      } catch {
        close();
        return this.computeCounts(repository);
      }
    }
    if (handles.length === 0) return this.computeCounts(repository);

    entry = {
      close,
      counts: this.computeCounts(repository).then((counts) => {
        if (counts === null) drop();
        return counts;
      }),
    };
    this.countCache.set(repository.id, entry);
    return entry.counts;
  }

  private async computeCounts(repository: BacklogRepositoryRef): Promise<RepositoryCounts | null> {
    const list = await this.getTasks(repository.id);
    if (!list.ok) return null;
    return {
      taskCount: list.value.tasks.length,
      inProgressCount: list.value.tasks.filter(
        (task) => task.status.toLowerCase() === "in progress",
      ).length,
    };
  }

  private requireRepository(repositoryId: string): BacklogRepositoryRef {
    const repository = this.options.repositories().find((entry) => entry.id === repositoryId);
    if (!repository) throw new Error("Unknown backlog repository");
    return repository;
  }

  private async guard<T>(read: () => Promise<T>): Promise<BacklogResult<T>> {
    try {
      return { ok: true, value: await read() };
    } catch (error) {
      if (error instanceof BacklogCliError) {
        return { ok: false, kind: error.kind, message: error.message };
      }
      return {
        ok: false,
        kind: "cli-error",
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
