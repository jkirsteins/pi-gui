import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import { readJsonWithBackup, writeFileAtomicQueued } from "./atomic-file-write";
import { decodePersistedOrchestrationChild } from "./app-store-persistence";

const CHILD_FILE_VERSION = 1;
const CHILD_FILE_SUFFIX = ".json";

/** One file per orchestration child, so a save only writes the children that changed. */
export class OrchestrationChildStore {
  private readonly directory: string;
  private readonly saved = new Map<string, OrchestrationChildThread>();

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
    const children = await Promise.all(
      names
        .filter((name) => name.endsWith(CHILD_FILE_SUFFIX))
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
    this.saved.clear();
    for (const child of children) this.saved.set(child.id, child);
    return children;
  }

  /** Writes the children whose persisted form differs from the last saved or loaded one. Returns their ids. */
  async save(children: readonly OrchestrationChildThread[]): Promise<readonly string[]> {
    const writes: { readonly id: string; readonly promise: Promise<void> }[] = [];
    const ids: string[] = [];
    for (const child of children) {
      const previous = this.saved.get(child.id);
      if (previous !== undefined && (previous === child || sameJson(previous, child))) continue;
      const decoded = decodePersistedOrchestrationChild(child, child.id);
      const contents = `${JSON.stringify({ version: CHILD_FILE_VERSION, child: decoded })}\n`;
      this.saved.set(child.id, child);
      ids.push(child.id);
      writes.push({
        id: child.id,
        promise: this.writeChild(child.id, contents),
      });
    }
    const results = await Promise.allSettled(writes.map((write) => write.promise));
    let failure: { readonly reason: unknown } | undefined;
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        this.saved.delete(writes[index]!.id);
        failure ??= { reason: result.reason };
      }
    });
    if (failure) throw failure.reason;
    return ids;
  }

  private async writeChild(id: string, contents: string): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    await writeFileAtomicQueued(
      join(this.directory, fileNameOf(id)),
      contents,
      (value) => decodeChildFile(value, id),
      { validateExistingOnce: true },
    );
  }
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
