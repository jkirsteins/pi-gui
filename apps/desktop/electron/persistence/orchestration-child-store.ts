import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import { readJsonWithBackup, writeFileAtomicQueued } from "./atomic-file-write";
import { decodePersistedOrchestrationChild } from "./app-store-persistence";

const CHILD_FILE_VERSION = 1;
const CHILD_FILE_SUFFIX = ".json";

/** One file per orchestration child, so a save only writes the children that changed. */
export class OrchestrationChildStore {
  private readonly directory: string;
  /** The last object passed to `save` (or loaded) per id: the cheap equality fast path. */
  private readonly savedInput = new Map<string, OrchestrationChildThread>();
  /** The decoded form last written (or loaded) per id: what is on disk. */
  private readonly savedDecoded = new Map<string, OrchestrationChildThread>();
  /** The latest write started per id, until it settles. */
  private readonly inFlight = new Map<string, Promise<void>>();

  constructor(userDataDir: string) {
    this.directory = join(userDataDir, "orchestration-children");
  }

  /** Reads every child file, recovering from `.bak`. Throws on a file it cannot use; never changes files. */
  async load(): Promise<OrchestrationChildThread[]> {
    let names: string[];
    try {
      names = await readdir(this.directory);
    } catch (error) {
      if (isMissingFileError(error)) return [];
      throw error;
    }
    // A primary may be missing while its `.bak` remains (a crash while the writer replaced it).
    const primaries = new Set(
      names.flatMap((name) =>
        name.endsWith(CHILD_FILE_SUFFIX)
          ? [name]
          : name.endsWith(`${CHILD_FILE_SUFFIX}.bak`)
            ? [name.slice(0, -".bak".length)]
            : [],
      ),
    );
    const children = await Promise.all(
      [...primaries]
        .map(async (name) => {
          const filePath = join(this.directory, name);
          const result = await readJsonWithBackup(filePath);
          if (result.value === undefined) {
            throw new Error(
              `Invalid orchestration child file ${filePath}; original data was retained. Repair or restore it before continuing.`,
            );
          }
          const child = decodeChildFile(result.value, filePath);
          if (fileNameOf(child.id) !== name) {
            throw new Error(
              `Orchestration child file ${filePath} holds child ${child.id}; original data was retained.`,
            );
          }
          return child;
        }),
    );
    children.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    this.savedInput.clear();
    this.savedDecoded.clear();
    for (const child of children) {
      this.savedInput.set(child.id, child);
      this.savedDecoded.set(child.id, child);
    }
    return children;
  }

  /**
   * Writes the children whose saved form differs from the last saved or loaded one, and waits
   * for every write of these children still in flight. Returns the ids it wrote.
   */
  async save(children: readonly OrchestrationChildThread[]): Promise<readonly string[]> {
    const ids: string[] = [];
    const waits: Promise<void>[] = [];
    for (const child of children) {
      const input = this.savedInput.get(child.id);
      if (input !== undefined && (input === child || sameJson(input, child))) {
        const pending = this.inFlight.get(child.id);
        if (pending) waits.push(pending);
        continue;
      }
      const decoded = decodePersistedOrchestrationChild(child, child.id);
      this.savedInput.set(child.id, child);
      const onDisk = this.savedDecoded.get(child.id);
      if (onDisk !== undefined && sameJson(onDisk, decoded)) {
        const pending = this.inFlight.get(child.id);
        if (pending) waits.push(pending);
        continue;
      }
      this.savedDecoded.set(child.id, decoded);
      ids.push(child.id);
      waits.push(
        this.startWrite(
          child.id,
          `${JSON.stringify({ version: CHILD_FILE_VERSION, child: decoded })}\n`,
        ),
      );
    }
    await settleAll(waits);
    return ids;
  }

  /** Joins the path's write queue in this tick, so writes land in call order. */
  private startWrite(id: string, contents: string): Promise<void> {
    const write: Promise<void> = writeFileAtomicQueued(
      join(this.directory, fileNameOf(id)),
      contents,
      (value) => decodeChildFile(value, id),
      { validateExistingOnce: true },
    )
      .catch((error: unknown) => {
        if (this.inFlight.get(id) === write) {
          // Forget what is on disk, so the next save writes this child again.
          this.savedInput.delete(id);
          this.savedDecoded.delete(id);
        }
        throw error;
      })
      .finally(() => {
        if (this.inFlight.get(id) === write) this.inFlight.delete(id);
      });
    this.inFlight.set(id, write);
    return write;
  }
}

/** Waits for every promise, then throws the first rejection. */
export async function settleAll(promises: readonly Promise<unknown>[]): Promise<void> {
  const results = await Promise.allSettled(promises);
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}

function fileNameOf(childId: string): string {
  return `${encodeURIComponent(childId)}${CHILD_FILE_SUFFIX}`;
}

function decodeChildFile(value: unknown, path: string): OrchestrationChildThread {
  const record =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
  if (
    !record ||
    Array.isArray(record) ||
    record.version !== CHILD_FILE_VERSION ||
    Object.keys(record).some((key) => key !== "version" && key !== "child")
  ) {
    throw new Error(`Invalid orchestration child file ${path}; original data was retained.`);
  }
  return decodePersistedOrchestrationChild(record.child, path);
}

/** True when both values give the same JSON: an `undefined` property counts as absent, key order is ignored. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => sameJson(item, b[index]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  let leftCount = 0;
  for (const key of Object.keys(left)) {
    if (left[key] === undefined) continue;
    leftCount += 1;
    if (!sameJson(left[key], right[key])) return false;
  }
  let rightCount = 0;
  for (const key of Object.keys(right)) if (right[key] !== undefined) rightCount += 1;
  return leftCount === rightCount;
}

function isMissingFileError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
