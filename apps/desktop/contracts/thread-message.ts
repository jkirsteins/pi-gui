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

export function summarizeThreadMessage(message: ThreadMessage): ThreadMessageSummary {
  const sender =
    message.title !== undefined
      ? `From thread ${message.title}`
      : `From project ${message.project}`;
  if (message.body.startsWith(WORKER_RUN_ENDED_PREFIX)) {
    const status = /^Status: (\S+)$/m.exec(message.body)?.[1];
    return { sender, preview: status === undefined ? "Run ended" : `Run ended: ${status}` };
  }
  const first = message.body.split("\n").find((line) => line.trim().length > 0);
  return { sender, preview: first?.trim() ?? "" };
}
