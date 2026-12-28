import type { SessionTranscriptCustomMessage } from "@pi-gui/session-driver";
import { eventView, isEventTool, type EventView } from "../../../contracts/client-core";
import type { TimelineToolCall } from "../../../contracts/timeline-types";
import { summarizeThreadMessage } from "../../../contracts/thread-message";

export type EventKind = EventView["kind"] | "question";

/** The event a custom message is drawn as; undefined for one drawn as a plain message. */
export function customEvent(item: SessionTranscriptCustomMessage): EventView | undefined {
  if (item.threadMessage) {
    const { sender, preview } = summarizeThreadMessage(item.threadMessage, item.text);
    return { kind: "thread", label: sender, preview };
  }
  return eventView(item);
}

/** The event a tool call is drawn as; undefined for one drawn as a tool row. */
export function toolEvent(item: TimelineToolCall): EventView | undefined {
  return isEventTool(item.toolName) ? eventView(item) : undefined;
}
