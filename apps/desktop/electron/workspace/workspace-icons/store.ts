import { createHash } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readJsonWithBackup, writeFileAtomicQueued } from "../../persistence/atomic-file-write";
import type { NormalizedIcon } from "./normalize";

export type WorkspaceIconStatus = "icon" | "none" | "hidden";

export interface WorkspaceIconEntry {
  readonly status: WorkspaceIconStatus;
  /** Name of the stored copy inside the icons folder; present only for `icon`. */
  readonly file?: string;
  /** Project-relative path the icon was copied from; shown for diagnostics only. */
  readonly sourcePath?: string;
  readonly detectedAt: string;
}

interface WorkspaceIconsFile {
  readonly version: 1;
  readonly entries: Readonly<Record<string, WorkspaceIconEntry>>;
}

const FILE_NAME_PATTERN = /^[a-f0-9]{12}-[a-f0-9]{12}\.(png|svg)$/;

/**
 * The outcome of icon detection per workspace and the stored icon files. Everything lives in the
 * app's user data; nothing is ever written into a project folder.
 */
export class WorkspaceIconStore {
  readonly iconsDirectory: string;
  private readonly filePath: string;
  private entries = new Map<string, WorkspaceIconEntry>();
  private loaded = false;
  private mutations: Promise<void> = Promise.resolve();

  constructor(userDataDir: string) {
    this.filePath = join(userDataDir, "workspace-icons.json");
    this.iconsDirectory = join(userDataDir, "workspace-icons");
  }

  /** Reads the saved outcomes. Rejects without touching the file when it is invalid. */
  async load(): Promise<void> {
    const result = await readJsonWithBackup(this.filePath);
    if (result.corrupted && !result.recovered) {
      throw new Error("Workspace icon metadata is invalid; the original file was retained.");
    }
    this.entries = new Map(
      result.value === undefined
        ? []
        : Object.entries(decodeWorkspaceIconsFile(result.value).entries),
    );
    this.loaded = true;
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  get(workspaceId: string): WorkspaceIconEntry | undefined {
    return this.entries.get(workspaceId);
  }

  setIcon(workspaceId: string, icon: NormalizedIcon, sourcePath: string): Promise<void> {
    return this.mutate(async () => {
      const file = `${iconFileVersion(workspaceId, icon.bytes)}.${icon.extension}`;
      await mkdir(this.iconsDirectory, { recursive: true });
      const target = join(this.iconsDirectory, file);
      const temporary = `${target}.${process.pid}.tmp`;
      await writeFile(temporary, icon.bytes);
      await rename(temporary, target);
      await this.commit(workspaceId, {
        status: "icon",
        file,
        sourcePath,
        detectedAt: new Date().toISOString(),
      });
    });
  }

  /** Forgets a project's outcome and its stored icon file. */
  remove(workspaceId: string): Promise<void> {
    return this.mutate(async () => {
      if (this.entries.has(workspaceId)) await this.commit(workspaceId, undefined);
    });
  }

  setHidden(workspaceId: string): Promise<void> {
    return this.mutate(() =>
      this.commit(workspaceId, { status: "hidden", detectedAt: new Date().toISOString() }),
    );
  }

  /**
   * Runs one change at a time: each reads the entries, writes the file and deletes an old icon
   * file before the next one starts, so concurrent changes cannot undo each other.
   */
  private mutate(change: () => Promise<void>): Promise<void> {
    const run = this.mutations.then(change);
    this.mutations = run.catch(() => undefined);
    return run;
  }

  async readIcon(
    workspaceId: string,
  ): Promise<{ readonly bytes: Buffer; readonly contentType: string } | undefined> {
    const entry = this.entries.get(workspaceId);
    if (entry?.status !== "icon" || !entry.file || !FILE_NAME_PATTERN.test(entry.file)) {
      return undefined;
    }
    try {
      return {
        bytes: await readFile(join(this.iconsDirectory, entry.file)),
        contentType: entry.file.endsWith(".svg") ? "image/svg+xml" : "image/png",
      };
    } catch {
      return undefined;
    }
  }

  private async commit(workspaceId: string, entry: WorkspaceIconEntry | undefined): Promise<void> {
    const previous = this.entries.get(workspaceId);
    const next = new Map(this.entries);
    if (entry) next.set(workspaceId, entry);
    else next.delete(workspaceId);
    const state: WorkspaceIconsFile = { version: 1, entries: Object.fromEntries(next) };
    await writeFileAtomicQueued(
      this.filePath,
      `${JSON.stringify(state)}\n`,
      decodeWorkspaceIconsFile,
    );
    this.entries = next;
    if (previous?.file && previous.file !== entry?.file) {
      await unlink(join(this.iconsDirectory, previous.file)).catch(() => undefined);
    }
  }
}

export function decodeWorkspaceIconsFile(value: unknown): WorkspaceIconsFile {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => key !== "version" && key !== "entries") ||
    value.version !== 1 ||
    !isRecord(value.entries)
  ) {
    throw new Error("Workspace icon metadata is invalid or unsupported; original data retained.");
  }
  const entries: Record<string, WorkspaceIconEntry> = {};
  for (const [workspaceId, raw] of Object.entries(value.entries)) {
    entries[workspaceId] = decodeEntry(raw);
  }
  return { version: 1, entries };
}

function decodeEntry(raw: unknown): WorkspaceIconEntry {
  const invalid = () =>
    new Error("Workspace icon metadata has an invalid entry; original data retained.");
  if (
    !isRecord(raw) ||
    Object.keys(raw).some((key) => !["status", "file", "sourcePath", "detectedAt"].includes(key)) ||
    (raw.status !== "icon" && raw.status !== "none" && raw.status !== "hidden") ||
    typeof raw.detectedAt !== "string" ||
    (raw.sourcePath !== undefined && typeof raw.sourcePath !== "string")
  ) {
    throw invalid();
  }
  if (raw.status === "icon") {
    if (typeof raw.file !== "string" || !FILE_NAME_PATTERN.test(raw.file)) throw invalid();
  } else if (raw.file !== undefined) {
    throw invalid();
  }
  return {
    status: raw.status,
    detectedAt: raw.detectedAt,
    ...(typeof raw.file === "string" ? { file: raw.file } : {}),
    ...(typeof raw.sourcePath === "string" ? { sourcePath: raw.sourcePath } : {}),
  };
}

export function iconFileVersion(workspaceId: string, bytes: Buffer): string {
  return `${digest(workspaceId)}-${digest(bytes)}`;
}

function digest(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
