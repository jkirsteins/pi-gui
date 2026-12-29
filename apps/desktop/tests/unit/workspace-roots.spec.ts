import { expect, test } from "@playwright/test";
import { resolveRepoWorkspaceId } from "../../contracts/workspace-roots";

const primary = (path: string) => ({ id: path, path });
const worktree = (path: string, rootWorkspaceId: string) => ({ id: path, path, rootWorkspaceId });

const workspaces = [
  worktree("/wt/repo/a", "/src/repo"),
  primary("/src/repo"),
  worktree("/wt/repo/b", "/src/repo"),
  primary("/src/other"),
  worktree("/wt/gone/long-name", "/src/gone"),
  worktree("/wt/gone/x", "/src/gone"),
];

test("every workspace of one repository resolves to the repository's workspace", () => {
  for (const id of ["/src/repo", "/wt/repo/a", "/wt/repo/b"]) {
    expect(resolveRepoWorkspaceId(workspaces, id), id).toBe("/src/repo");
  }
  expect(resolveRepoWorkspaceId(workspaces, "/src/other")).toBe("/src/other");
  // The repository's own workspace is not listed: its worktrees are not tied together.
  for (const id of ["/wt/gone/long-name", "/wt/gone/x"]) {
    expect(resolveRepoWorkspaceId(workspaces, id), id).toBe(id);
  }
  expect(resolveRepoWorkspaceId(workspaces, "/not/listed")).toBe("/not/listed");
  expect(resolveRepoWorkspaceId(workspaces, undefined)).toBeUndefined();
});

test("resolving every workspace walks the list of workspaces once", () => {
  let walks = 0;
  // Each walk of the list reads its first workspace once.
  const watched = new Proxy([...workspaces], {
    get(target, property, receiver): unknown {
      if (property === "0") walks += 1;
      return Reflect.get(target, property, receiver);
    },
  });
  const roots = workspaces.map((workspace) => resolveRepoWorkspaceId(watched, workspace.id));
  expect(roots).toEqual([
    "/src/repo",
    "/src/repo",
    "/src/repo",
    "/src/other",
    "/wt/gone/long-name",
    "/wt/gone/x",
  ]);
  expect(walks).toBe(1);
});
