import type { ThreadMessageDetails } from "@pi-gui/session-driver";

/** Where a message that another project's thread sent came from. */
export interface ThreadMessageOrigin {
  /** Display name of the sending project. */
  readonly project: string;
  /** Thread id the receiver can pass to send_message_to_thread to answer. */
  readonly threadId: string;
  /** Title of the sending thread; set only for messages between worktrees of one project. */
  readonly title?: string;
}

export interface ThreadMessage extends ThreadMessageOrigin {
  readonly body: string;
}

// The origin travels inside the prompt text: the receiving model sees where the work came
// from, and the timeline can label it again after a restart, when only the text survives.
const HEADER =
  /^\[Message from project ("(?:[^"\\\n]|\\.)*") in thread ("(?:[^"\\\n]|\\.)*")(?: titled ("(?:[^"\\\n]|\\.)*"))?\]\n\n/;

export function formatThreadMessage(origin: ThreadMessageOrigin, body: string): string {
  const titled = origin.title === undefined ? "" : ` titled ${JSON.stringify(origin.title)}`;
  return `[Message from project ${JSON.stringify(origin.project)} in thread ${JSON.stringify(origin.threadId)}${titled}]\n\n${body}`;
}

/** Reads the origin header of a user message; null when the message has none. */
export function parseThreadMessage(text: string): ThreadMessage | null {
  const match = HEADER.exec(text);
  if (!match) return null;
  try {
    return {
      project: JSON.parse(match[1]!) as string,
      threadId: JSON.parse(match[2]!) as string,
      ...(match[3] === undefined ? {} : { title: JSON.parse(match[3]) as string }),
      body: text.slice(match[0].length),
    };
  } catch {
    return null;
  }
}

export const WORKER_RUN_ENDED_PREFIX = "[Worker run ended]";

export interface ThreadMessageSummary {
  /** "From thread <title>" or "From project <project>". */
  readonly sender: string;
  /** One line: the body's first non-blank line, or "Run ended: <status>" for a run-ended notice. */
  readonly preview: string;
}

/** The thread behind a message, when the app recorded one. */
export function senderThreadId(details: ThreadMessageDetails): string | undefined {
  return details.senderWorkspaceId !== undefined && details.senderSessionId !== undefined
    ? `${details.senderWorkspaceId}:${details.senderSessionId}`
    : undefined;
}

/** The message text after its origin header; the whole text when it does not start with it. */
export function threadMessageBody(details: ThreadMessageDetails, text: string): string {
  const threadId = senderThreadId(details);
  if (details.appSender || threadId === undefined || details.project === undefined) return text;
  const prefix = formatThreadMessage(
    {
      project: details.project,
      threadId,
      ...(details.title === undefined ? {} : { title: details.title }),
    },
    "",
  );
  return text.startsWith(prefix) ? text.slice(prefix.length) : text;
}

function appSenderLabel(sender: NonNullable<ThreadMessageDetails["appSender"]>): string {
  if (sender.kind === "pi-gui") return "From the app";
  return sender.subtask === undefined
    ? `From epic workflow ${sender.parentTask}`
    : `From epic workflow ${sender.parentTask}, subtask ${sender.subtask}`;
}

export function summarizeThreadMessage(
  details: ThreadMessageDetails,
  text: string,
): ThreadMessageSummary {
  const sender = details.appSender
    ? appSenderLabel(details.appSender)
    : details.title !== undefined
      ? `From thread ${details.title}`
      : `From project ${details.project}`;
  if (details.kind === "run-ended") {
    return {
      sender,
      preview: details.status === undefined ? "Run ended" : `Run ended: ${details.status}`,
    };
  }
  const first = threadMessageBody(details, text)
    .split("\n")
    .find((line) => line.trim().length > 0);
  return { sender, preview: first?.trim() ?? "" };
}
