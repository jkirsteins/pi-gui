import type { MessageSendStatus } from "./client-core";
import type {
  SessionTranscriptCard,
  SessionTranscriptCustomMessage,
  SessionTranscriptMessage,
  SessionTranscriptPin,
  SessionTranscriptQuestion,
  SessionTranscriptRole,
  SessionTranscriptShell,
} from "@pi-gui/session-driver";
import type { TurnChangeSummary } from "./review";

export type SessionRole = SessionTranscriptRole;
export type TimelineTone = "neutral" | "success" | "warning" | "error";
export type TimelineToolStatus = "running" | "success" | "error";
export type TimelineSummaryPresentation = "inline" | "divider";

export interface TimelineActivity {
  readonly kind: "activity";
  readonly id: string;
  readonly createdAt: string;
  readonly label: string;
  readonly detail?: string;
  readonly metadata?: string;
  readonly tone?: TimelineTone;
}

export interface TimelineToolCall {
  readonly kind: "tool";
  readonly id: string;
  readonly callId: string;
  readonly toolName: string;
  readonly status: TimelineToolStatus;
  readonly label: string;
  readonly detail?: string;
  readonly metadata?: string;
  readonly createdAt: string;
  readonly input?: unknown;
  readonly output?: unknown;
  /** The raw error of a failed setup step; only the phone projection reads it. */
  readonly errorText?: string;
}

export interface TimelineSummary {
  readonly kind: "summary";
  readonly id: string;
  readonly createdAt: string;
  readonly label: string;
  readonly metadata?: string;
  readonly presentation: TimelineSummaryPresentation;
}

/** Where one server on the MCP card stands. `needs-auth` and `failed` are what pi reported. */
export type McpCardRowState =
  "needs-auth" | "signing-in" | "failed" | "checking" | "connected" | "skipped";

export interface TimelineMcpCardRow {
  readonly name: string;
  /** What pi reported when it warned: the server needs sign-in, or failed to connect. */
  readonly kind: "needs-auth" | "failed";
  readonly state: McpCardRowState;
  /** Pi's error for a failed server, or why the last sign-in or check did not work. */
  readonly error?: string;
  /** Present while a sign-in runs: the browser link once pi has printed it. */
  readonly signIn?: { readonly phase: "starting" | "waiting"; readonly url?: string };
  /** False for a server that does not sign in with OAuth, so only Skip applies. */
  readonly canSignIn: boolean;
  /** The agent's tool call waits for this server to be signed in, reconnected or skipped. */
  readonly holding?: true;
}

/**
 * Pi's "MCP servers need attention" warning, as a card in the thread. Main keeps it apart from
 * pi's session file and places it after the item it followed when the transcript is published.
 */
export interface TimelineMcpCard {
  readonly kind: "mcp-card";
  readonly id: string;
  readonly createdAt: string;
  /** Pi's `config: ...` lines, shown as plain text. */
  readonly configLines: readonly string[];
  readonly rows: readonly TimelineMcpCardRow[];
  /** Every row is connected or skipped. */
  readonly resolved: boolean;
  /** A tool call of the agent waits on one of the rows. */
  readonly holding: boolean;
}

export type TranscriptMessage =
  | SessionTranscriptMessage
  | SessionTranscriptCustomMessage
  | SessionTranscriptCard
  | SessionTranscriptPin
  | SessionTranscriptQuestion
  | SessionTranscriptShell
  | TimelineMcpCard
  | TimelineActivity
  | TimelineToolCall
  | TimelineSummary;

/**
 * What the conversation timeline draws: the transcript without its pins, which show above the
 * composer. The renderer splits them off once, so a pin reaching the timeline fails typecheck.
 */
export type TimelineTranscriptItem = Exclude<TranscriptMessage, SessionTranscriptPin>;

/**
 * A derived, view-only marker inserted between turns to show how long the agent
 * worked on the preceding user prompt. Never persisted or produced by the store;
 * the timeline computes it from real message/tool timestamps at render time, so
 * it is kept out of {@link TranscriptMessage} to avoid leaking into store code.
 */
/** A message the host does not show yet: on its way, or not sent. */
export type TimelineOutgoingMessage = Extract<TranscriptMessage, { kind: "message" }> & {
  readonly sendStatus: readonly MessageSendStatus[];
  readonly attachmentIds: readonly string[];
  /** The option a card answer picked. */
  readonly answerOption: string | null;
};

export interface TimelineTurnMarker {
  readonly kind: "turn-marker";
  readonly id: string;
  readonly durationMs: number;
}

/** A derived, view-only card listing the files one captured turn changed, placed after that turn. */
export interface TimelineTurnChanges {
  readonly kind: "turn-changes";
  readonly id: string;
  readonly turn: TurnChangeSummary;
}

/**
 * A derived, view-only "Working" line kept at the bottom of the turn that is still running, so
 * it stays under the latest tool row or reply text. `startedAt` is when the run began.
 */
export interface TimelineWorkingIndicator {
  readonly kind: "working";
  readonly id: "working-indicator";
  readonly startedAt?: string;
}

export type DisplayTimelineItem =
  TimelineTranscriptItem | TimelineTurnMarker | TimelineTurnChanges | TimelineWorkingIndicator;
