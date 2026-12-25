import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState } from "./desktop-state";
import { taskLeadOf } from "./task-threads";
import { workflowLeadOf } from "./workflow-cards";

/** The decision types a task lead may decide on its own, in display order. */
export const DECISION_TYPES = [
  "question",
  "backlog",
  "understanding",
  "design",
  "amendment",
  "worker_model",
  "task_kind",
  "waive_checks",
  "merge",
  "done",
  "subtask_question",
] as const;

export type DecisionType = (typeof DECISION_TYPES)[number];
export type DecisionValue = "ask" | "lead";
export type DecisionPick = DecisionValue | "default";

export const DECISION_LABELS: Readonly<Record<DecisionType, string>> = {
  question: "Questions",
  backlog: "Backlog and out-of-scope findings",
  understanding: "Understanding",
  design: "Design and plan approval",
  amendment: "Contract changes",
  worker_model: "Worker model switch",
  task_kind: "Task kind switch",
  waive_checks: "Skip local tests",
  merge: "Merge",
  done: "Done",
  subtask_question: "Subtask questions",
};

export const DECISION_DEFAULTS: Readonly<Record<DecisionType, DecisionValue>> = {
  question: "ask",
  backlog: "ask",
  understanding: "ask",
  design: "ask",
  amendment: "ask",
  worker_model: "ask",
  task_kind: "ask",
  waive_checks: "ask",
  merge: "ask",
  done: "ask",
  subtask_question: "lead",
};

export type DecisionValues = Partial<Record<DecisionType, DecisionValue>>;

export interface LeadDecisionSettings {
  /** Defaults by root workspace id. */
  readonly defaultsByWorkspace: Readonly<Record<string, DecisionValues>>;
  /** Pins by "<workspaceId>:<sessionId>". */
  readonly pinsBySession: Readonly<Record<string, DecisionValues>>;
}

export const EMPTY_LEAD_DECISION_SETTINGS: LeadDecisionSettings = {
  defaultsByWorkspace: {},
  pinsBySession: {},
};

export interface ResolvedDecision {
  readonly type: DecisionType;
  readonly label: string;
  readonly value: DecisionValue;
  readonly pinned: boolean;
}

export function isDecisionType(value: unknown): value is DecisionType {
  return typeof value === "string" && (DECISION_TYPES as readonly string[]).includes(value);
}

export function isDecisionValue(value: unknown): value is DecisionValue {
  return value === "ask" || value === "lead";
}

export function isDecisionPick(value: unknown): value is DecisionPick {
  return value === "default" || isDecisionValue(value);
}

export interface DecisionRef {
  readonly rootWorkspaceId: string;
  /** "<workspaceId>:<sessionId>"; absent for a project-level question. */
  readonly sessionKey?: string;
}

type DecisionsControlState = Pick<DesktopAppState, "workspaces" | "childThreadLinks" | "workflows">;

/** A task lead (not a workflow subtask lead) and a workflow thread have a Decisions control. */
export function hasDecisionsControl(state: DecisionsControlState, ref: SessionRef): boolean {
  if (
    state.workflows.some((w) => w.workspaceId === ref.workspaceId && w.sessionId === ref.sessionId)
  )
    return true;
  const lead = taskLeadOf(state, ref);
  if (!lead || lead.workspaceId !== ref.workspaceId || lead.sessionId !== ref.sessionId)
    return false;
  return workflowLeadOf(state.workflows, ref) === undefined;
}

/** The pin, else the root project's default, else the type's default. */
export function resolveDecisions(
  settings: LeadDecisionSettings | undefined,
  ref: DecisionRef,
): readonly ResolvedDecision[] {
  const defaults = settings?.defaultsByWorkspace[ref.rootWorkspaceId];
  const pins = ref.sessionKey ? settings?.pinsBySession[ref.sessionKey] : undefined;
  return DECISION_TYPES.map((type) => {
    const pin = pins?.[type];
    return {
      type,
      label: DECISION_LABELS[type],
      value: pin ?? defaults?.[type] ?? DECISION_DEFAULTS[type],
      pinned: pin !== undefined,
    };
  });
}

export function resolvedValues(
  settings: LeadDecisionSettings | undefined,
  ref: DecisionRef,
): Record<DecisionType, DecisionValue> {
  const values = {} as Record<DecisionType, DecisionValue>;
  for (const row of resolveDecisions(settings, ref)) values[row.type] = row.value;
  return values;
}

export function withDecisionDefault(
  settings: LeadDecisionSettings,
  rootWorkspaceId: string,
  type: DecisionType,
  value: DecisionValue,
): LeadDecisionSettings {
  return {
    ...settings,
    defaultsByWorkspace: {
      ...settings.defaultsByWorkspace,
      [rootWorkspaceId]: { ...settings.defaultsByWorkspace[rootWorkspaceId], [type]: value },
    },
  };
}

export function withThreadDecision(
  settings: LeadDecisionSettings,
  sessionKey: string,
  type: DecisionType,
  pick: DecisionPick,
): LeadDecisionSettings {
  const { [sessionKey]: current, ...others } = settings.pinsBySession;
  const next: DecisionValues = { ...current };
  if (pick === "default") delete next[type];
  else next[type] = pick;
  return {
    ...settings,
    pinsBySession: Object.keys(next).length > 0 ? { ...others, [sessionKey]: next } : others,
  };
}

/** Keeps known types and values; drops everything else. */
export function toDecisionValues(raw: unknown): DecisionValues {
  const result: Record<string, DecisionValue> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [type, value] of Object.entries(raw)) {
      if (isDecisionType(type) && isDecisionValue(value)) result[type] = value;
    }
  }
  return result;
}
