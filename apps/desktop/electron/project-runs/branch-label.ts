import { readFile, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";

async function gitFolderOf(folderPath: string): Promise<string | undefined> {
  let current = resolve(folderPath);
  for (;;) {
    const dotGit = join(current, ".git");
    try {
      const info = await stat(dotGit);
      if (info.isDirectory()) return dotGit;
      if (info.isFile()) {
        const text = await readFile(dotGit, "utf8");
        const target = /^gitdir:\s*(.+?)\s*$/m.exec(text)?.[1];
        if (!target) return undefined;
        return isAbsolute(target) ? target : resolve(current, target);
      }
    } catch {
      // No .git here; keep walking up.
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

export async function readBranchLabel(folderPath: string): Promise<string | undefined> {
  const gitFolder = await gitFolderOf(folderPath);
  if (!gitFolder) return undefined;
  try {
    const head = await readFile(join(gitFolder, "HEAD"), "utf8");
    return /^ref:\s*refs\/heads\/(.+?)\s*$/m.exec(head)?.[1];
  } catch {
    return undefined;
  }
}
