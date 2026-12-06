import { relative, sep } from "node:path";
import type { Stage } from "./stages.ts";

const ALWAYS_EDITABLE = ["openspec", "backlog", `.pi${sep}task`];
const PROTECTED_FILES = [`.pi${sep}task${sep}state.json`, `.pi${sep}task${sep}workers.json`];

/**
 * Until the design is approved, nothing in the worktree may be edited except the spec, the
 * backlog and the task's own state. Files outside the worktree stay editable so an assumption
 * can be tested in a scratch folder before design.
 */
export function editAllowed(stage: Stage, absPath: string, root: string): boolean {
  const rel = relative(root, absPath);
  // The stage lives in state.json. It changes only through set_stage, or every gate could be skipped.
  // workers.json is written only by the plugin, so a worker cannot be hidden from the one-per-role rule.
  if (PROTECTED_FILES.includes(rel)) return false;
  if (stage !== "discuss" && stage !== "design") return true;
  if (rel === "") return false;
  if (rel === ".." || rel.startsWith(".." + sep)) return true;
  return ALWAYS_EDITABLE.some((dir) => rel === dir || rel.startsWith(dir + sep));
}
