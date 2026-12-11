import { execFile } from "node:child_process";
import { isAbsolute, join } from "node:path";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import type { PullRequestRecord, PullRequestState } from "../../contracts/pull-requests";
import { readJsonWithBackup, writeFileAtomicQueued } from "../persistence/atomic-file-write";
import { isolatedGitEnvironment } from "../platform/files/git-environment";
import { createdPullRequestUrls, parsePullRequestUrl, runsGhPrCreate } from "./created-urls";
import { isTaskFolder, type PullRequestUnit } from "./units";

export type CommandRun = (
  command: "gh" | "git",
  args: readonly string[],
  cwd: string,
) => Promise<string>;

export interface PullRequestOwnerOptions {
  readonly userDataDir: string;
  /** Called after the list of a folder changes, so the window can show it. */
  readonly onChanged: () => void;
  readonly run?: CommandRun;
  readonly periodMs?: number;
  readonly minGapMs?: number;
}

interface FolderEntry {
  createdUrls: string[];
  branchLookup?: { branch: string; urls: string[]; checkedAt: string };
}

interface KnownPullRequest {
  repository: string;
  number: number;
  state: PullRequestState;
  checkedAt: string;
}

interface SavedFile {
  readonly version: 1;
  readonly folders: Record<string, FolderEntry>;
  readonly pullRequests: Record<string, KnownPullRequest>;
}

const COMMAND_TIMEOUT_MS = 15_000;
const MAX_PARALLEL_REFRESHES = 2;
const STATES: readonly PullRequestState[] = ["open", "draft", "merged", "closed"];

