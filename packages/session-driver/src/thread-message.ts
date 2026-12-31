export const THREAD_MESSAGE_CUSTOM_TYPE = "pi-gui.thread-message";

export type AppSender =
  | { readonly kind: "workflow"; readonly parentTask: string; readonly subtask?: string }
  | { readonly kind: "pi-gui" };

export interface ThreadMessageDetails {
  /** Unique per message; the driver matches pi's delivery events with it. */
  readonly id: string;
  readonly kind: "message" | "run-ended";
  /** The thread behind the message: both set or both absent. Absent only with appSender. */
  readonly senderWorkspaceId?: string;
  readonly senderSessionId?: string;
  /** Set for a message from a thread. */
  readonly project?: string;
  /** Absent for a message from another project. */
  readonly title?: string;
  /** The run status; only for kind "run-ended". */
  readonly status?: string;
  /** Set when pi-gui sent the message itself. */
  readonly appSender?: AppSender;
  /** The answer to a card shown again after pi-gui stopped; only with appSender. */
  readonly restoredAnswer?: {
    readonly requestId: string;
    readonly title: string;
    readonly option: string;
    /** An agent decided the answer. */
    readonly byAgent?: true;
  };
}

const nonEmpty = (value: unknown): value is string => typeof value === "string" && value !== "";

function readAppSender(value: unknown): AppSender | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const record = value as Record<string, unknown>;
  if (record.kind === "pi-gui") return { kind: "pi-gui" };
  if (record.kind !== "workflow" || !nonEmpty(record.parentTask)) return undefined;
  if (record.subtask !== undefined && !nonEmpty(record.subtask)) return undefined;
  return {
    kind: "workflow",
    parentTask: record.parentTask,
    ...(record.subtask === undefined ? {} : { subtask: record.subtask as string }),
  };
}

/** The details of a thread message, or undefined when they do not have this shape. */
export function readThreadMessageDetails(details: unknown): ThreadMessageDetails | undefined {
  if (typeof details !== "object" || details === null) return undefined;
  const record = details as Record<string, unknown>;
  if (record.kind !== "message" && record.kind !== "run-ended") return undefined;
  if (!nonEmpty(record.id)) return undefined;
  const common = {
    id: record.id,
    kind: record.kind as ThreadMessageDetails["kind"],
    ...(typeof record.title === "string" ? { title: record.title } : {}),
    ...(typeof record.status === "string" ? { status: record.status } : {}),
  };
  if (record.appSender !== undefined) {
    const appSender = readAppSender(record.appSender);
    if (!appSender) return undefined;
    const answer = record.restoredAnswer as Record<string, unknown> | null | undefined;
    const restoredAnswer =
      typeof answer === "object" &&
      answer !== null &&
      typeof answer.requestId === "string" &&
      typeof answer.title === "string" &&
      typeof answer.option === "string"
        ? {
            requestId: answer.requestId,
            title: answer.title,
            option: answer.option,
            ...(answer.byAgent === true ? { byAgent: true as const } : {}),
          }
        : undefined;
    const hasWorkspace = nonEmpty(record.senderWorkspaceId);
    if (hasWorkspace !== nonEmpty(record.senderSessionId)) return undefined;
    return {
      ...common,
      ...(hasWorkspace
        ? {
            senderWorkspaceId: record.senderWorkspaceId as string,
            senderSessionId: record.senderSessionId as string,
          }
        : {}),
      ...(nonEmpty(record.project) ? { project: record.project } : {}),
      appSender,
      ...(restoredAnswer ? { restoredAnswer } : {}),
    };
  }
  if (
    !nonEmpty(record.senderWorkspaceId) ||
    !nonEmpty(record.senderSessionId) ||
    !nonEmpty(record.project)
  ) {
    return undefined;
  }
  return {
    ...common,
    senderWorkspaceId: record.senderWorkspaceId,
    senderSessionId: record.senderSessionId,
    project: record.project,
  };
}
