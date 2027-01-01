/** The ids and labels mirror apps/desktop/contracts/lead-decisions.ts, like roles.json mirrors roles.ts. */
export const DECISION_TYPES = [
  "question",
  "backlog",
  "understanding",
  "design",
  "amendment",
  "worker_model",
  "waive_checks",
  "merge",
  "done",
] as const;

export type DecisionType = (typeof DECISION_TYPES)[number];
export type DecisionValue = "ask" | "lead";

export const DECISION_LABELS: Readonly<Record<DecisionType, string>> = {
  question: "Other questions",
  backlog: "Backlog and out-of-scope findings",
  understanding: "Intent and scope",
  design: "Design and plan approval",
  amendment: "Contract changes",
  worker_model: "Worker model switch",
  waive_checks: "Skip local tests",
  merge: "Merge",
  done: "Done",
};

/** A question in discuss shapes the summary the user confirms, so it follows that row. */
export function askDecisionType(
  topic: unknown,
  stage: string | undefined,
  runsWorkflow: boolean,
): DecisionType {
  if (topic === "out-of-scope") return "backlog";
  return stage === "discuss" && !runsWorkflow ? "understanding" : "question";
}

export const POLICY_EVENT = "pi-gui:decision-policy";
const REPLY_OWED_EVENT = "pi-gui:reply-owed";
export const DECISION_MESSAGE_TYPE = "pi-gui.decision";

export interface Policy {
  values: Record<DecisionType, DecisionValue>;
  /** pi-gui says this thread runs an epic workflow. */
  workflowThread: boolean;
  /** pi-gui says a message waits in the thread's queue. */
  queued: boolean;
  /** What the user picked for the thread, as it is now; the rest is on Default. */
  picks: { model: boolean; effort?: string };
}

export const ASK_POLICY: Policy = {
  values: Object.fromEntries(DECISION_TYPES.map((type) => [type, "ask"])) as Policy["values"],
  workflowThread: false,
  queued: false,
  picks: { model: false },
};

interface Bus {
  emit: (channel: string, data: unknown) => unknown;
}

/** Asks pi-gui for the thread's settings. Without a host that answers, every type is "ask". */
export async function askPolicy(events: Bus, sessionId: string): Promise<Policy> {
  let answer: Promise<unknown> | undefined;
  events.emit(POLICY_EVENT, {
    sessionId,
    reply: (promise: Promise<unknown>) => {
      answer = promise;
    },
  });
  if (!answer) return ASK_POLICY;
  try {
    const raw = (await answer) as {
      values?: Record<string, unknown>;
      workflowThread?: unknown;
      queued?: unknown;
      picks?: { model?: unknown; effort?: unknown };
    };
    const values = { ...ASK_POLICY.values };
    for (const type of DECISION_TYPES) {
      if (raw?.values?.[type] === "lead") values[type] = "lead";
    }
    const effort = raw?.picks?.effort;
    return {
      values,
      workflowThread: raw?.workflowThread === true,
      queued: raw?.queued === true,
      picks: {
        model: raw?.picks?.model === true,
        ...(typeof effort === "string" ? { effort } : {}),
      },
    };
  } catch {
    return ASK_POLICY;
  }
}

export interface DecisionTexts {
  choice?: string;
  why: string;
  cost: string;
  impact: string;
}

export type DecisionResult = { ask: true } | { decision: DecisionTexts } | { refusal: string };

const FIELDS = ["why", "cost", "impact"] as const;

/**
 * What a tool does with `lead_decisions.<type>`: show its card, take the lead's decision, or refuse
 * a decision that is incomplete. `options` is the card's choices; a card with no options is a
 * confirmation and needs no choice.
 */
