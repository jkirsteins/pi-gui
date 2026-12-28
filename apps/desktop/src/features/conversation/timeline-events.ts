import type { SessionTranscriptCustomMessage } from "@pi-gui/session-driver";
import type { TimelineToolCall } from "../../../contracts/timeline-types";
import { summarizeThreadMessage } from "../../../contracts/thread-message";

export type EventKind = "thread" | "decision" | "question" | "system";

export interface TimelineEvent {
  readonly kind: EventKind;
  readonly label: string;
  readonly preview: string;
}

export interface ToolEvent extends TimelineEvent {
  /** The input shown as the expanded box's markdown text; unset when the preview is all of it. */
  readonly textKey?: string;
  /** Why the call did not do its work. */
  readonly failure?: string;
}

/** Custom message types that are app notes. Any other type belongs to some other extension. */
const NOTE_LABELS: ReadonlyMap<string, readonly [EventKind, string]> = new Map([
  ["workflow-answer", ["decision", "Workflow answer"]],
  ["lifecycle", ["system", "Task note"]],
  ["lifecycle-model-fallback", ["system", "Task note"]],
  ["lifecycle-model-switch", ["system", "Task note"]],
  ["merge-queued", ["system", "Merge note"]],
  ["merge-not-yet", ["system", "Merge note"]],
  ["merge-queue-left", ["system", "Merge note"]],
  ["pi-gui-thread-stopped", ["system", "Thread note"]],
  ["pi-gui:pause-cut", ["system", "Thread note"]],
  ["pi-gui:pause-resumed", ["system", "Thread note"]],
  ["pi-gui:disk-resumed", ["system", "Thread note"]],
  ["pi-gui:runtime-interrupted", ["system", "Thread note"]],
]);

/** The event a custom message is drawn as; undefined for one drawn as a plain message. */
export function customEvent(item: SessionTranscriptCustomMessage): TimelineEvent | undefined {
  if (item.decision) {
    const who = item.decision.decidedBy === "lead" ? "lead" : "workflow lead";
    return { kind: "decision", label: `Decided by the ${who}`, preview: item.decision.what };
  }
  if (item.threadMessage) {
    const { sender, preview } = summarizeThreadMessage(item.threadMessage, item.text);
    return { kind: "thread", label: sender, preview };
  }
  const note = NOTE_LABELS.get(item.customType);
  return note ? { kind: note[0], label: note[1], preview: firstLine(item.text) } : undefined;
}

const TOOLS: ReadonlyMap<
  string,
  readonly [EventKind, string, previewKey?: string, textKey?: string]
> = new Map([
  ["send_message_to_thread", ["thread", "Message to thread", "message", "message"]],
  ["create_child_thread", ["thread", "New sub-thread", "prompt", "prompt"]],
  ["start_thread", ["thread", "New thread", "title", "prompt"]],
  ["answer_subtask_question", ["decision", "Answer", "answer", "answer"]],
  ["amend_contract", ["decision", "Contract change", "reason", "reason"]],
  ["update_epic_plan", ["decision", "Plan change"]],
  ["set_stage", ["system", "Stage change", "stage", "stage"]],
]);

/** The event a tool call is drawn as; undefined for one drawn as a tool row. */
export function toolEvent(item: TimelineToolCall): ToolEvent | undefined {
  const tool = TOOLS.get(item.toolName);
  if (!tool) return undefined;
  const [kind, label, previewKey, textKey] = tool;
  const input = record(item.input);
  const preview = previewKey ? firstLine(string(input[previewKey])) : planParts(input);
  const failure = toolFailure(item);
  return {
    kind,
    label,
    preview,
    ...(textKey ? { textKey } : {}),
    ...(failure === undefined ? {} : { failure }),
  };
}

/** The text parts of a tool result. */
export function toolResultText(output: unknown): string {
  const content = record(output).content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => string(record(part).text))
    .filter(Boolean)
    .join("\n");
}

function toolFailure(item: TimelineToolCall): string | undefined {
  const error = string(record(record(item.output).details).error);
  if (error) return error;
  if (item.status !== "error") return undefined;
  return toolResultText(item.output) || "No result";
}

function planParts(input: Record<string, unknown>): string {
  const ids = (value: unknown) => (Array.isArray(value) ? value.map(String).join(", ") : "");
  const changes = [
    ["Count as done", ids(input.satisfied)],
    ["Drop", ids(input.drop)],
    ["Add", ids(input.add)],
  ]
    .filter(([, list]) => list)
    .map(([verb, list]) => `${verb} ${list}`);
  if (changes.length) return changes.join("; ");
  return [
    ...(input.edges === undefined ? [] : ["Dependencies"]),
    ...(input.milestones === undefined ? [] : ["Milestones"]),
  ].join(", ");
}

function firstLine(text: string): string {
  return (
    text
      .split("\n")
      .find((line) => line.trim().length > 0)
      ?.trim() ?? ""
  );
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function string(value: unknown): string {
  return typeof value === "string" ? value : "";
}
