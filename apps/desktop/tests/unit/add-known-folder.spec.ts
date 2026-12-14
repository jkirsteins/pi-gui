import { mkdir, mkdtemp, realpath, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createWorkspaceOwner } from "../../electron/workspace/app-store-workspace";

test("adding a known folder through a symlink reads no session files", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "add-known-folder-")));
  const folder = join(root, "project");
  const alias = join(root, "alias");
  await mkdir(folder);
  await symlink(folder, alias, "dir");

  const scanned: string[] = [];
  const refreshed: Record<string, unknown>[] = [];
  const host = {
    initialize: async () => {},
    workspaceState: () => ({
      selectedWorkspaceId: "",
      selectedSessionId: "",
      activeView: "threads",
      workspaces: [{ id: folder, path: folder, name: "project", sessions: [] }],
    }),
    driver: {
      syncWorkspace: async (path: string) => {
        scanned.push(path);
        throw new Error("scanned");
      },
    },
    refreshState: async (options: Record<string, unknown>) => {
      refreshed.push(options);
      return {};
    },
    withErrorHandling: <T>(fn: () => Promise<T>) => fn(),
    emit: () => ({}),
  };

  await createWorkspaceOwner(host as never).addWorkspace(alias);

  expect(scanned).toEqual([]);
  expect(refreshed).toHaveLength(1);
  expect(refreshed[0]).toMatchObject({ selectedWorkspaceId: folder });
});
