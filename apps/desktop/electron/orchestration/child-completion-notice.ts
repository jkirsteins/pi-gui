import { WORKER_RUN_ENDED_PREFIX } from "../../contracts/thread-message";

export type ChildRunStatus = "completed" | "failed" | "stopped" | "incomplete" | "interrupted";

export const CHILD_NOTICE_REPLY_LIMIT = 4000;

export function buildChildCompletionNotice(input: {
  readonly title: string;
  readonly childThreadId: string;
  readonly status: ChildRunStatus;
  readonly finalReply?: string;
}): string {
  const lines = [
    `${WORKER_RUN_ENDED_PREFIX} "${input.title}" (thread ${input.childThreadId}) ended a run you started without messaging you.`,
    `Status: ${input.status}`,
  ];
  const reply = input.finalReply ?? "";
  if (reply.trim().length === 0) {
    lines.push("It left no reply.");
    return lines.join("\n");
  }
  lines.push("Its final reply:");
  if (reply.length <= CHILD_NOTICE_REPLY_LIMIT) {
    lines.push(reply);
  } else {
    lines.push(
      reply.slice(0, CHILD_NOTICE_REPLY_LIMIT),
      `(Cut after ${CHILD_NOTICE_REPLY_LIMIT} characters. Use read_thread with thread_id ${input.childThreadId} for the full reply.)`,
    );
  }
  return lines.join("\n");
}
