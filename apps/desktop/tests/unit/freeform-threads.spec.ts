import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { WorkspaceCatalogEntry, WorktreeCatalogEntry } from "@pi-gui/catalogs";
import { markFreeform } from "../../../../plugins/lifecycle/src/freeform";
import { childThreadLinksOf, type OrchestrationChildThread } from "../../contracts/desktop-state";
import { readOnlyEntryOf, taskThreadsOf } from "../../contracts/task-threads";
import { buildWorkspaceRecords } from "../../electron/application/app-store-utils";
import { workerRoleOfChild } from "../../electron/orchestration/worker-role";

const now = "2026-01-01T00:00:00.000Z";

function folders() {
  const root = mkdtempSync(join(tmpdir(), "pi-gui-freeform-"));
  return ["P", "F", "L1", "L2"].map((name) => {
    const path = join(root, name);
    mkdirSync(join(path, "openspec"), { recursive: true });
    writeFileSync(join(path, "openspec", "config.yaml"), "schema: spec-driven\n");
    if (name !== "P") {
      const gitDir = join(root, "P", ".git", "worktrees", name);
      mkdirSync(gitDir, { recursive: true });
      writeFileSync(join(path, ".git"), `gitdir: ${gitDir}\n`);
    }
    return { name, path };
  });
}

function child(workspaceId: string, name: string, goal: string): OrchestrationChildThread {
  return {
    id: `${workspaceId}-${name}`,
    parentWorkspaceId: workspaceId,
    parentSessionId: "lead",
    childWorkspaceId: workspaceId,
    childSessionId: name,
    title: name,
    goal,
    status: "running",
  } as OrchestrationChildThread;
}

function build(entries: ReturnType<typeof folders>, lifecycleOn: boolean) {
  const catalog: WorkspaceCatalogEntry[] = entries.map(({ name, path }, sortOrder) => ({
    workspaceId: name,
    path,
    displayName: name,
    lastOpenedAt: now,
    sortOrder,
  }));
  const worktrees: WorktreeCatalogEntry[] = entries.map(({ name, path }) => ({
    worktreeId: `P:${path}`,
    workspaceId: "P",
    path,
    displayName: name,
    kind: name === "P" ? "primary" : "linked",
    status: "ready",
    createdAt: now,
    updatedAt: now,
  }));
  const sessions = ["F", "L1"].flatMap((workspaceId) =>
    ["lead", "implementer", "helper"].map((sessionId) => ({
      workspaceId,
      sessionRef: { workspaceId, sessionId },
      title: sessionId,
      updatedAt: now,
      status: "idle" as const,
    })),
  );
  const workspaces = buildWorkspaceRecords(
    catalog,
    worktrees,
    sessions as never,
    new Map(),
    new Map(),
    new Map(),
    new Map(),
    new Map(),
    new Map(),
    () => undefined,
    () => undefined,
    lifecycleOn,
  );
  const children = ["F", "L1"].flatMap((workspaceId) => [
    child(workspaceId, "implementer", "Role: implementer | Effort: medium | Task: Fix it"),
    child(workspaceId, "helper", "Look at the logs"),
  ]);
  const childThreadLinks = childThreadLinksOf(children, [], workerRoleOfChild(workspaces));
  return { workspaces, childThreadLinks, workflows: [] };
}

test("threads of a Freeform worktree, and of every worktree while the lifecycle is off, are normal threads", () => {
  const entries = folders();
  markFreeform(entries.find((entry) => entry.name === "F")!.path);
  expect(existsSync(join(entries[0]!.path, ".git", "worktrees", "F", "pi-gui-freeform"))).toBe(
    true,
  );
  const freeformOf = (state: ReturnType<typeof build>) =>
    Object.fromEntries(
      state.workspaces.map((workspace) => [workspace.id, workspace.freeform === true]),
    );
  const rolesOf = (state: ReturnType<typeof build>) =>
    Object.fromEntries(state.childThreadLinks.map((link) => [link.id, link.role]));
  const readOnly = (state: ReturnType<typeof build>, workspaceId: string, sessionId: string) =>
    readOnlyEntryOf(state, { workspaceId, sessionId })?.thread;
  const pills = (state: ReturnType<typeof build>, workspaceId: string) =>
    taskThreadsOf(state, { workspaceId, sessionId: "lead" })?.map((thread) => thread.label);

  const on = build(entries, true);
  expect(freeformOf(on)).toMatchObject({ F: true, L1: false, L2: false });
  for (const sessionId of ["implementer", "helper"]) {
    expect(readOnly(on, "F", sessionId)).toBeUndefined();
    expect(readOnly(on, "L1", sessionId)).toEqual({ workspaceId: "L1", sessionId: "lead" });
  }
  expect(rolesOf(on)).toMatchObject({
    "F-implementer": undefined,
    "F-helper": undefined,
    "L1-implementer": "implementer",
  });
  expect(pills(on, "F")).toBeUndefined();
  expect(pills(on, "L1")).toContain("Implementer");

  const off = build(entries, false);
  expect(freeformOf(off)).toMatchObject({ F: true, L1: true, L2: true });
  for (const workspaceId of ["F", "L1"]) {
    for (const sessionId of ["implementer", "helper"]) {
      expect(readOnly(off, workspaceId, sessionId)).toBeUndefined();
    }
    expect(pills(off, workspaceId)).toBeUndefined();
  }
  expect(Object.values(rolesOf(off)).filter(Boolean)).toEqual([]);
});
