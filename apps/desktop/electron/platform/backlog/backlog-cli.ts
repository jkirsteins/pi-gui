import {
  BACKLOG_SCHEMA_VERSION,
  type BacklogTaskCriterion,
  type BacklogTaskComment,
  type BacklogErrorKind,
  type BacklogTaskFull,
  type BacklogTaskSummary,
} from "../../../contracts/backlog";

export class BacklogCliError extends Error {
  constructor(
    readonly kind: BacklogErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "BacklogCliError";
  }
}

type Json = Record<string, unknown>;

function parseEnvelope(text: string, kind: "task-list" | "task-view"): Json {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new BacklogCliError("cli-error", "Backlog.md printed output that is not JSON.");
  }
  if (!isRecord(value)) {
    throw new BacklogCliError("cli-error", "Backlog.md printed unexpected JSON.");
  }
  if (value.schemaVersion !== BACKLOG_SCHEMA_VERSION) {
    throw new BacklogCliError(
      "schema",
      `Backlog.md printed schema version ${String(value.schemaVersion)}; this app understands version ${BACKLOG_SCHEMA_VERSION}. Update the app or install a matching backlog.md.`,
    );
  }
  if (value.kind !== kind) {
    throw new BacklogCliError(
      "cli-error",
      `Backlog.md printed "${String(value.kind)}", expected "${kind}".`,
    );
  }
  return value;
}

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function toSummary(raw: unknown): BacklogTaskSummary {
  if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.title !== "string") {
    throw new BacklogCliError("cli-error", "Backlog.md printed a task without an id and title.");
  }
  const priority = text(raw.priority)?.toLowerCase();
  const type = text(raw.type);
  const milestone = text(raw.milestone);
  const parentTaskId = text(raw.parentTaskId);
  const createdAt = text(raw.createdAt);
  const updatedAt = text(raw.updatedAt);
  return {
    id: raw.id,
    title: raw.title,
    status: typeof raw.status === "string" ? raw.status : "",
    ...(priority ? { priority } : {}),
    ...(type ? { type } : {}),
    labels: strings(raw.labels),
    ...(milestone ? { milestone } : {}),
    dependencies: strings(raw.dependencies),
    ...(parentTaskId ? { parentTaskId } : {}),
    acceptanceCriteriaCompleted: count(raw.acceptanceCriteriaCompleted),
    acceptanceCriteriaCount: count(raw.acceptanceCriteriaCount),
    isReady: typeof raw.isReady === "boolean" ? raw.isReady : true,
    ...(typeof raw.ordinal === "number" ? { ordinal: raw.ordinal } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function parseTaskList(output: string): BacklogTaskSummary[] {
  const envelope = parseEnvelope(output, "task-list");
  if (!Array.isArray(envelope.tasks)) {
    throw new BacklogCliError("cli-error", "Backlog.md printed no task list.");
  }
  return envelope.tasks.map(toSummary);
}

export function parseTaskView(output: string): BacklogTaskFull {
  const envelope = parseEnvelope(output, "task-view");
  const raw = envelope.task;
  const summary = toSummary(raw);
  const task = raw as Json;
  const criteria: BacklogTaskCriterion[] = Array.isArray(task.acceptanceCriteria)
    ? task.acceptanceCriteria.flatMap((item) =>
        isRecord(item) && typeof item.text === "string"
          ? [{ text: item.text, checked: item.checked === true }]
          : [],
      )
    : [];
  const comments: BacklogTaskComment[] = Array.isArray(task.comments)
    ? task.comments.flatMap((item) => {
        if (!isRecord(item) || typeof item.body !== "string") return [];
        const createdAt = text(item.createdAt);
        const author = text(item.author);
        return [
          { body: item.body, ...(createdAt ? { createdAt } : {}), ...(author ? { author } : {}) },
        ];
      })
    : [];
  const description = text(task.description);
  const implementationPlan = text(task.implementationPlan);
  const implementationNotes = text(task.implementationNotes);
  const finalSummary = text(task.finalSummary);
  return {
    ...summary,
    ...(description ? { description } : {}),
    acceptanceCriteria: criteria,
    ...(implementationPlan ? { implementationPlan } : {}),
    ...(implementationNotes ? { implementationNotes } : {}),
    ...(finalSummary ? { finalSummary } : {}),
    comments,
    references: strings(task.references),
  };
}

/** `backlog config get statuses` prints "To Do, In Progress, Done". */
export function parseStatuses(output: string): string[] {
  return output
    .split(",")
    .map((status) => status.trim())
    .filter(Boolean);
}
