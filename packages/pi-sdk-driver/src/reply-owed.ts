import type {
  ExtensionContext,
  ExtensionFactory,
  SessionEntry,
} from "@earendil-works/pi-coding-agent";
import { REPLY_OWED_EVENT } from "@pi-gui/session-driver";
import { messageIdOf } from "./compat/pi-message-id.js";
import { parseQuestionRecord } from "./session-supervisor-utils.js";

export const ANSWER_USER_TOOL = "answer_user";

/** The heading of the card whose typed reply the agent has not answered yet. */
export function owedReply(branch: readonly SessionEntry[]): string | undefined {
  const headings = new Map<string, { title: string; confirm: boolean }>();
  let owed: string | undefined;
  let waiting: string | undefined;
  let arrived = false;
  for (const entry of branch) {
    if (entry.type === "custom") {
      const record = parseQuestionRecord(entry);
      if (!record) continue;
      if (record.question)
        headings.set(record.requestId, {
          title: record.question.title.split("\n", 1)[0]!.trim(),
          confirm: record.question.kind === "confirm",
        });
      const { outcome } = record;
      const card = headings.get(record.requestId);
      if (!outcome || !card) continue;
      if (outcome.type === "replied" || (outcome.type === "picked" && outcome.typed)) {
        owed = card.title;
        arrived = false;
        waiting = undefined;
      } else if (outcome.type === "picked") {
        waiting = card.confirm && outcome.option === "Cancel" ? card.title : undefined;
      } else {
        waiting = outcome.byUser ? card.title : undefined;
      }
      continue;
    }
    if (entry.type === "custom_message") {
      arrived = true;
      continue;
    }
    if (entry.type !== "message") continue;
    const { message } = entry;
    if (message.role === "user") {
      if (waiting !== undefined && messageIdOf(message) !== undefined) owed = waiting;
      waiting = undefined;
      arrived = true;
    } else if (message.role === "toolResult") {
      if (message.toolName === ANSWER_USER_TOOL && !message.isError) owed = undefined;
    } else if (message.role === "assistant" && arrived && message.stopReason === "stop") {
      if (message.content.some((part) => part.type === "text" && part.text.trim()))
        owed = undefined;
    }
  }
  return owed;
}

export const replyOwedText = (heading: string): string =>
  `No card was shown. The user typed a reply to your card "${heading}", and you have not answered it. This is not a "no" from the user. Answer what they said with ${ANSWER_USER_TOOL}, then make this call again. If their message is not in the thread yet, end your turn and it reaches you.`;

export function createAnswerUserExtension(): ExtensionFactory {
  return (pi) => {
    let ctx: ExtensionContext | undefined;
    pi.on("session_start", (_event, context) => {
      ctx = context;
    });
    pi.events.on(REPLY_OWED_EVENT, (data) => {
      const heading = ctx && owedReply(ctx.sessionManager.getBranch());
      if (heading !== undefined) (data as { refusal?: string }).refusal = replyOwedText(heading);
    });
    pi.registerTool({
      name: ANSWER_USER_TOOL,
      label: "Answer the user",
      exposure: "model-only",
      executionMode: "sequential",
      description:
        "Answer what the user typed in reply to a card. The answer shows in the thread as your normal message, and you go on working. " +
        "Call it before you show the next card: every card is refused until the typed reply is answered. Answer their question or say what you do with what they said; do not only say that you saw it. " +
        "A picked option with no typed text needs no answer. Text you write next to another tool call does not count as the answer, so write the answer only here. When you end your turn with a text answer, do not call this tool too.",
      parameters: {
        type: "object",
        properties: {
          answer: {
            type: "string",
            description: "Your answer, in markdown. The user reads it in the thread.",
          },
        },
        required: ["answer"],
        additionalProperties: false,
      } as never,
      execute: async (_id: string, params: unknown) => {
        const answer = String((params as { answer?: unknown }).answer ?? "").trim();
        if (!answer) throw new Error("The answer is empty. Nothing was shown. Write the answer.");
        return {
          content: [
            { type: "text" as const, text: "The user sees your answer in the thread. Go on." },
          ],
          details: { answer },
        };
      },
    } as never);
  };
}
