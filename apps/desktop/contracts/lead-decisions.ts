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

/** Every type at its own default, for a project that saved none. */
export function defaultDecisionValues(): Record<DecisionType, DecisionValue> {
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
    readonly type: DecisionType;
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
  type: DecisionType,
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