const defaultRun: CommandRun = (command, args, cwd) =>
  new Promise((resolve, reject) => {
    execFile(
      command,
      [...args],
      {
        cwd,
        timeout: COMMAND_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
        ...(command === "git" ? { env: isolatedGitEnvironment() } : {}),
      },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });

/**
 * Knows the pull requests of every tracked task folder. It reports a list only when the lookups
 * that produced it succeeded; otherwise the folder is unknown (`undefined`).
 */
export class PullRequestOwner {
  private readonly filePath: string;
  private readonly run: CommandRun;
  private readonly periodMs: number;
  private readonly minGapMs: number;
  private folders = new Map<string, FolderEntry>();
  private known = new Map<string, KnownPullRequest>();
  private units = new Map<string, PullRequestUnit>();
  private readonly seenThisRun = new Set<string>();
  private readonly pendingCommands = new Map<string, string>();
  private readonly lastStart = new Map<string, number>();
  private readonly gapTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly queue: string[] = [];
  private readonly running = new Set<string>();
  private readonly rerun = new Set<string>();
  private interval: ReturnType<typeof setInterval> | undefined;
  private idleWaiters: Array<() => void> = [];
  private usable = false;
  private readonly checks = new Set<Promise<void>>();

  constructor(private readonly options: PullRequestOwnerOptions) {
    this.filePath = join(options.userDataDir, "pull-requests.json");
    this.run = options.run ?? defaultRun;
    this.periodMs = options.periodMs ?? 600_000;
    this.minGapMs = options.minGapMs ?? 60_000;
  }

  /** Loads the saved file and starts the periodic refresh. An invalid file turns the owner off. */
  async initialize(): Promise<void> {
    try {
      const result = await readJsonWithBackup(this.filePath);
      if (result.corrupted && !result.recovered) {
        throw new Error("Saved pull requests are invalid; the original file was retained.");
      }
      if (result.value !== undefined) {
        const saved = decodeSavedFile(result.value);
        this.folders = new Map(Object.entries(saved.folders));
        this.known = new Map(Object.entries(saved.pullRequests));
      }
      this.usable = true;
    } catch (error) {
      console.warn("[pull-requests] saved pull requests are unavailable", error);
      return;
    }
    this.interval = setInterval(() => {
      for (const unit of this.units.values()) if (unit.refresh) this.enqueue(unit.path);
    }, this.periodMs);
    this.interval.unref();
  }

  dispose(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
    for (const timer of this.gapTimers.values()) clearTimeout(timer);
    this.gapTimers.clear();
  }

  setUnits(units: readonly PullRequestUnit[]): void {
    this.units = new Map(units.map((unit) => [unit.path, unit]));
    for (const unit of units) {
      if (!unit.refresh || this.seenThisRun.has(unit.path)) continue;
      this.seenThisRun.add(unit.path);
      this.enqueue(unit.path);
    }
  }

  pullRequestsFor(path: string): readonly PullRequestRecord[] | undefined {
    if (!this.usable || !this.units.has(path)) return undefined;
    const entry = this.folders.get(path);
    if (!entry?.branchLookup) return undefined;
    const records: PullRequestRecord[] = [];
    for (const url of new Set([...entry.branchLookup.urls, ...entry.createdUrls])) {
      const known = this.known.get(url);
      if (!known) return undefined;
      records.push({ url, repository: known.repository, number: known.number, state: known.state });
    }
    return records.sort((a, b) => a.repository.localeCompare(b.repository) || a.number - b.number);
  }

  observe(path: string, event: SessionDriverEvent): void {
    if (!this.usable) return;
    if (event.type === "toolStarted") {
      const command = commandOf(event.toolName, event.input);
      if (command !== undefined && runsGhPrCreate(command))
        this.pendingCommands.set(`${path}\n${event.callId}`, command);
    } else if (event.type === "toolFinished") {
      const key = `${path}\n${event.callId}`;
      const command = this.pendingCommands.get(key);
      if (command === undefined) return;
      this.pendingCommands.delete(key);
      this.recordCreated(path, createdPullRequestUrls(command, outputText(event.output)));
    } else if (
      (event.type === "runCompleted" || event.type === "runFailed") &&
      this.units.get(path)?.refresh
    ) {
      this.queueAfterRun(path);
    }
  }

  /** Resolves when nothing is queued, running or being checked. */
  async idle(): Promise<void> {
    for (;;) {
      if (this.checks.size > 0) {
        await Promise.all([...this.checks]);
        continue;
      }
      if (this.queue.length === 0 && this.running.size === 0) return;
      await new Promise<void>((resolve) => this.idleWaiters.push(resolve));
    }
  }

  private recordCreated(path: string, urls: readonly string[]): void {
    if (urls.length === 0) return;
    if (this.units.has(path)) {
      this.addCreated(path, urls);
      return;
    }
    const check: Promise<void> = isTaskFolder(path)
      .then((task) => {
        if (!task) return;
        this.addCreated(path, urls);
        this.options.onChanged();
      })
      .finally(() => this.checks.delete(check));
    this.checks.add(check);
  }

  private addCreated(path: string, urls: readonly string[]): void {
    const entry = this.folderEntry(path);
    const fresh = urls.filter((url) => !entry.createdUrls.includes(url));
    if (fresh.length === 0) return;
    const before = JSON.stringify(this.pullRequestsFor(path));
    entry.createdUrls.push(...fresh);
    this.save().catch(warnSave);
    if (JSON.stringify(this.pullRequestsFor(path)) !== before) this.options.onChanged();
    if (this.units.get(path)?.refresh) this.enqueue(path);
  }

  private queueAfterRun(path: string): void {
    if (this.gapTimers.has(path)) return;
    const wait = (this.lastStart.get(path) ?? -Infinity) + this.minGapMs - Date.now();
    if (wait <= 0) {
      this.enqueue(path);
      return;
    }
    const timer = setTimeout(() => {
      this.gapTimers.delete(path);
      this.enqueue(path);
    }, wait);
    timer.unref();
    this.gapTimers.set(path, timer);
  }

  private enqueue(path: string): void {
    if (!this.usable) return;
    if (this.running.has(path)) {
      this.rerun.add(path);
      return;
    }
    if (!this.queue.includes(path)) this.queue.push(path);
    this.pump();
  }

  private pump(): void {
    while (this.running.size < MAX_PARALLEL_REFRESHES && this.queue.length > 0) {
      const path = this.queue.shift()!;
      if (!this.units.get(path)?.refresh) continue;
      this.running.add(path);
      this.refresh(path)
        .catch((error: unknown) =>
          console.warn(`[pull-requests] refresh failed for ${path}`, error),
        )
        .finally(() => {
          this.running.delete(path);
          if (this.rerun.delete(path)) this.enqueue(path);
          this.pump();
        });
    }
    if (this.queue.length === 0 && this.running.size === 0) {
      const waiters = this.idleWaiters;
      this.idleWaiters = [];
      for (const resolve of waiters) resolve();
    }
  }

  private async refresh(path: string): Promise<void> {
    this.lastStart.set(path, Date.now());
    const entry = this.folderEntry(path);
    const before = JSON.stringify(this.pullRequestsFor(path));
    let wrote = false;

    const branchUrls = new Set<string>();
    try {
      const branch = (await this.run("git", ["branch", "--show-current"], path)).trim();
      if (!branch) throw new Error("detached HEAD");
      const items = parsePullRequestList(
        await this.run(
          "gh",
          [
            "pr",
            "list",
            "--head",
            branch,
            "--state",
            "all",
            "--limit",
            "100",
            "--json",
            VIEW_FIELDS,
          ],
          path,
        ),
      );
      const checkedAt = new Date().toISOString();
      for (const item of items) {
        this.known.set(item.url, { ...item.known, checkedAt });
        branchUrls.add(item.url);
      }
      entry.branchLookup = { branch, urls: [...branchUrls], checkedAt };
      wrote = true;
    } catch {
      // keep the last known lookup
    }

    for (const url of [...entry.createdUrls]) {
      if (branchUrls.has(url) || this.known.get(url)?.state === "merged") continue;
      try {
        const item = parsePullRequestItem(
          JSON.parse(await this.run("gh", ["pr", "view", url, "--json", VIEW_FIELDS], path)),
        );
        if (item.url.toLowerCase() !== url.toLowerCase()) throw new Error("wrong pull request");
        if (item.url !== url) {
          const at = entry.createdUrls.indexOf(url);
          if (entry.createdUrls.includes(item.url)) entry.createdUrls.splice(at, 1);
          else entry.createdUrls[at] = item.url;
        }
        this.known.set(item.url, { ...item.known, checkedAt: new Date().toISOString() });
        wrote = true;
      } catch {
        // keep the last known state
      }
    }

    if (!wrote) return;
    await this.save();
    if (JSON.stringify(this.pullRequestsFor(path)) !== before) this.options.onChanged();
  }

  private folderEntry(path: string): FolderEntry {
    let entry = this.folders.get(path);
    if (!entry) {
      entry = { createdUrls: [] };
      this.folders.set(path, entry);
    }
    return entry;
  }

  private async save(): Promise<void> {
    if (!this.usable) return;
    const saved: SavedFile = {
      version: 1,
      folders: Object.fromEntries(this.folders),
      pullRequests: Object.fromEntries(this.known),
    };
    await writeFileAtomicQueued(this.filePath, `${JSON.stringify(saved)}\n`, decodeSavedFile);
  }
}

const VIEW_FIELDS = "number,url,state,isDraft";

function warnSave(error: unknown): void {
  console.warn("[pull-requests] could not save pull requests", error);
}

function commandOf(toolName: string, input: unknown): string | undefined {
  if (toolName !== "bash" || !isRecord(input)) return undefined;
  return typeof input.command === "string" ? input.command : undefined;
}

function outputText(output: unknown): string {
  if (!isRecord(output) || !Array.isArray(output.content)) return "";
  return output.content
    .filter((item) => isRecord(item) && item.type === "text" && typeof item.text === "string")
    .map((item) => (item as { text: string }).text)
    .join("\n");
}

function parsePullRequestList(stdout: string) {
  const parsed: unknown = JSON.parse(stdout);
  if (!Array.isArray(parsed)) throw new Error("gh pr list returned no list");
  return parsed.map((item) => parsePullRequestItem(item));
}

function parsePullRequestItem(value: unknown) {
  if (
    !isRecord(value) ||
    !Number.isInteger(value.number) ||
    typeof value.url !== "string" ||
    typeof value.state !== "string" ||
    typeof value.isDraft !== "boolean"
  ) {
    throw new Error("gh returned an unexpected pull request");
  }
  const parsedUrl = parsePullRequestUrl(value.url);
  const state: PullRequestState | undefined =
    value.state === "MERGED"
      ? "merged"
      : value.state === "CLOSED"
        ? "closed"
        : value.state === "OPEN"
          ? value.isDraft
            ? "draft"
            : "open"
          : undefined;
  if (!parsedUrl || !state) {
    throw new Error("gh returned an unexpected pull request");
  }
  return {
    url: value.url,
    known: { repository: parsedUrl.repository, number: parsedUrl.number, state },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeSavedFile(value: unknown): SavedFile {
  const fail = (): never => {
    throw new Error("Saved pull requests are invalid or unsupported; original data retained.");
  };
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !isRecord(value.folders) ||
    !isRecord(value.pullRequests)
  ) {
    return fail();
  }
  const isUrls = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((s) => typeof s === "string" && parsePullRequestUrl(s));
  const folders: Record<string, FolderEntry> = {};
  for (const [path, raw] of Object.entries(value.folders)) {
    if (!isAbsolute(path) || !isRecord(raw) || !isUrls(raw.createdUrls)) return fail();
    const lookup = raw.branchLookup;
    if (lookup !== undefined) {
      if (
        !isRecord(lookup) ||
        typeof lookup.branch !== "string" ||
        lookup.branch === "" ||
        lookup.branch !== lookup.branch.trim() ||
        !isUrls(lookup.urls) ||
        !isIsoTime(lookup.checkedAt)
      ) {
        return fail();
      }
      folders[path] = {
        createdUrls: raw.createdUrls,
        branchLookup: { branch: lookup.branch, urls: lookup.urls, checkedAt: lookup.checkedAt },
      };
    } else {
      folders[path] = { createdUrls: raw.createdUrls };
    }
  }
  const pullRequests: Record<string, KnownPullRequest> = {};
  for (const [url, raw] of Object.entries(value.pullRequests)) {
    const parsed = parsePullRequestUrl(url);
    if (
      !parsed ||
      !isRecord(raw) ||
      raw.repository !== parsed.repository ||
      raw.number !== parsed.number ||
      !STATES.includes(raw.state as PullRequestState) ||
      !isIsoTime(raw.checkedAt)
    ) {
      return fail();
    }
    pullRequests[url] = {
      repository: raw.repository,
      number: raw.number as number,
      state: raw.state as PullRequestState,
      checkedAt: raw.checkedAt,
    };
  }
  return { version: 1, folders, pullRequests };
}

function isIsoTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}