export function leadDecision(
  type: DecisionType,
  policy: Policy,
  decides: boolean,
  input: unknown,
  options?: readonly string[],
): DecisionResult {
  if (!decides || policy.values[type] !== "lead") return { ask: true };
  const all = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const entry = all[type];
  const record =
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? (entry as Record<string, unknown>)
      : undefined;
  const label = DECISION_LABELS[type];
  const fields = [...(options ? ["choice"] : []), ...FIELDS];
  const shape = `Pass lead_decisions.${type} with ${fields.map((field) => `"${field}"`).join(", ")}, each a short text.`;
  const head = `${label} is set to Lead decides, so you decide it and no card is shown.`;
  if (!record) return { refusal: `${head} ${shape} Nothing changed.` };
  const text = (field: string) => {
    const value = record[field];
    return typeof value === "string" ? value.trim() : "";
  };
  const missing = FIELDS.filter((field) => !text(field));
  if (missing.length > 0)
    return {
      refusal: `${head} lead_decisions.${type} is missing a text for: ${missing.join(", ")}. ${shape} Nothing changed.`,
    };
  let choice: string | undefined;
  if (options) {
    choice = options.find((option) => option === text("choice"));
    if (choice === undefined)
      return {
        refusal: `${head} lead_decisions.${type}.choice must be one of: ${options.map((option) => `"${option}"`).join(", ")}. Nothing changed.`,
      };
  }
  return {
    decision: {
      ...(choice === undefined ? {} : { choice }),
      why: text("why"),
      cost: text("cost"),
      impact: text("impact"),
    },
  };
}

/** Tells a lead that was refused on `ask_user` how to ask the user against the setting. */
export const ASK_REASON_HINT =
  "Only when the answer is the user's own to give, call ask_user again with ask_reason.";

/**
 * The reason of an `ask_user` call that asks the user although the question's type is the caller's
 * to decide, as one line. Undefined when the card shows by the setting anyway, or with no reason.
 */
export function askReasonOf(
  type: DecisionType,
  policy: Policy,
  decides: boolean,
  reason: unknown,
): string | undefined {
  if (!decides || policy.values[type] !== "lead" || typeof reason !== "string") return undefined;
  return reason.trim().replace(/\s+/g, " ") || undefined;
}

export interface DecisionMessage {
  customType: typeof DECISION_MESSAGE_TYPE;
  content: string;
  display: true;
  details: {
    type: DecisionType;
    label: string;
    decidedBy: "lead" | "workflow-lead";
    what: string;
    why: string;
    cost: string;
    impact: string;
  };
}

export function decisionMessage(
  type: DecisionType,
  decidedBy: "lead" | "workflow-lead",
  what: string,
  texts: Pick<DecisionTexts, "why" | "cost" | "impact">,
): DecisionMessage {
  const label = DECISION_LABELS[type];
  const who = decidedBy === "lead" ? "the lead" : "the workflow lead";
  return {
    customType: DECISION_MESSAGE_TYPE,
    content: [
      `**Decided by ${who}** - ${label}`,
      `- What: ${what}`,
      `- Why: ${texts.why}`,
      `- Cost: ${texts.cost}`,
      `- Impact: ${texts.impact}`,
    ].join("\n"),
    display: true,
    details: { type, label, decidedBy, what, ...texts },
  };
}

/** The one Task state line that tells a deciding lead what it decides. */
export function youDecideLine(policy: Policy): string | undefined {
  const labels = DECISION_TYPES.filter((type) => policy.values[type] === "lead").map(
    (type) => DECISION_LABELS[type],
  );
  if (labels.length === 0) return undefined;
  return `- You decide (the user set these to Lead decides; pass lead_decisions with why, cost and impact, and do not ask in prose): ${labels.join(", ")}`;
}

/** The `lead_decisions` parameter of a tool, with one entry per decision type the tool covers. */
export function leadDecisionsSchema(types: readonly DecisionType[]) {
  const entry = (type: DecisionType) => ({
    type: "object",
    description: `Your decision for ${DECISION_LABELS[type]}. Used only when the user set it to Lead decides in Task state.`,
    properties: {
      choice: {
        type: "string",
        description:
          "The option you pick, exactly as it is written on the card. Not needed for a confirmation.",
      },
      why: { type: "string", description: "Why you decide this way. One or two short sentences." },
      cost: {
        type: "string",
        description: 'What this decision costs. Say "None." when it costs nothing.',
      },
      impact: {
        type: "string",
        description: "What this decision changes for the user and the task.",
      },
    },
  });
  return {
    type: "object",
    description:
      "Your own decision, when Task state says You decide for the type. Keyed by decision type. Write simplified technical English. Ignored when the user decides.",
    properties: Object.fromEntries(types.map((type) => [type, entry(type)])),
  };
}

/** Why the app would refuse the next card: a reply the user typed is not answered yet. */
export function replyOwed(events: Bus): string | undefined {
  const query: { refusal?: string } = {};
  events.emit(REPLY_OWED_EVENT, query);
  return query.refusal;
}
