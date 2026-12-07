#!/usr/bin/env node
// Rebuilds the fixture backlogs with the real Backlog.md CLI and captures its JSON output.
// Usage: node capture.mjs   (needs `backlog` 1.57.x on PATH; rewrites the folders next to this file)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

function backlog(cwd, ...args) {
  return execFileSync("backlog", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

const XSS = 'Before <img src=x onerror="window.__backlogXss=1"> after';

const SETS = {
  alpha: {
    milestone: "Q1 polish",
    tasks: [
      {
        title: "Write the onboarding copy",
        status: "To Do",
        priority: "medium",
        description: "Draft the first-run copy.",
      },
      {
        title: "Sidebar polish",
        status: "To Do",
        priority: "high",
        labels: ["ui", "sidebar", "a11y"],
        ac: ["Row spacing matches the design", "Keyboard focus is visible", "Badges align"],
        checkAc: [1],
        // TASK-6 is Done; dependencies on later tasks are set once every task exists.
        laterDeps: ["TASK-1", "TASK-6"],
        description: "Tidy the sidebar rows.",
      },
      {
        title: "Ship the release notes",
        status: "In Progress",
        priority: "high",
        type: "feature",
        milestone: "Q1 polish",
        labels: ["docs", "release"],
        deps: ["TASK-1"],
        description: "Write **release notes** for the next version.",
        ac: ["Notes list every change", "Notes are reviewed"],
        checkAc: [1],
        plan: "1. Collect the changes\n2. Write the notes",
        notes: "Started from the changelog.",
        finalSummary: "Notes drafted and linked.",
        // Edited again over a minute after creation, so Created and Updated read differently.
        lateEdit: ["--append-notes", "Reviewed a minute later."],
        refs: ["https://example.com/release-notes", "docs/releasing.md"],
        comments: [
          { body: "First comment: drafted the outline.", author: "ann" },
          { body: "Second comment: waiting for review." },
        ],
      },
      { title: "Escape task text", status: "In Progress", description: XSS },
      {
        title: "Tidy the changelog",
        status: "To Do",
        priority: "low",
        description: "Low priority cleanup. ![tracking pixel](https://example.com/pixel.png)",
      },
      {
        title: "Remove dead code",
        status: "Done",
        priority: "medium",
        description: "Done already.",
      },
      { title: "Fix the flaky test", status: "Done", priority: "low", description: "Done too." },
    ],
  },
  beta: {
    tasks: [
      {
        title: "Beta first task",
        status: "To Do",
        priority: "medium",
        description: "Beta backlog.",
      },
      { title: "Beta second task", status: "In Progress", description: "Beta work." },
      { title: "Beta third task", status: "To Do", labels: ["infra"], description: "More beta." },
    ],
  },
  "alpha-worktree": {
    tasks: [
      { title: "Stale worktree task", status: "To Do", description: "Only in the worktree copy." },
      { title: "Another stale worktree task", status: "In Progress", description: "Stale." },
    ],
  },
};

function build(name, set) {
  const dir = mkdtempSync(join(tmpdir(), `backlog-fixture-${name}-`));
  try {
    execFileSync("git", ["init", "-q", "."], { cwd: dir });
    backlog(dir, "init", "Fixture", "--defaults", "--integration-mode", "none");
    if (set.milestone) backlog(dir, "milestone", "add", set.milestone);
    set.tasks.forEach((task, index) => {
      const id = `TASK-${index + 1}`;
      const args = [
        "task",
        "create",
        task.title,
        "-d",
        task.description,
        "-s",
        task.status === "Done" ? "To Do" : task.status,
      ];
      if (task.priority) args.push("--priority", task.priority);
      if (task.type) args.push("--type", task.type);
      if (task.milestone) args.push("-m", task.milestone);
      if (task.labels) args.push("-l", task.labels.join(","));
      for (const text of task.ac ?? []) args.push("--ac", text);
      for (const dep of task.deps ?? []) args.push("--dep", dep);
      for (const ref of task.refs ?? []) args.push("--ref", ref);
      if (task.plan) args.push("--plan", task.plan);
      if (task.notes) args.push("--notes", task.notes);
      if (task.finalSummary) args.push("--final-summary", task.finalSummary);
      backlog(dir, ...args);
      const edit = ["task", "edit", id];
      for (const index of task.checkAc ?? []) edit.push("--check-ac", String(index));
      if (edit.length > 3) backlog(dir, ...edit);
      for (const [index, comment] of (task.comments ?? []).entries()) {
        // Comment times have one-second resolution; wait so each comment has its own.
        if (index > 0) execFileSync("sleep", ["1.2"]);
        const add = ["task", "edit", id, "--comment", comment.body];
        if (comment.author) add.push("--comment-author", comment.author);
        backlog(dir, ...add);
      }
      if (task.status === "Done") backlog(dir, "task", "edit", id, "-s", "Done");
    });

    set.tasks.forEach((task, index) => {
      if (task.laterDeps) {
        backlog(dir, "task", "edit", `TASK-${index + 1}`, "--dep", task.laterDeps.join(","));
      }
    });

    const late = set.tasks.flatMap((task, index) =>
      task.lateEdit ? [{ id: `TASK-${index + 1}`, args: task.lateEdit }] : [],
    );
    if (late.length > 0) {
      execFileSync("sleep", ["65"]);
      for (const edit of late) backlog(dir, "task", "edit", edit.id, ...edit.args);
    }

    const out = join(here, name);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const list = JSON.parse(backlog(dir, "task", "list", "--json"));
    writeFileSync(join(out, "list.json"), `${JSON.stringify(list, null, 2)}\n`);
    for (const task of list.tasks) {
      const view = JSON.parse(backlog(dir, "task", "view", task.id, "--json"));
      writeFileSync(
        join(out, `task-${task.id.toLowerCase()}.json`),
        `${JSON.stringify(view, null, 2)}\n`,
      );
    }
    writeFileSync(join(out, "statuses.txt"), backlog(dir, "config", "get", "statuses"));
    writeFileSync(
      join(out, "config.yml"),
      readFileSync(join(dir, "backlog", "config.yml"), "utf8"),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const [name, set] of Object.entries(SETS)) build(name, set);
console.log(
  `captured ${Object.keys(SETS).join(", ")} with backlog ${backlog(here, "--version").trim()}`,
);
