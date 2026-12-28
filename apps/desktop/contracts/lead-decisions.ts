import { resolveDecisions as coreResolveDecisions } from "./client-core";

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
] as const;

export type LeadDecisionType = (typeof DECISION_TYPES)[number];
export type LeadDecisionValue = "ask" | "lead";
export type LeadDecisionPick = LeadDecisionValue | "default";

export const DECISION_LABELS: Readonly<Record<LeadDecisionType, string>> = {
  question: "Other questions",
  backlog: "Backlog and out-of-scope findings",
  understanding: "Intent and scope",
  design: "Design and plan approval",
  amendment: "Contract changes",
  worker_model: "Worker model switch",
  task_kind: "Task kind switch",
  waive_checks: "Skip local tests",
  merge: "Merge",
  done: "Done",
};

/** What each type covers, shown under its label. */
export const DECISION_DESCRIPTIONS: Readonly<Record<LeadDecisionType, string>> = {
  question: "Every question that fits no other row here.",
  backlog: "Whether to file a backlog task, and what to do with findings outside the task.",
  understanding:
    "What you want: the lead's questions before a design, and whether its summary matches.",
  design:
    "Approving a design or a plan before the build, and changes to a running workflow's plan.",
  amendment: "Changes to an approved design or plan during review.",
  worker_model: "Moving a worker, such as the implementer or the reviewer, to another model.",
  task_kind: "Switching a task between a Spec and a Plan before the build.",
  waive_checks: "Running no more tests on this computer for a task. GitHub CI still runs them.",
  merge: "Approving a task's pull request for the merge queue.",
  done: "Marking a task done, or ending it without a merge.",
};

export const DECISION_DEFAULTS: Readonly<Record<LeadDecisionType, LeadDecisionValue>> = {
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
};

export type DecisionValues = Partial<Record<LeadDecisionType, LeadDecisionValue>>;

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
  readonly type: LeadDecisionType;
  readonly label: string;
  readonly description: string;
  readonly value: LeadDecisionValue;
  readonly pinned: boolean;
}

export function isDecisionType(value: unknown): value is LeadDecisionType {
  return typeof value === "string" && (DECISION_TYPES as readonly string[]).includes(value);
}

export function isDecisionValue(value: unknown): value is LeadDecisionValue {
  return value === "ask" || value === "lead";
}

export function isDecisionPick(value: unknown): value is LeadDecisionPick {
  return value === "default" || isDecisionValue(value);
}

export interface DecisionRef {
  readonly rootWorkspaceId: string;
  /** "<workspaceId>:<sessionId>"; absent for a project-level question. */
  readonly sessionKey?: string;
}

/** A bit per type that has a saved value, and one per type saved as "lead". */
function choiceBits(saved: DecisionValues | undefined): readonly [number, number] {
  let set = 0;
  let lead = 0;
  DECISION_TYPES.forEach((type, index) => {
    const value = saved?.[type];
    if (value === undefined) return;
    set |= 1 << index;
    if (value === "lead") lead |= 1 << index;
  });
  return [set, lead];
}

/** The pin, else the root project's default, else the type's default. */
export function resolveDecisions(
  settings: LeadDecisionSettings | undefined,
  ref: DecisionRef,
): readonly ResolvedDecision[] {
  const defaults = settings?.defaultsByWorkspace[ref.rootWorkspaceId];
  const pins = ref.sessionKey ? settings?.pinsBySession[ref.sessionKey] : undefined;
  const lead = coreResolveDecisions(...choiceBits(pins), ...choiceBits(defaults));
  return DECISION_TYPES.map((type, index) => ({
    type,
    label: DECISION_LABELS[type],
    description: DECISION_DESCRIPTIONS[type],
    value: lead & (1 << index) ? "lead" : "ask",
    pinned: pins?.[type] !== undefined,
  }));
}

export function resolvedValues(
  settings: LeadDecisionSettings | undefined,
  ref: DecisionRef,
): Record<LeadDecisionType, LeadDecisionValue> {
  const values = {} as Record<LeadDecisionType, LeadDecisionValue>;
  for (const row of resolveDecisions(settings, ref)) values[row.type] = row.value;
  return values;
}

export function withDecisionDefault(
  settings: LeadDecisionSettings,
  rootWorkspaceId: string,
  type: LeadDecisionType,
  value: LeadDecisionValue,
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
  type: LeadDecisionType,
  pick: LeadDecisionPick,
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
  const result: Record<string, LeadDecisionValue> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [type, value] of Object.entries(raw)) {
      if (isDecisionType(type) && isDecisionValue(value)) result[type] = value;
    }
  }
  return result;
}

/** Every type at its own default, for a project that saved none. */
export function defaultDecisionValues(): Record<LeadDecisionType, LeadDecisionValue> {
  return resolvedValues(undefined, { rootWorkspaceId: "" });
}

export interface DecisionTexts {
  readonly why: string;
  readonly cost: string;
  readonly impact: string;
}

export interface DecisionEntryMessage {
  readonly customType: "pi-gui.decision";
  readonly content: string;
  readonly details: {
    readonly type: LeadDecisionType;
    readonly label: string;
    readonly decidedBy: "lead" | "workflow-lead";
    readonly subtask?: { readonly taskId: string; readonly title: string };
    readonly what: string;
    readonly why: string;
    readonly cost: string;
    readonly impact: string;
  };
}

/** The visible message of one decision: its text, which the model also reads, and its details. */
export function decisionEntryMessage(
  type: LeadDecisionType,
  decidedBy: "lead" | "workflow-lead",
  what: string,
  texts: DecisionTexts,
  subtask?: { readonly taskId: string; readonly title: string },
): DecisionEntryMessage {
  const label = DECISION_LABELS[type];
  const who = decidedBy === "lead" ? "the lead" : "the workflow lead";
  return {
    customType: "pi-gui.decision",
    content: [
      `**Decided by ${who}** - ${label}${subtask ? ` (${subtask.taskId} ${subtask.title})` : ""}`,
      `- What: ${what}`,
      `- Why: ${texts.why}`,
      `- Cost: ${texts.cost}`,
      `- Impact: ${texts.impact}`,
    ].join("\n"),
    details: {
      type,
      label,
      decidedBy,
      ...(subtask ? { subtask } : {}),
      what,
      ...texts,
    },
  };
}
