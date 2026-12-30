import type { SessionCatalogEntry } from "@pi-gui/catalogs";
import { expect, test } from "@playwright/test";
import type { WorkspaceRecord } from "../../contracts/desktop-state";
import {
  resolveSelectedSessionIdFromCatalog,
  startupSelection,
} from "../../electron/workspace/startup-selection";

function entry(workspaceId: string, sessionId: string, archivedAt?: string): SessionCatalogEntry {
  return {
    sessionRef: { workspaceId, sessionId },
    workspaceId,
    title: sessionId,
    updatedAt: "2026-01-01T00:00:00.000Z",
    status: "idle",
    ...(archivedAt ? { archivedAt } : {}),
  };
}

function workspace(
  id: string,
  kind: WorkspaceRecord["kind"],
  sessions: Array<{ id: string; archivedAt?: string }>,
  rootWorkspaceId?: string,
): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind,
    isGitRepository: true,
    usesOpenSpec: false,
    ...(rootWorkspaceId ? { rootWorkspaceId } : {}),
    sessions,
  } as unknown as WorkspaceRecord;
}

const archivedAt = "2026-02-01T00:00:00.000Z";

test("archived worktree thread resolves to the root project's New thread screen", () => {
  const workspaces = [
    workspace("root", "primary", [{ id: "open" }]),
    workspace("tree", "worktree", [{ id: "done", archivedAt }], "root"),
  ];
  expect(
    startupSelection({ selectedWorkspaceId: "tree", selectedSessionId: "done" }, workspaces),
  ).toEqual({ selectedWorkspaceId: "root", selectedSessionId: "", activeView: "new-thread" });
});

test("open saved thread is kept", () => {
  const workspaces = [workspace("root", "primary", [{ id: "old", archivedAt }, { id: "open" }])];
  const saved = { selectedWorkspaceId: "root", selectedSessionId: "open" };
  const result = startupSelection(saved, workspaces);
  expect(result).toMatchObject(saved);
  expect(result.activeView).toBeUndefined();
});

test("fallback skips archived threads", () => {
  const sessions = [entry("w", "a", archivedAt), entry("w", "b")];
  expect(resolveSelectedSessionIdFromCatalog("w", "missing", sessions)).toBe("b");
});

test("fallback selects nothing when every thread is archived", () => {
  const sessions = [entry("w", "a", archivedAt), entry("w", "b", archivedAt)];
  expect(resolveSelectedSessionIdFromCatalog("w", "missing", sessions)).toBe("");
});

test("archived thread chosen on purpose is kept", () => {
  const sessions = [entry("w", "a", archivedAt), entry("w", "b")];
  expect(resolveSelectedSessionIdFromCatalog("w", "a", sessions)).toBe("a");
});

test("fallback skips a thread waiting to be archived", () => {
  const sessions = [entry("w", "lead")];
  expect(resolveSelectedSessionIdFromCatalog("w", "", sessions, (id) => id === "lead")).toBe("");
  expect(resolveSelectedSessionIdFromCatalog("w", "lead", sessions, (id) => id === "lead")).toBe(
    "lead",
  );
});
