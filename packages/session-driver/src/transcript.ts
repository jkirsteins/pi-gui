import type { DecisionDetails } from "./decision.js";
import type { ThreadMessageDetails } from "./thread-message.js";
import type { ExtensionAction } from "./extension-actions.js";
import type { HostUiRequest, HostUiTab } from "./types.js";

export interface SessionTranscriptImageAttachment {
  readonly kind: "image";
  readonly mimeType: string;
  readonly data: string;
  readonly name?: string;
}

export interface SessionTranscriptFileAttachment {
  readonly kind: "file";
  readonly name: string;
  readonly mimeType: string;
  readonly fsPath: string;
  readonly sizeBytes?: number;
}

export type SessionTranscriptAttachment =
  SessionTranscriptImageAttachment | SessionTranscriptFileAttachment;

/** Custom entry that marks the user message written right after it as sent from the phone. */
export const SENT_FROM_CUSTOM_TYPE = "pi-gui.sent-from";

export type SessionTranscriptRole = "user" | "assistant" | "branchSummary" | "compactionSummary";

export interface SessionTranscriptMessage {
  readonly kind: "message";
  readonly role: SessionTranscriptRole;
  readonly text: string;
  readonly attachments?: readonly SessionTranscriptAttachment[];
  readonly createdAt: string;
  readonly id: string;
  /** Authoritative persisted entry identity; a live display row can retain its own id. */
  readonly sourceMessageId?: string;
  /** Set on a user message the paired phone sent. */
  readonly sentFrom?: "phone";
  /** Set on a user message with the sender's id for it. */
  readonly messageId?: string;
}

export interface SessionTranscriptToolCall {
  readonly kind: "tool";
  readonly id: string;
  readonly callId: string;
  readonly toolName: string;
  /** "error" also covers calls whose result never arrived (interrupted runs). */
  readonly status: "success" | "error";
  readonly input?: unknown;
  readonly output?: unknown;
  readonly createdAt: string;
}

/**
 * An extension's `pi.sendMessage({ customType, content, display: true })`, drawn the way
 * terminal pi draws it: the customType as a label over the markdown text.
 */
export interface SessionTranscriptCustomMessage {
  readonly kind: "custom";
  /** The pi session entry id, so live and reloaded rows share one identity. */
  readonly id: string;
  readonly createdAt: string;
  readonly customType: string;
  /** Markdown from the message's text parts. */
  readonly text: string;
  /** Who sent it; set only for a `pi-gui.thread-message` with readable details. */
  readonly threadMessage?: ThreadMessageDetails;
  /** Set for a `pi-gui.decision` entry with readable details: a lead's own decision. */
  readonly decision?: DecisionDetails;
  /** The tool call that wrote this answer entry; set only for an answer. */
  readonly toolCallId?: string;
}

/** The custom entry type an extension writes with `pi.appendEntry` to show a card in pi-gui. */
export const EXTENSION_CARD_CUSTOM_TYPE = "pi-gui.card";

export type ExtensionCardTone = "neutral" | "success" | "warning" | "error";

export interface ExtensionCardRow {
  readonly label: string;
  readonly value: string;
}

/**
 * A card an extension declares as data with `pi.appendEntry("pi-gui.card", card)`.
 * pi-gui draws it with its own component; there are no styling knobs.
 */
export interface ExtensionCard {
  /**
   * Writing another card with the same key updates this one where it first appeared,
   * instead of adding a new row.
   */
  readonly key?: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly tone: ExtensionCardTone;
  readonly rows: readonly ExtensionCardRow[];
  readonly actions: readonly ExtensionAction[];
}

export interface SessionTranscriptCard {
  readonly kind: "card";
  /**
   * `card:<key>` for a keyed card, else the pi entry id, so the live row and the reopened
   * row are the same item.
   */
  readonly id: string;
  readonly createdAt: string;
  readonly card: ExtensionCard;
}

/**
 * The custom entry type an extension writes with `pi.appendEntry` to pin a card above the
 * composer: the card fields with a required key, or `{ key, remove: true }` to unpin it.
 */
export const EXTENSION_PIN_CUSTOM_TYPE = "pi-gui.pin";

/**
 * The latest write of one pinned card on the active branch. Pins are reduced over the whole
 * branch, not the compaction range, so a pin outlives the turns it was written in. Its place in
 * the transcript means nothing: the app draws pins above the composer, never in the timeline.
 */
export interface SessionTranscriptPin {
  readonly kind: "pin";
  /** `pin:<key>`, so each write replaces the one before. */
  readonly id: string;
  /** The latest write's time, so a write after the user hid the pin shows it again. */
  readonly createdAt: string;
  /** Null once the extension removed it, so the live update can replace it in place. */
  readonly card: ExtensionCard | null;
}

/**
 * A shell command the user ran with `!cmd` or `!!cmd`, from pi's `bashExecution` message.
 * While it runs, one live item holds the output so far; the recorded entry replaces it.
 */
