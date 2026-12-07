import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { sep } from "node:path";

export interface ReadPinnedFileOptions {
  /** When set, the file must be inside this folder once symlinks are resolved. */
  readonly containedIn?: string;
  readonly maxBytes: number;
  /** Runs between the first containment check and the open; tests use it to swap the file. */
  readonly beforeOpen?: (path: string) => Promise<void>;
  /** Replaces reading from the verified handle; tests use it to simulate read errors. */
  readonly readFile?: (path: string) => Promise<Buffer>;
}

const inside = (path: string, root: string) => path.startsWith(root + sep);

/**
 * Reads a regular file through one open handle. Containment is verified against that handle (the
 * path must still resolve inside the folder to the same file), so replacing the path between a
 * check and the open cannot redirect the read. Returns undefined for a file that is not
 * acceptable; filesystem errors are thrown.
 */
export async function readPinnedFile(
  path: string,
  options: ReadPinnedFileOptions,
): Promise<Buffer | undefined> {
  const root = options.containedIn === undefined ? undefined : await realpath(options.containedIn);
  if (root !== undefined && !inside(await realpath(path), root)) return undefined;
  await options.beforeOpen?.(path);
  // A FIFO or device would block an open, so only a regular file is opened, and without waiting.
  if (!(await lstat(await realpath(path))).isFile()) return undefined;
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.size === 0 || opened.size > options.maxBytes) return undefined;
    if (root !== undefined) {
      const real = await realpath(path);
      if (!inside(real, root)) return undefined;
      const current = await lstat(real);
      if (current.dev !== opened.dev || current.ino !== opened.ino) return undefined;
    }
    const bytes = options.readFile ? await options.readFile(path) : await handle.readFile();
    return bytes.length <= options.maxBytes ? bytes : undefined;
  } finally {
    await handle.close();
  }
}
