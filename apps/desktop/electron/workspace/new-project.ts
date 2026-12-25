import { execFile } from "node:child_process";
import { mkdir, readdir, realpath, rmdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { SessionRef } from "@pi-gui/session-driver";
import type { CreateProjectInput, NewProjectTarget } from "../../contracts/desktop-state";
import { BOOTSTRAP_FLAG } from "../../contracts/extension-flags";
import { PROJECT_BOOTSTRAP_BUILTIN_NAME } from "../runtime/runtime-config";
import { addWorkspace, type WorkspaceOwnerHost } from "./app-store-workspace";
import { beginThreadStart } from "./app-store-worktree";

const execFileAsync = promisify(execFile);

export function defaultNewProjectBaseFolder(
  projectPaths: readonly string[],
  homeDir: string,
): string {
  const counts = new Map<string, number>();
  for (const path of projectPaths) {
    const parent = dirname(path);
    counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  let best: string | undefined;
  let bestCount = 0;
  for (const [parent, count] of counts) {
    if (count > bestCount) {
      best = parent;
      bestCount = count;
    }
  }
  return best ?? join(homeDir, "Projects");
}

export async function inspectNewProjectTarget(
  baseFolder: string,
  name: string,
): Promise<NewProjectTarget> {
  const path = join(baseFolder, name.trim());
  const info = await stat(path).catch(() => undefined);
  if (!info) return { path, blocked: false };
  if (!info.isDirectory()) return { path, blocked: true };
  const entries = await readdir(path).catch(() => undefined);
  return { path, blocked: entries === undefined || entries.length > 0 };
}

export async function ensureEmptyFolder(path: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await mkdir(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  const entries = await readdir(path).catch(() => undefined);
  if (entries === undefined || entries.length > 0) {
    throw new Error(`${path} already exists and is not empty.`);
  }
}

/** The parent folders of `path` that do not exist yet, outermost first. */
async function missingParents(path: string): Promise<string[]> {
  const missing: string[] = [];
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    if (
      await stat(dir).then(
        () => true,
        () => false,
      )
    ) {
      return missing;
    }
    missing.unshift(dir);
    if (dirname(dir) === dir) return missing;
  }
}

/** Removes the given folders, deepest first. `rmdir` removes only empty folders, so one that holds anything stays. */
async function removeEmptyFolders(folders: readonly string[]): Promise<void> {
  for (const dir of [...folders].reverse()) await rmdir(dir).catch(() => undefined);
}

export async function createNewProject(
  host: WorkspaceOwnerHost,
  input: CreateProjectInput,
): Promise<SessionRef> {
  const name = input.name.trim();
  if (!name || name === "." || name === ".." || /[\\/]/.test(name)) {
    throw new Error("Enter a folder name, not a path.");
  }
  const path = join(input.baseFolder, name);
  const made = await missingParents(path);
  try {
    await mkdir(dirname(path), { recursive: true });
    await ensureEmptyFolder(path);
    await execFileAsync("git", ["init"], { cwd: path });

    await addWorkspace(host, path);
    const canonicalPath = await realpath(path);
    const workspace = host
      .workspaceState()
      .workspaces.find((entry) => entry.path === canonicalPath);
    if (!workspace) throw new Error(`Could not add ${path} as a project.`);

    host.setNewProjectBaseFolder(input.baseFolder);
    const { record } = await beginThreadStart(host, {
      rootWorkspaceId: workspace.id,
      environment: "local",
      prompt: input.description,
      ...(host.isBuiltinExtensionEnabled(PROJECT_BOOTSTRAP_BUILTIN_NAME)
        ? { appFlags: { [BOOTSTRAP_FLAG]: true } }
        : {}),
    });
    return { workspaceId: record.workspaceId, sessionId: record.sessionId };
  } catch (error) {
    await removeEmptyFolders(made);
    throw error;
  }
}
