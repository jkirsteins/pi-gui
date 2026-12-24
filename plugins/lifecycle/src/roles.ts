import { stageLabel, type Stage } from "./stages.ts";

export const ROLES = ["lead", "designer", "implementer", "reviewer", "babysitter"] as const;
export type Role = (typeof ROLES)[number];
export const EFFORTS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export interface Brief {
  role: Role;
  effort?: Effort;
  task: string;
  reason?: string;
}
export type RoleTable = Record<Role | "gate", { model: string; effort: Effort; fallback?: string }>;

const HEADER = /^Role:\s*([\w-]+)\s*\|\s*(?:Effort:\s*([\w-]+)\s*\|\s*)?Task:\s*(\S.*)$/i;

/**
 * Reads a worker brief's header. Only the first line counts, so a lead that quotes a header
 * further down in its own prompt is not mistaken for a worker.
 * Returns undefined when the text is not a brief at all.
 */
export function parseBrief(text: string): Brief | { error: string } | undefined {
  // Agents often wrap the header in backticks, bold or a quote mark; that is still a header.
  const strip = (line: string) => line.replace(/^[\s>*_`#-]+/, "").replace(/[\s*_`]+$/, "");
  const [headerLine = "", secondLine = ""] = text.trimStart().split("\n", 2);
  const first = strip(headerLine);
  const reason = /^Reason:\s*(\S.*)$/i.exec(strip(secondLine))?.[1]?.trim();
  if (!/^Role:/i.test(first)) return undefined;
  const format = "Role: <role> | Effort: <effort> | Task: <task name>";
  const match = HEADER.exec(first);
  if (!match) return { error: `Brief header not understood. Expected exactly: ${format}` };
  const role = (match[1] ?? "").toLowerCase();
  const effort = match[2]?.toLowerCase();
  if (!(ROLES as readonly string[]).includes(role)) {
    return { error: `Unknown role "${match[1]}". Roles: ${ROLES.join(", ")}.` };
  }
  if (effort !== undefined && !(EFFORTS as readonly string[]).includes(effort)) {
    return { error: `Unknown effort "${match[2]}". Efforts: ${EFFORTS.join(", ")}.` };
  }
  return {
    role: role as Role,
    ...(effort ? { effort: effort as Effort } : {}),
    task: (match[3] ?? "").trim(),
    ...(reason ? { reason } : {}),
  };
}

/** The model always comes from the table. Only effort can be chosen per brief. */
export function resolveRole(
  role: Role | "gate",
  table: RoleTable,
  effort?: Effort,
): {
  provider: string;
  modelId: string;
  effort: Effort;
  fallback?: { provider: string; modelId: string };
} {
  const entry = table[role];
  const split = (model: string) => {
    const slash = model.indexOf("/");
    return { provider: model.slice(0, slash), modelId: model.slice(slash + 1) };
  };
  return {
    ...split(entry.model),
    effort: effort ?? entry.effort,
    ...(entry.fallback ? { fallback: split(entry.fallback) } : {}),
  };
}

const ROLE_LABELS: Record<Role, string> = {
  lead: "Lead",
  designer: "Designer",
  implementer: "Implementer",
  reviewer: "Reviewer",
  babysitter: "PR Babysitter",
};

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role];
}

/** What the thread is called in the sidebar. */
export function sessionName(
  role: Role,
  task: string,
  stage?: Stage,
  backlogTask?: string,
  ready?: boolean,
  outcome?: "closed" | "completed",
  ciPending?: boolean,
): string {
  const named = backlogTask ? `${backlogTask}: ${task}` : task;
  if (role === "lead") {
    if (stage === "done") {
      const tag = outcome === "closed" ? "Closed" : outcome === "completed" ? "Done" : "Merged";
      return `[${tag}] ${named}`;
    }
    if (stage === "monitor" && ready) return `[Ready] ${named}`;
    if (stage === "monitor" && ciPending) return `[CI] ${named}`;
    return stage ? `[${stageLabel(stage)}] ${named}` : named;
  }
  return `${ROLE_LABELS[role]}: ${named}`;
}

const BACKLOG_TASK = /^[A-Za-z]+-\d+(\.\d+)*$/;

/** The upper-cased ID, or undefined when the text is not `<PREFIX>-<number>` with optional `.<number>` parts. */
export function parseBacklogTask(value: string): string | undefined {
  const id = value.trim();
  return BACKLOG_TASK.test(id) ? id.toUpperCase() : undefined;
}
