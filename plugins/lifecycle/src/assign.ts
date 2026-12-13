import {
  EFFORTS,
  parseBrief,
  ROLES,
  type Brief,
  type Effort,
  type Role,
  type RoleTable,
} from "./roles.ts";
import { STAGES } from "./stages.ts";
import type { TaskState } from "./state.ts";

/** What a thread is in its task: nothing yet, a role, a helper, or blocked by a brief that could not be read. */
export type Assignment =
  | { kind: "none" }
  | { kind: "role"; role: Role; task?: string; effort?: Effort }
  | { kind: "helper" }
  | { kind: "blocked"; error: string };

/**
 * Decides a thread's role from a message it receives.
 * - A role, once assigned, never changes.
 * - A valid brief assigns its role; this also clears an earlier block.
 * - A bad brief blocks the thread. A blocked thread is never promoted to lead by a later plain
 *   message (a parent's reply, a scheduled wake-up), or a worker could start changing stages.
 * - Only a thread that was never briefed becomes the lead.
 */
export function nextAssignment(
  current: Assignment,
  input: string,
  table: RoleTable,
): { assignment: Assignment; brief?: Brief } {
  if (current.kind === "role" || current.kind === "helper") return { assignment: current };
  const brief = parseBrief(input);
  if (brief && "error" in brief) return { assignment: { kind: "blocked", error: brief.error } };
  if (brief) {
    const base = table[brief.role].effort;
    if (brief.effort && !brief.reason && EFFORTS.indexOf(brief.effort) > EFFORTS.indexOf(base)) {
      return {
        assignment: {
          kind: "blocked",
          error: `Effort "${brief.effort}" is above the ${brief.role} default "${base}". Put "Reason: <why>" on the line right after the header.`,
        },
      };
    }
    return {
      assignment: {
        kind: "role",
        role: brief.role,
        task: brief.task,
        ...(brief.effort ? { effort: brief.effort } : {}),
      },
      brief,
    };
  }
  if (current.kind === "blocked") return { assignment: current };
  return { assignment: { kind: "role", role: "lead" } };
}

/** Reads an assignment saved in the session, including the shape older versions saved. */
export function toAssignment(data: unknown): Assignment {
  const raw = (data ?? {}) as Record<string, unknown>;
  if (raw.kind === "helper") return { kind: "helper" };
  if (raw.kind === "blocked" && typeof raw.error === "string")
    return { kind: "blocked", error: raw.error };
  if (typeof raw.role === "string" && (ROLES as readonly string[]).includes(raw.role)) {
    return {
      kind: "role",
      role: raw.role as Role,
      ...(typeof raw.task === "string" ? { task: raw.task } : {}),
      ...(typeof raw.effort === "string" && (EFFORTS as readonly string[]).includes(raw.effort)
        ? { effort: raw.effort as Effort }
        : {}),
    };
  }
  if (typeof raw.role === "string") {
    return {
      kind: "blocked",
      error: `The saved role "${raw.role}" no longer exists. Roles: ${ROLES.join(", ")}.`,
    };
  }
  return { kind: "none" };
}

/** From build onwards the task is tied to the change the user approved. */
export function changeLockError(
  current: TaskState,
  requested: string | undefined,
): string | undefined {
  if (!requested || !current.change || requested === current.change) return undefined;
  if (STAGES.indexOf(current.stage) < STAGES.indexOf("build")) return undefined;
  return `This task was approved for the change "${current.change}". To work on "${requested}" instead, go back to design first (set_stage design) so it is checked and approved.`;
}
