import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import {
  EntryKind,
  ThreadStatus,
  type Message,
  type Project,
  type StateChange,
  type ThreadSummary,
  type TranscriptEntry,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState, SessionRecord, SessionStatus } from "../../contracts/desktop-state";
import { splitStageTitle } from "../../contracts/stage-title";
import { buildThreadSidebarModel, threadIndicator } from "../../contracts/thread-groups";
import type { TranscriptMessage } from "../../contracts/timeline-types";

export const MAX_PLAINTEXT_BYTES = 65519;
export const PAGE_SIZE = 50;
export const MAX_THREADS = 100;
export const LIST_BUDGET_BYTES = 32768;
export const TITLE_MAX_CHARS = 120;
export const ENTRY_MAX_BYTES = 8192;
export const TRIMMED_SUFFIX = " [trimmed]";

export interface PhoneTranscript {
  readonly thread: string;
  readonly entries: readonly TranscriptEntry[];
}

export interface PhoneProjection {
  readonly projects: readonly Project[];
  readonly threads: readonly ThreadSummary[];
  /** All projected entries of the open thread, when one is open and listed. */
  readonly transcript?: PhoneTranscript;
}

export type PhoneChange = Omit<StateChange, "seq" | "base">;

const THREAD_STATUS: Record<SessionStatus, ThreadStatus> = {
  idle: ThreadStatus.Idle,
  running: ThreadStatus.Running,
  failed: ThreadStatus.Failed,
};

export function messageBytes(message: Message): number {
  return Buffer.byteLength(JSON.stringify(message), "utf8");
}

function cutTitle(text: string): string {
  return Array.from(text).slice(0, TITLE_MAX_CHARS).join("");
}

export function trimEntryText(text: string): string {
  if (Buffer.byteLength(text, "utf8") <= ENTRY_MAX_BYTES) {
    return text;
  }
  const bytes = Buffer.from(text, "utf8");
  let end = ENTRY_MAX_BYTES;
  // Back up to the start of a character so the cut never splits one.
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) {
    end -= 1;
  }
  return bytes.subarray(0, end).toString("utf8") + TRIMMED_SUFFIX;
}

export function projectThreads(
  state: DesktopAppState,
): Pick<PhoneProjection, "projects" | "threads"> {
  const model = buildThreadSidebarModel(state);
  const threads: ThreadSummary[] = [];
  let projects: Project[] = [];
  for (const entry of model.recencyOrder) {
    if (threads.length >= MAX_THREADS) break;
    const split = splitStageTitle(entry.session.title);
    const summary: ThreadSummary = {
      id: sessionKey({ workspaceId: entry.workspaceId, sessionId: entry.session.id }),
      project_id: entry.folderId,
      title: cutTitle(split.title),
      status: THREAD_STATUS[entry.session.status],
      ...(split.stage ? { stage: split.stage.toLowerCase() } : {}),
      ...(split.backlogTask ? { backlog_task: split.backlogTask } : {}),
      needs_you: threadIndicator(entry) === "waiting",
    };
    const nextThreads = [...threads, summary];
    const used = new Set(nextThreads.map((thread) => thread.project_id));
    const nextProjects = model.folders
      .filter((folder) => used.has(folder.id))
      .map((folder): Project => ({ id: folder.id, name: cutTitle(folder.name) }));
    const bytes = Buffer.byteLength(
      JSON.stringify({ projects: nextProjects, threads: nextThreads }),
      "utf8",
    );
    if (bytes > LIST_BUDGET_BYTES) break;
    threads.push(summary);
    projects = nextProjects;
  }
  return { projects, threads };
}

export function projectTranscript(
  transcript: readonly TranscriptMessage[],
  status: SessionStatus,
): TranscriptEntry[] {
  const kept: { kind: EntryKind; text: string; running: boolean }[] = [];
  for (const item of transcript) {
    if (item.kind === "message") {
      if (item.role === "user")
        kept.push({ kind: EntryKind.User, text: item.text, running: false });
      else if (item.role === "assistant") {
        kept.push({ kind: EntryKind.Assistant, text: item.text, running: false });
      }
    } else if (item.kind === "tool") {
      kept.push({
        kind: EntryKind.Tool,
        text: item.label || item.toolName,
        running: item.status === "running",
      });
    }
  }
  return kept.map((entry, index) => ({
    index,
    kind: entry.kind,
    text: trimEntryText(entry.text),
    streaming:
      entry.kind === EntryKind.Tool
        ? entry.running
        : entry.kind === EntryKind.Assistant && status === "running" && index === kept.length - 1,
  }));
}

function fitPage(
  entries: readonly TranscriptEntry[],
  start: number,
  end: number,
  build: (start: number, entries: TranscriptEntry[]) => Message,
): Message {
  let from = start;
  for (;;) {
    const message = build(from, entries.slice(from, end));
    if (messageBytes(message) <= MAX_PLAINTEXT_BYTES || from >= end) {
      return message;
    }
    from += 1;
  }
}

export function snapshotMessage(seq: number, projection: PhoneProjection): Message {
  const { projects, threads, transcript } = projection;
  const base = { seq, projects: [...projects], threads: [...threads] };
  if (!transcript) {
    return { type: "state_snapshot", content: base };
  }
  const end = transcript.entries.length;
  return fitPage(transcript.entries, Math.max(0, end - PAGE_SIZE), end, (start, entries) => ({
    type: "state_snapshot",
    content: { ...base, transcript: { thread: transcript.thread, start, entries } },
  }));
}

/** The change as a message, or a snapshot with the same `seq` when the change is too large. */
export function changeMessage(
  seq: number,
  base: number,
  change: PhoneChange,
  projection: PhoneProjection,
): Message {
  const message: Message = { type: "state_change", content: { seq, base, ...change } };
  return messageBytes(message) <= MAX_PLAINTEXT_BYTES ? message : snapshotMessage(seq, projection);
}

/** The page just before `before`, or nothing when the request is not for the open thread. */
export function pageMessage(
  projection: PhoneProjection | undefined,
  thread: string,
  before: number,
): Message | undefined {
  const transcript = projection?.transcript;
  if (!transcript || transcript.thread !== thread || !(before >= 1)) {
    return undefined;
  }
  const end = Math.min(Math.floor(before), transcript.entries.length);
  return fitPage(transcript.entries, Math.max(0, end - PAGE_SIZE), end, (start, entries) => ({
    type: "transcript_page",
    content: { thread, start, entries },
  }));
}

export function findSessionByKey(
  state: DesktopAppState,
  key: string,
): { readonly ref: SessionRef; readonly session: SessionRecord } | undefined {
  for (const workspace of state.workspaces) {
    for (const session of workspace.sessions) {
      const ref = { workspaceId: workspace.id, sessionId: session.id };
      if (sessionKey(ref) === key) {
        return { ref, session };
      }
    }
  }
  return undefined;
}
