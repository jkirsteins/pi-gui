import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { syncAndListWorktrees } from "../../electron/workspace/app-store-worktree";

test("task worktrees are not inspected", async () => {
  const inspected: string[] = [];
  const refreshed: string[] = [];
  const store = {
    worktreeManager: {
      inspectWorkspace: async ({ path }: { path: string }) => {
        inspected.push(path);
        return { canonicalPath: path, commonDir: join(path, ".git") };
      },
      refreshWorktrees: async ({ path }: { path: string }) => {
        refreshed.push(path);
      },
    },
    isAppWorktreePath: async (path: string) => path.startsWith("/wt/"),
    catalogStore: {
      worktrees: {
        replaceWorkspaceWorktrees: async () => undefined,
        listWorktrees: async () => ({ worktrees: [] }),
      },
    },
  };
  const paths = ["/repo", "/wt/a", "/wt/b", "/wt/c", "/wt/d", "/wt/e"];
  const workspaces = paths.map((path, sortOrder) => ({
    workspaceId: path,
    path,
    displayName: path,
    sortOrder,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
  }));

  await syncAndListWorktrees(store as never, workspaces);

  expect(inspected).toEqual(["/repo"]);
  expect(refreshed).toEqual(["/repo"]);
});