export interface SessionTranscriptShell {
  readonly kind: "shell";
  /** The pi session entry id, or a live id while the command runs. */
  readonly id: string;
  /** The recorded entry's id once known, so a live row and its reloaded row match. */
  readonly sourceMessageId?: string;
  readonly createdAt: string;
  readonly command: string;
  readonly output: string;
  /** Absent while running, and when the command was cancelled or did not report one. */
  readonly exitCode?: number;
  readonly cancelled: boolean;
  /** Pi kept only the tail of the output. */
  readonly truncated: boolean;
  /** `!!`: the output is not part of the agent's context. */
  readonly excludeFromContext: boolean;
  readonly status: "running" | "done";
  readonly fullOutputPath?: string;
}

/** The custom entry type pi-gui writes for every question card, asked and answered. */
export const QUESTION_RECORD_CUSTOM_TYPE = "pi-gui.question";

export type QuestionRecordQuestion =
  | {
      readonly kind: "select";
      readonly title: string;
      readonly options: readonly string[];
      readonly askUser?: true;
      readonly decisionType?: string;
      readonly aboutThread?: readonly [workspaceId: string, sessionId: string];
      readonly passOn?: { readonly card: string; readonly answers: readonly string[] };
    }
  | {
      readonly kind: "confirm";
      readonly title: string;
      readonly message: string;
      readonly tabs?: readonly HostUiTab[];
      readonly decisionType?: string;
    };

/** The subtask a question is about, shown over its record. */
export interface QuestionRecordSubtask {
  readonly taskId: string;
  readonly title: string;
}

export type QuestionRecordOutcome =
  | {
      readonly type: "picked";
      readonly option: string;
      readonly byAgent?: true;
      readonly typed?: true;
      /** On Cancel only: the user pressed it. */
      readonly byUser?: true;
    }
  /** The user answered in text and picked nothing. */
  | { readonly type: "replied" }
  | { readonly type: "closed"; readonly byUser?: true };

/** A question card kept in the transcript. It has no outcome while the card is still open. */
export interface SessionTranscriptQuestion {
  readonly kind: "question";
  /** `question:<requestId>` */
  readonly id: string;
  readonly requestId: string;
  readonly createdAt: string;
  readonly question: QuestionRecordQuestion;
  readonly subtask?: QuestionRecordSubtask;
  /** The label of the worker or helper thread that raised the card, when it is not this thread. */
  readonly from?: string;
  readonly outcome?: QuestionRecordOutcome;
}

/** A non-empty decision type, kept on a question record so a restored card routes like the live one. */
export function decisionTypeOf(value: unknown): { readonly decisionType?: string } {
  return typeof value === "string" && value !== "" ? { decisionType: value } : {};
}

/** The link of a card to the card of another thread that it puts to the user, from known fields only. */
export function cardLinkOf(value: unknown): {
  readonly aboutThread?: readonly [string, string];
  readonly passOn?: { readonly card: string; readonly answers: readonly string[] };
} {
  const { aboutThread, passOn } = (value ?? {}) as { aboutThread?: unknown; passOn?: unknown };
  const { card, answers } = (passOn ?? {}) as { card?: unknown; answers?: unknown };
  const text = (part: unknown): part is string => typeof part === "string" && part !== "";
  return {
    ...(Array.isArray(aboutThread) && aboutThread.length === 2 && aboutThread.every(text)
      ? { aboutThread: [aboutThread[0] as string, aboutThread[1] as string] as const }
      : {}),
    ...(text(card) && Array.isArray(answers) && answers.every(text)
      ? { passOn: { card, answers: [...(answers as string[])] } }
      : {}),
  };
}

/** The only definition of a question card: a request the user answers by picking or confirming. */
export function questionOf(request: HostUiRequest): QuestionRecordQuestion | undefined {
  switch (request.kind) {
    case "confirm":
      return {
        kind: "confirm",
        title: request.title,
        message: request.message,
        ...(request.tabs && request.tabs.length > 0 ? { tabs: request.tabs } : {}),
        ...decisionTypeOf(request.decisionType),
      };
    case "select":
      return {
        kind: "select",
        title: request.title,
        options: [...request.options],
        ...(request.askUser === true ? { askUser: true as const } : {}),
        ...decisionTypeOf(request.decisionType),
        ...cardLinkOf(request),
      };
    case "input":
    case "editor":
    case "notify":
    case "status":
    case "widget":
    case "title":
    case "editorText":
    case "reset":
    case "dismiss":
      return undefined;
    default: {
      const unclassified: never = request;
      return unclassified;
    }
  }
}

export type SessionTranscriptItem =
  | SessionTranscriptMessage
  | SessionTranscriptToolCall
  | SessionTranscriptShell
  | SessionTranscriptCustomMessage
  | SessionTranscriptCard
  | SessionTranscriptPin
  | SessionTranscriptQuestion;

/**
 * A card, or the row that says why a `pi-gui.card` or `pi-gui.pin` entry could not be drawn.
 * These sit in the transcript where their entry is in the session file.
 */
export function isCardEntryItem(item: SessionTranscriptItem): boolean {
  return (
    item.kind === "card" ||
    item.kind === "question" ||
    (item.kind === "custom" &&
      (item.customType === EXTENSION_CARD_CUSTOM_TYPE ||
        item.customType === EXTENSION_PIN_CUSTOM_TYPE))
  );
}
