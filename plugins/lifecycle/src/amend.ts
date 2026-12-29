import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import type { DesignOutline } from "./ask.ts";
import { approvedCopyDir, specChanges } from "./design-changes.ts";
import type { GateFile } from "./gate-agent.ts";
import { parseChange, specFiles, type Scenario } from "./spec.ts";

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
