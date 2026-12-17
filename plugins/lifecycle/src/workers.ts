import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { nextAssignment } from "./assign.ts";
import { ROLES, type Role, type RoleTable } from "./roles.ts";
import type { Stage } from "./stages.ts";
import { keepOutOfGit, taskDir } from "./state.ts";

export type WorkerRole = Exclude<Role, "lead">;
export interface Worker {
  sessionId: string;
  threadId: string;
  createdAt: string;
}
export type Workers = Partial<Record<WorkerRole, Worker>>;

const WORKER_ROLES = ROLES.filter((role): role is WorkerRole => role !== "lead");

export function readWorkers(root: string): Workers {
  try {
    const raw = JSON.parse(readFileSync(join(taskDir(root), "workers.json"), "utf8")) as Record<
      string,
      unknown
    >;
    const workers: Workers = {};
    for (const role of WORKER_ROLES) {
      const entry = raw[role] as Partial<Worker> | undefined;
      if (
        entry &&
        typeof entry.sessionId === "string" &&
        typeof entry.threadId === "string" &&
        typeof entry.createdAt === "string"
      ) {
        workers[role] = {
          sessionId: entry.sessionId,
          threadId: entry.threadId,
          createdAt: entry.createdAt,
        };
      }
    }
    return workers;
  } catch {
    return {};
  }
}

/** The worker record is local working state, kept out of git like the task state. */
export function writeWorkers(root: string, workers: Workers): void {
  mkdirSync(taskDir(root), { recursive: true });
  keepOutOfGit(root);
  writeFileSync(join(taskDir(root), "workers.json"), `${JSON.stringify(workers, null, 2)}\n`);
}

export type CreateDecision =
  | { kind: "block"; reason: string }
  | { kind: "allow"; role: WorkerRole }
  | { kind: "replace"; role: "implementer"; old: Worker }
  | { kind: "helper" };

/** Decides a create_child_thread call from its prompt, the recorded workers and roles reserved by calls still running. */
export function createDecision(
  workers: Workers,
  reserved: readonly WorkerRole[],
  prompt: string,
  table: RoleTable,
  stage: Stage,
): CreateDecision {
  const { assignment, brief } = nextAssignment({ kind: "none" }, prompt, table);
  if (assignment.kind === "blocked") return { kind: "block", reason: assignment.error };
  if (!brief) return { kind: "helper" };
  if (brief.role === "lead") {
    return {
      kind: "block",
      reason:
        "This task already has its lead: the thread the user started. Do not start another one. Use the roles implementer, reviewer or babysitter.",
    };
  }
  if (brief.role === "implementer" && stage === "review" && workers.implementer) {
    if (reserved.includes("implementer")) {
      return {
        kind: "block",
        reason:
          "An implementer thread is being created by another call in this turn. Start only one thread per role.",
      };
    }
    return { kind: "replace", role: "implementer", old: workers.implementer };
  }
  const existing = workers[brief.role];
  if (existing) {
    return {
      kind: "block",
      reason: `This task already has a ${brief.role} thread (session id ${existing.sessionId}). Send the work to it with send_message_to_thread instead of starting a second one. If send_message_to_thread says the thread is unknown, it was archived and you may start a new one.`,
    };
  }
  if (reserved.includes(brief.role)) {
    return {
      kind: "block",
      reason: `A ${brief.role} thread is being created by another call in this turn. Start only one thread per role.`,
    };
  }
  return { kind: "allow", role: brief.role };
}

/** Reads the ids from a successful create_child_thread result. */
export function createdChild(
  details: unknown,
): { sessionId: string; threadId: string } | undefined {
  const d = (details ?? {}) as { childSessionId?: unknown; childThreadId?: unknown };
  if (typeof d.childSessionId !== "string" || !d.childSessionId) return undefined;
  return {
    sessionId: d.childSessionId,
    threadId: typeof d.childThreadId === "string" ? d.childThreadId : d.childSessionId,
  };
}

/** The role whose worker a send_message_to_thread result shows to be gone, if any. */
export function unreachableRole(
  workers: Workers,
  targetId: string,
  details: unknown,
): WorkerRole | undefined {
  const error = (details as { error?: unknown } | undefined)?.error;
  if (typeof error !== "string" || !error.startsWith("Unknown thread")) return undefined;
  const id = targetId.trim();
  return WORKER_ROLES.find((role) => {
    const worker = workers[role];
    return worker !== undefined && (worker.sessionId === id || worker.threadId === id);
  });
}
