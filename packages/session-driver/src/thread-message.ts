export const THREAD_MESSAGE_CUSTOM_TYPE = "pi-gui.thread-message";

export interface ThreadMessageDetails {
  /** Unique per message; the driver matches pi's delivery events with it. */
  readonly id: string;
  readonly kind: "message" | "run-ended";
  readonly senderWorkspaceId: string;
  readonly senderSessionId: string;
  readonly project: string;
  /** Absent for a message from another project. */
  readonly title?: string;
  /** The run status; only for kind "run-ended". */
  readonly status?: string;
}

const nonEmpty = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The details of a thread message, or undefined when they do not have this shape. */
export function readThreadMessageDetails(details: unknown): ThreadMessageDetails | undefined {
  if (typeof details !== "object" || details === null) return undefined;
  const record = details as Record<string, unknown>;
  if (record.kind !== "message" && record.kind !== "run-ended") return undefined;
  if (
    !nonEmpty(record.id) ||
    !nonEmpty(record.senderWorkspaceId) ||
    !nonEmpty(record.senderSessionId) ||
    !nonEmpty(record.project)
  ) {
    return undefined;
  }
  return {
    id: record.id,
    kind: record.kind,
    senderWorkspaceId: record.senderWorkspaceId,
    senderSessionId: record.senderSessionId,
    project: record.project,
    ...(typeof record.title === "string" ? { title: record.title } : {}),
    ...(typeof record.status === "string" ? { status: record.status } : {}),
  };
}
