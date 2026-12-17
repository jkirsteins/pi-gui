import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import type { DesignOutline, DesignTab } from "./ask.ts";
import { approvedCopyDir, specChanges } from "./design-changes.ts";
import type { Exec } from "./exec.ts";
import type { GateFile } from "./gate-agent.ts";
import { parseChange, specFiles, type Scenario } from "./spec.ts";
import { taskDir } from "./state.ts";

type Groups = DesignOutline["groups"];

/**
 * The changes since approval from TASK-297's comparison, the scenarios whose checks must run (added
 * and changed ones, read from `current`), and the changes as text for the independent check.
 */
export function amendmentChanges(
  root: string,
  change: string,
  current: string,
): { groups: Groups; checked: Scenario[]; gateText: string } {
  const groups = specChanges(approvedCopyDir(root, change), current);
  const parsed = parseChange(current).requirements.flatMap((r) => r.scenarios);
  const checked: Scenario[] = [];
  const lines: string[] = [];
  for (const group of groups) {
    lines.push(`**${group.title}**`);
    if (group.markdown) lines.push("- Changed text outside requirements", group.markdown);
    for (const item of group.items) {
      lines.push(`- ${item.badge} requirement: ${item.title}`);
      if (item.markdown) lines.push(item.markdown);
      for (const detail of item.details) {
        if (detail.badge === "Removed") continue;
        lines.push(`  - ${detail.badge} scenario: ${detail.title}`, detail.markdown);
        const found = parsed.find(
          (s) =>
            s.capability === group.title && s.requirement === item.title && s.name === detail.title,
        );
        if (found && (detail.badge === "Added" || detail.badge === "Changed")) checked.push(found);
      }
    }
  }
  return { groups, checked, gateText: lines.join("\n\n") };
}

/** The inputs of the amendment check: the proposal, the approved specs and the changes. */
export function amendmentFiles(
  root: string,
  change: string,
  current: string,
  gateText: string,
): GateFile[] {
  const proposal = join(current, "proposal.md");
  const approved = approvedCopyDir(root, change);
  const approvedTasks = join(approved, "tasks.md");
  return [
    {
      path: "proposal.md",
      content: existsSync(proposal) ? readFileSync(proposal, "utf8") : "(missing)",
    },
    ...specFiles(join(approved, "specs"))
      .sort()
      .map((path) => ({
        path: join("approved", relative(join(approved, "specs"), path)),
        content: readFileSync(path, "utf8"),
      })),
    ...(existsSync(approvedTasks)
      ? [{ path: "approved/tasks.md", content: readFileSync(approvedTasks, "utf8") }]
      : []),
    { path: "changes.md", content: gateText },
  ];
}

/** Copies the saved approved specs, as plain files, to approvedCopyDir(snapshot, change). */
export function snapshotApprovedCopy(root: string, change: string, snapshot: string): void {
  const from = join(approvedCopyDir(root, change), "specs");
  const into = join(approvedCopyDir(snapshot, change), "specs");
  mkdirSync(into, { recursive: true });
  for (const path of specFiles(from)) {
    const out = join(into, relative(from, path));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, readFileSync(path, "utf8"));
  }
  for (const name of ["design.md", "tasks.md"]) {
    const file = join(approvedCopyDir(root, change), name);
    if (existsSync(file))
      writeFileSync(join(approvedCopyDir(snapshot, change), name), readFileSync(file, "utf8"));
  }
}

export function approvedPlanPath(root: string): string {
  return join(taskDir(root), "approved-plan.md");
}

export function saveApprovedPlan(root: string, text: string): void {
  writeFileSync(approvedPlanPath(root), text);
}

/** The plan without its review fix rounds, which hold work the plan does not promise. */
export function withoutFixRounds(text: string): string {
  const kept: string[] = [];
  let skipping = false;
  for (const line of text.split("\n")) {
    if (/^## Review fix round\b/.test(line)) skipping = true;
    else if (/^## /.test(line)) skipping = false;
    if (!skipping) kept.push(line);
  }
  return kept.join("\n");
}

/** A unified diff of two plan texts in a fenced `diff` block, from `git diff --no-index`. */
export async function planDiff(before: string, after: string, exec: Exec): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "pi-lifecycle-plan-"));
  try {
    writeFileSync(join(dir, "approved.md"), before);
    writeFileSync(join(dir, "plan.md"), after);
    const run = await exec(
      "git",
      ["diff", "--no-index", "--no-color", "--unified=3", "approved.md", "plan.md"],
      { cwd: dir },
    );
    const start = run.stdout.indexOf("@@");
    const diff = (start < 0 ? run.stdout : run.stdout.slice(start))
      .replace(/^(@@ [^@]*@@).*$/gm, "$1")
      .trimEnd();
    const longest = Math.max(2, ...[...diff.matchAll(/`+/g)].map((m) => m[0].length));
    const fence = "`".repeat(longest + 1);
    return `${fence}diff\n${diff}\n${fence}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The Changes tab of the Plan amendment card: the reason, and the plan's diff with its old and new text. */
export function planChangesTab(
  reason: string,
  before: string,
  after: string,
  diff: string,
): DesignTab {
  return {
    label: "Changes",
    markdown: `${reason}\n\n${diff}`,
    outline: {
      detailNoun: { one: "change", other: "changes" },
      groups: [
        { title: "Why it changes", markdown: reason, items: [] },
        { title: "Plan", markdown: diff, change: { before, after }, items: [] },
      ],
    },
  };
}
