import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { WorkflowRecord } from "../../contracts/workflows";
import { writeState } from "../../../../plugins/lifecycle/src/state";
import { createWorkflowOwner } from "../../electron/workflows/app-store-workflows";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

test("the runner writes and releases the build hold", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "workflow-waits-")));
  git(root, "init", "-q", "--bare", "-b", "main", "origin.git");
  const project = join(root, "project");
  git(root, "clone", "-q", "origin.git", "project");
  git(project, "checkout", "-q", "-b", "main");
  writeFileSync(join(project, "README.md"), "x\n");
  git(project, "add", ".");
  git(project, "commit", "-q", "-m", "init");
  git(project, "push", "-q", "origin", "main");

  const leadA = join(root, "lead-a");
  mkdirSync(leadA);
  writeState(leadA, { stage: "build" });
  let workflows: WorkflowRecord[] = [
    {
      id: "w",
      workspaceId: "ws",
      sessionId: "wf",
      projectWorkspaceId: "project",
      parentTask: "TASK-1",
      parentTitle: "Epic",
      concurrency: 3,
      nodes: [
        {
          taskId: "TASK-1.1",
          title: "A",
          ordinal: 1,
          waitsOn: [],
          status: "running",
          lead: { workspaceId: "ws", sessionId: "a", path: leadA },
        },
        {
          taskId: "TASK-1.2",
          title: "B",
          ordinal: 2,
          waitsOn: [{ taskId: "TASK-1.1", kind: "order" }],
          status: "waiting",
        },
      ],
    },
  ];
  const messages: { ref: SessionRef; text: string }[] = [];
  const owner = createWorkflowOwner({
    workflows: () => workflows,
    saveWorkflows: async (next) => {
      workflows = [...next];
    },
    workspacePath: () => project,
    isArchived: () => false,
    threadTitle: () => "Epic thread",
    startLead: async ({ startPoint }) => {
      const path = join(root, "lead-b");
      git(project, "worktree", "add", "-q", "-b", "pi/b", path, startPoint);
      return { ref: { workspaceId: "ws", sessionId: "b" }, path };
    },
    deliver: async (ref, text) => {
      messages.push({ ref, text });
    },
  });

  await owner.tick();
  const leadB = join(root, "lead-b");
  const waitsFile = join(leadB, ".pi", "task", "build-waits.json");
  expect(JSON.parse(readFileSync(waitsFile, "utf8"))).toEqual({ waitsOn: ["TASK-1.1"] });
  expect(messages).toHaveLength(1);
  expect(messages[0]?.text).toContain("TASK-1.2");

  const other = join(root, "other");
  git(root, "clone", "-q", "origin.git", "other");
  writeFileSync(join(other, "a.txt"), "from A\n");
  git(other, "add", ".");
  git(other, "commit", "-q", "-m", "A");
  git(other, "push", "-q", "origin", "main");
  writeState(leadA, { stage: "done" });

  await owner.tick();
  expect(JSON.parse(readFileSync(waitsFile, "utf8"))).toEqual({ waitsOn: [] });
  expect(git(leadB, "rev-parse", "HEAD")).toBe(git(project, "rev-parse", "origin/main"));
  expect(messages).toHaveLength(2);
  expect(messages[1]?.text).toContain("TASK-1.1");

  await owner.tick();
  expect(messages).toHaveLength(2);
});
