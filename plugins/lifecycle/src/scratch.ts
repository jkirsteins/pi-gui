import path from "node:path";

/**
 * The scratch folder of a worktree pi-gui made: the same path with its `worktrees` folder replaced
 * by `scratch`, so `<data>/worktrees/<project>/<name>` gets `<data>/scratch/<project>/<name>`.
 * pi-gui deletes it when it removes the worktree. Any other checkout has none.
 */
export function scratchDirOf(worktreeRoot: string): string | undefined {
  const parts = worktreeRoot.split(path.sep);
  const at = parts.length - 3;
  if (at < 0 || parts[at] !== "worktrees") return undefined;
  return [...parts.slice(0, at), "scratch", ...parts.slice(at + 1)].join(path.sep);
}

/** The Task state line that names the scratch folder, for a worktree that has one. */
export function scratchLine(worktreeRoot: string): string | undefined {
  const folder = scratchDirOf(worktreeRoot);
  return folder
    ? `- Scratch folder: ${folder} (for spikes, clones and temporary files; pi-gui deletes it with the worktree)`
    : undefined;
}
