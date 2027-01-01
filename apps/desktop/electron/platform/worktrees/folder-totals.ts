import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** The APFS tool that marks a folder to keep a running total (-M) and reads it (-S). */
export const APFS_UTIL = "/System/Library/Filesystems/apfs.fs/Contents/Resources/apfs.util";

const execFileAsync = promisify(execFile);

export interface FolderTotalOptions {
  readonly run?: (file: string, args: readonly string[]) => Promise<string>;
  readonly platform?: NodeJS.Platform;
}

const runTool = async (file: string, args: readonly string[]) =>
  (await execFileAsync(file, [...args], { timeout: 5_000 })).stdout;

/**
 * Asks the file system to keep a running total of everything under a folder. The folder must be
 * empty. macOS on APFS only: false when it cannot be done, and the folder is then left as it is.
 */
export async function keepFolderTotal(
  path: string,
  { run = runTool, platform = process.platform }: FolderTotalOptions = {},
): Promise<boolean> {
  if (platform !== "darwin") return false;
  return run(APFS_UTIL, ["-M", path]).then(
    () => true,
    () => false,
  );
}

/**
 * The bytes under a folder that keeps a running total: one cheap call. Never call this for a
 * folder that keeps none, because the tool then walks the whole tree.
 */
export async function readFolderTotal(
  path: string,
  { run = runTool, platform = process.platform }: FolderTotalOptions = {},
): Promise<number | undefined> {
  if (platform !== "darwin") return undefined;
  return run(APFS_UTIL, ["-S", path]).then(parseFolderTotal, () => undefined);
}

export function parseFolderTotal(output: string): number | undefined {
  const match = /^physical size:\s*(\d+)\s*$/m.exec(output);
  return match ? Number(match[1]) : undefined;
}
