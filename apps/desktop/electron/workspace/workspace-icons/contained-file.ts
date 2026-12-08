import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { join, sep } from "node:path";

/**
 * The project file at `relativePath`, but only when no part of its path inside the project is a
 * symlink: its real path must equal `projectReal` joined with the relative path.
 */
async function projectFilePath(
  projectReal: string,
  relativePath: string,
): Promise<string | undefined> {
  const path = join(projectReal, relativePath);
  if (!path.startsWith(projectReal + sep)) return undefined;
  return (await realpath(path)) === path ? path : undefined;
}

/**
 * The size of a regular, non-empty project file within `maxBytes`, or undefined when the file is
 * missing, a symlink (anywhere inside the project), not a regular file or too large.
 */
export async function projectFileSize(
  projectReal: string,
  relativePath: string,
  maxBytes: number,
): Promise<number | undefined> {
  try {
    const path = await projectFilePath(projectReal, relativePath);
    if (!path) return undefined;
    const info = await lstat(path);
    return info.isFile() && info.size > 0 && info.size <= maxBytes ? info.size : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reads a regular project file of at most `maxBytes` under the same symlink rule. The open never
 * follows a final symlink and never waits on a FIFO or device. Returns undefined for a file that
 * is not acceptable; filesystem errors are thrown.
 */
export async function readProjectFile(
  projectReal: string,
  relativePath: string,
  maxBytes: number,
): Promise<Buffer | undefined> {
  const path = await projectFilePath(projectReal, relativePath);
  if (!path || !(await lstat(path)).isFile()) return undefined;
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size === 0 || info.size > maxBytes) return undefined;
    const bytes = await handle.readFile();
    return bytes.length <= maxBytes ? bytes : undefined;
  } finally {
    await handle.close();
  }
}
