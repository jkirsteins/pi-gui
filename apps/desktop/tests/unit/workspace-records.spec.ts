import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { WorkspaceCatalogEntry, WorktreeCatalogEntry } from "@pi-gui/catalogs";
import { buildWorkspaceRecords } from "../../electron/application/app-store-utils";

const now = "2026-01-01T00:00:00.000Z";

function folder(workspaceId: string, path: string): WorkspaceCatalogEntry {
  return { workspaceId, path, displayName: workspaceId, lastOpenedAt: now, sortOrder: 0 };
}

function row(workspaceId: string, path: string, kind: "primary" | "linked"): WorktreeCatalogEntry {
  return {
    worktreeId: `${workspaceId}:${path}`,
    workspaceId,
    path,
    displayName: path,
    kind,
    status: "ready",
    createdAt: now,
    updatedAt: now,
  };
}

function build(workspaces: WorkspaceCatalogEntry[], worktrees: WorktreeCatalogEntry[]) {
  return buildWorkspaceRecords(
    workspaces,
    worktrees,
    [],
    new Map(),
    new Map(),
    () => undefined,
    new Map(),
    new Map(),
    new Map(),
    new Map(),
    () => undefined,
    () => undefined,
  );
}

test("a folder with its own primary worktree row is a git repository", () => {
  const [record] = build([folder("repo", "/tmp/repo")], [row("repo", "/tmp/repo", "primary")]);
  expect(record?.isGitRepository).toBe(true);
});

test("a folder without worktree rows is not a git repository", () => {
  const [record] = build([folder("plain", "/tmp/plain")], []);
  expect(record?.isGitRepository).toBe(false);
});

test("a linked worktree folder is a git repository", () => {
  const records = build(
    [folder("repo", "/tmp/repo"), folder("wt", "/tmp/wt")],
    [row("repo", "/tmp/repo", "primary"), row("repo", "/tmp/wt", "linked")],
  );
  const linked = records.find((record) => record.id === "wt");
  expect(linked?.kind).toBe("worktree");
  expect(linked?.isGitRepository).toBe(true);
});

test("a folder with openspec/config.yaml uses OpenSpec", () => {
  const dir = mkdtempSync(join(tmpdir(), "workspace-openspec-"));
  const plain = mkdtempSync(join(tmpdir(), "workspace-plain-"));
  mkdirSync(join(dir, "openspec"));
  writeFileSync(join(dir, "openspec", "config.yaml"), "schema: spec-driven\n");
  const records = build([folder("spec", dir), folder("plain", plain)], []);
  expect(records.find((record) => record.id === "spec")?.usesOpenSpec).toBe(true);
  expect(records.find((record) => record.id === "plain")?.usesOpenSpec).toBe(false);
});
