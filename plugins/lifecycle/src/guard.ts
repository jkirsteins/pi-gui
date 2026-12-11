import { relative, sep } from "node:path";
import { planPath } from "./state.ts";
import type { Role } from "./roles.ts";
import type { Stage } from "./stages.ts";

const ALWAYS_EDITABLE = ["openspec", "backlog", `.pi${sep}task`];
const PROTECTED_FILES = [
  `.pi${sep}task${sep}state.json`,
  `.pi${sep}task${sep}workers.json`,
  `.pi${sep}task${sep}checks.json`,
];

export function isChangeSpec(rel: string): boolean {
  const parts = rel.toLowerCase().split(sep);
  return (
    parts.length >= 5 && parts[0] === "openspec" && parts[1] === "changes" && parts[3] === "specs"
  );
}

/**
 * The lead edits nothing and the designer only the spec (and the plan file in a Plan task); from build onwards the designer may edit the change's delta specs only in review. For every other role, until the design
 * is approved nothing in the worktree may be edited except the spec, the backlog and the task's
 * own state. Files outside the worktree stay editable (except for the lead) so an assumption can
 * be tested in a scratch folder before design.
 */
export function editAllowed(
  stage: Stage,
  absPath: string,
  root: string,
  role?: Role,
  kind?: "plan",
): boolean {
  const rel = relative(root, absPath);
  // The stage lives in state.json. It changes only through set_stage, or every gate could be skipped.
  // workers.json is written only by the plugin, so a worker cannot be hidden from the one-per-role rule.
  // checks.json holds only runs the plugin made.
  if (PROTECTED_FILES.includes(rel)) return false;
  if (role === "lead") return false;
  const outside = rel === ".." || rel.startsWith(".." + sep);
  if (role === "designer") {
    if (kind === "plan" && rel === relative(root, planPath(root))) return true;
    if (!["discuss", "design", "review"].includes(stage) && isChangeSpec(rel)) return false;
    return outside || rel === "openspec" || rel.startsWith("openspec" + sep);
  }
  if (stage !== "discuss" && stage !== "design") return true;
  if (rel === "") return false;
  if (outside) return true;
  return ALWAYS_EDITABLE.some((dir) => rel === dir || rel.startsWith(dir + sep));
}
