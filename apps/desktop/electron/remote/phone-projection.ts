import { sessionKey, type SessionRef, type SessionTranscriptMessage } from "@pi-gui/session-driver";
import {
  BoardNodeKind,
  DecidedBy,
  EntryKind,
  IntentKind,
  QuietKind,
  type Card,
  type DecisionType,
  type LimitLine,
  type MergeLane,
  type QueuedMessage,
  ThreadStatus,
  type Message,
  type McpWait,
  McpWaitState,
  type Project,
  type QuietMark as PhoneQuietMark,
  type StateChange,
  type ThreadIntent as PhoneIntent,
  type TaskThread,
  type ThreadSummary,
  PauseAction,
  ThreadPause,
  type TranscriptEntry,
  type WorkflowBoard as PhoneBoard,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { queuedPreview } from "../../contracts/annotation-prompt";
import { QUEUE_TEXT_MAX_BYTES, phoneQueueFlags } from "./phone-queue-rules";
import type {
  DesktopAppState,
  QueuedComposerMessage,
  SessionRecord,
  SessionStatus,
} from "../../contracts/desktop-state";
import {
  THREAD_START_STEP_LABELS,
  threadStartPrompts,
  threadStartTitle,
  type ThreadStartRecord,
} from "../../contracts/thread-start";
import type { IntentOfThread } from "../../contracts/thread-intent";
import { diskSpaceLine } from "../../contracts/disk-space";
import { summarizeFailure } from "../../contracts/failure-summary";
import { limitStatusLines } from "../../contracts/limit-status";
import { getEffectiveModelRuntime } from "../../contracts/model-runtime";
import { lifecycleBlock } from "../../contracts/new-thread";
import { linkedWorktreeOf } from "../../contracts/workspace-roots";
import { iconVersionFromUrl } from "../../contracts/workspace-icon";
import { isQuestionDialog, questionOutcomeLabel } from "../../contracts/question-dialogs";
import { shownStage, splitStageTitle } from "../../contracts/stage-title";
import {
  buildThreadSidebarModel,
  quietMark,
  runningSource,
  type SidebarQuietMark,
  threadIndicator,
  type ThreadListEntry,
} from "../../contracts/thread-groups";
import { pauseAction, type PauseActionName } from "../../contracts/thread-action-facts";
import type { TimelineTranscriptItem, TranscriptMessage } from "../../contracts/timeline-types";
import { compareWorkflowNodes } from "../../contracts/workflow-order";
import { readOnlyEntryOf, taskLeadOf, taskThreadsOf } from "../../contracts/task-threads";
import { turnMarkerPositions } from "../../contracts/turn-markers";
import { threadCards } from "../../contracts/workflow-cards";
import { workflowBoard } from "../../contracts/workflow-board";
import type { WorkflowNodeKind } from "../../contracts/workflow-progress";
import { DESIGN_APPROVAL_TITLE_PREFIX } from "../../../../plugins/lifecycle/src/approval-title";
import {
  LABEL_MAX_CHARS,
  cutChars,
  phoneCard,
  questionContent,
  type QuestionSection,
} from "./phone-questions";

export const MAX_PLAINTEXT_BYTES = 65519;
export const PAGE_SIZE = 50;
export const LIST_BUDGET_BYTES = 32768;
export const PROJECT_BUDGET_BYTES = 16384;
export const TITLE_MAX_CHARS = 120;
export const ERROR_MAX_CHARS = 2000;
export const ENTRY_MAX_BYTES = 8192;
export const INTENT_MAX_BYTES = 16384;
export const WORKFLOW_MAX_BYTES = 49152;
export const BOARD_ERROR_MAX_BYTES = 512;
export const APPROVAL_MESSAGE_MAX_BYTES = 8192;
export const APPROVAL_MESSAGE_SHORT_BYTES = 1024;
export const QUEUE_MAX_ITEMS = 8;
export const TRIMMED_SUFFIX = " [trimmed]";

export interface PhoneTranscript {
  readonly thread: string;
  readonly entries: readonly TranscriptEntry[];
  /** The sections of each listed question record, by request id. */
  readonly questions: ReadonlyMap<string, readonly QuestionSection[]>;
  /** The base64 data of the image attachments of each listed entry, by entry index. */
  readonly attachments: ReadonlyMap<number, readonly string[]>;
}

export interface PhoneProjection {
  readonly projects: readonly Project[];
  readonly threads: readonly ThreadSummary[];
  /** All projected entries of the open thread, when one is open and listed. */
  readonly transcript?: PhoneTranscript;
  /** The open thread's card; empty when it has none. */
  readonly cards: readonly Card[];
  /** The open thread's MCP waits; empty when it has none or the phone is too old for them. */
  readonly mcpWaits?: readonly McpWait[];
  /** The open thread's queued messages; empty when it has none. */
  readonly queue: readonly QueuedMessage[];
  /** The lanes of the merge queue; empty when there are none. */
  readonly mergeQueue?: readonly MergeLane[];
  /** The provider limit lines; empty when none shows. */
  readonly limits: readonly LimitLine[];
  /** The open thread's intent, when one is open and listed. */
  readonly intent?: PhoneIntent;
  /** The open workflow thread's board, when it fits. */
  readonly workflow?: PhoneBoard;
}

export function projectLimits(state: DesktopAppState, nowMs: number): LimitLine[] {
  const lines = limitStatusLines(state.providerLimits, nowMs);
  if (!state.diskSpace) return lines;
  return [diskSpaceLine(state.diskSpace), ...lines];
}

export type PhoneChange = Omit<StateChange, "seq" | "base">;

const INTENT_KINDS = {
  understanding: IntentKind.Understanding,
  unconfirmed: IntentKind.Unconfirmed,
  message: IntentKind.Message,
} as const;

const THREAD_STATUS: Record<SessionStatus, ThreadStatus> = {
  idle: ThreadStatus.Idle,
  running: ThreadStatus.Running,
  failed: ThreadStatus.Failed,
};

export function messageBytes(message: Message): number {
  return Buffer.byteLength(JSON.stringify(message), "utf8");
}

function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

function cutTitle(text: string): string {
  return Array.from(text).slice(0, TITLE_MAX_CHARS).join("");
}

function trimText(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, "utf8") <= maxBytes) {
    return text;
  }
  const bytes = Buffer.from(text, "utf8");
  let end = maxBytes;
  // Back up to the start of a character so the cut never splits one.
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) {
    end -= 1;
  }
  return bytes.subarray(0, end).toString("utf8") + TRIMMED_SUFFIX;
}

/** The first QUEUE_MAX_ITEMS queued messages as the phone shows them. */
export function projectQueue(messages: readonly QueuedComposerMessage[]): QueuedMessage[] {
  return messages.slice(0, QUEUE_MAX_ITEMS).map((message) => {
    const { canSteer, canEdit } = phoneQueueFlags(message);
    return {
      id: message.id,
      text: trimJsonText(queuedPreview(message), QUEUE_TEXT_MAX_BYTES),
      ...(message.attachments.length > 0 ? { attachments: message.attachments.length } : {}),
      ...(canSteer ? { can_steer: true } : {}),
      ...(canEdit ? { can_edit: true } : {}),
      ...(message.mode === "steer" ? { steering: true } : {}),
    } as QueuedMessage;
  });
}

export function trimEntryText(text: string): string {
  return trimText(text, ENTRY_MAX_BYTES);
}

/** Cuts on a character boundary so the text's JSON string form (escapes included) fits `maxBytes`. */
function trimJsonText(text: string, maxBytes: number): string {
  let used = 0;
  let end = 0;
  for (const char of text) {
    used += Buffer.byteLength(JSON.stringify(char), "utf8") - 2;
    if (used > maxBytes) return text.slice(0, end) + TRIMMED_SUFFIX;
    end += char.length;
  }
  return text;
}

export function projectIntent(intent: IntentOfThread): PhoneIntent {
  return intent.kind === "empty"
    ? { kind: IntentKind.Empty, text: "" }
    : { kind: INTENT_KINDS[intent.kind], text: trimJsonText(intent.text, INTENT_MAX_BYTES) };
}

const BOARD_KINDS: Record<WorkflowNodeKind, BoardNodeKind> = {
  done: BoardNodeKind.Done,
  failed: BoardNodeKind.Failed,
  "needs-you": BoardNodeKind.NeedsYou,
  running: BoardNodeKind.Running,
  queued: BoardNodeKind.Queued,
  waiting: BoardNodeKind.Waiting,
  // An installed phone app cannot read an unknown kind, so the row label alone says it.
  skipped: BoardNodeKind.Waiting,
};

/** The open thread's board, or undefined when it runs no workflow or its board cannot fit. */
export function projectWorkflow(
  state: DesktopAppState,
  ref: SessionRef,
  listed: ReadonlySet<string>,
): PhoneBoard | undefined {
  const workflow = state.workflows.find(
    (entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId,
  );
  if (!workflow) return undefined;
  const model = workflowBoard(workflow, state.sessionExtensionUiBySession, state.leadDecisions);
  const leadOf = (lead: SessionRef | undefined) => {
    const key = lead ? sessionKey(lead) : undefined;
    return key !== undefined && listed.has(key) ? { lead: key } : {};
  };
  const build = (approvalBytes: number): PhoneBoard => ({
    parent_task: cutTitle(workflow.parentTask),
    total: model.counts.total,
    merged: model.counts.merged,
    needs_you: model.counts.needsYou,
    running: model.counts.running,
    failed: model.counts.failed,
    slots: model.slots,
    concurrency: model.concurrency,
    ...(model.attention.length > 0
      ? {
          attention: model.attention.map(({ node, kind }) => ({
            task_id: cutChars(node.taskId, LABEL_MAX_CHARS),
            title: cutTitle(node.title),
            kind: BOARD_KINDS[kind],
            ...leadOf(node.lead),
          })),
        }
      : {}),
    steps: model.steps.map((step) => ({
      name: cutTitle(step.name),
      ...(step.shared.length > 0
        ? { after: step.shared.map((id) => cutChars(id, LABEL_MAX_CHARS)) }
        : {}),
      rows: step.rows.map(({ node, state: status }) => ({
        task_id: cutChars(node.taskId, LABEL_MAX_CHARS),
        title: cutTitle(node.title),
        kind: BOARD_KINDS[status.kind],
        label: cutChars(status.label, LABEL_MAX_CHARS),
        ...(node.error ? { error: trimJsonText(node.error, BOARD_ERROR_MAX_BYTES) } : {}),
        ...leadOf(node.lead),
      })),
    })),
    ...(model.approvals.length > 0
      ? {
          approvals: model.approvals.map((approval) => ({
            thread: sessionKey(approval.lead),
            card: approval.requestId,
            title: cutTitle(approval.title.slice(DESIGN_APPROVAL_TITLE_PREFIX.length)),
            message: trimJsonText(approval.message, approvalBytes),
          })),
        }
      : {}),
  });
  let board = build(APPROVAL_MESSAGE_MAX_BYTES);
  if (jsonBytes(board) > WORKFLOW_MAX_BYTES) board = build(APPROVAL_MESSAGE_SHORT_BYTES);
  if (jsonBytes(board) > WORKFLOW_MAX_BYTES) {
    console.error("[phone] workflow board does not fit and is left out");
    return undefined;
  }
  return board;
}

/** The disk size of a heavy task, as the desktop's row shows it. */
function wireDiskSize(disk: string | undefined): Pick<ThreadSummary, "disk_size"> {
  return disk === undefined ? {} : { disk_size: disk };
}

function wirePause(session: SessionRecord): Pick<ThreadSummary, "pause" | "pause_action"> {
  const { pause, pauseAvailable } = session;
  if (!pause && !pauseAvailable) return {};
  const action = pauseAction(session);
  return {
    ...(pause
      ? {
          pause:
            pause.state === "pausing"
              ? ThreadPause.Pausing
              : pause.cause === "disk"
                ? ThreadPause.PausedDisk
                : ThreadPause.Paused,
        }
      : {}),
    ...(action ? { pause_action: PHONE_PAUSE_ACTION[action] } : {}),
  };
}

const PHONE_PAUSE_ACTION: Record<PauseActionName, PauseAction> = {
  pause: PauseAction.Pause,
  resume: PauseAction.Resume,
  resumeAnyway: PauseAction.ResumeAnyway,
};

function wireQuietMark(mark: SidebarQuietMark | undefined): { quiet_mark?: PhoneQuietMark } {
  if (!mark) return {};
  return {
    quiet_mark: {
      kind: mark.kind === "ci" ? QuietKind.Ci : QuietKind.Sleeping,
      ...(mark.source === "rolled-up" ? { rolled_up: true } : {}),
      ...(mark.wakeAt ? { wakes_at: mark.wakeAt } : {}),
    },
  };
}

function ownPill(entry: ThreadListEntry | undefined, id: string, label: string): TaskThread {
  const provider = entry?.session.config?.provider ?? entry?.session.modelProvider;
  return {
    id,
    label: cutTitle(label),
    status: entry ? THREAD_STATUS[entry.session.status] : ThreadStatus.Idle,
    needs_you: entry ? threadIndicator({ ...entry, children: undefined }) === "waiting" : false,
    ...wireQuietMark(entry ? quietMark({ ...entry, children: undefined }) : undefined),
    ...(provider ? { provider } : {}),
  };
}

const keyOfEntry = (entry: ThreadListEntry) =>
  sessionKey({ workspaceId: entry.workspaceId, sessionId: entry.session.id });

function workflowFields(
  state: DesktopAppState,
  entry: ThreadListEntry,
  entryByKey: ReadonlyMap<string, ThreadListEntry>,
): Pick<ThreadSummary, "workflow_thread" | "workflow_archived" | "workflow_threads"> {
  const key = keyOfEntry(entry);
  const readOnly = readOnlyEntryOf(state, {
    workspaceId: entry.workspaceId,
    sessionId: entry.session.id,
  });
  const workflowKey = readOnly?.kind === "workflow" ? sessionKey(readOnly.thread) : undefined;
  const threadPart: Pick<ThreadSummary, "workflow_thread" | "workflow_archived"> =
    workflowKey === undefined
      ? {}
      : entryByKey.has(workflowKey)
        ? { workflow_thread: workflowKey }
        : { workflow_archived: true };
  if (!entry.isWorkflow) return threadPart;
  const workflow = state.workflows.find(
    (candidate) =>
      sessionKey({ workspaceId: candidate.workspaceId, sessionId: candidate.sessionId }) === key,
  );
  if (!workflow) return threadPart;
  const pills = workflow.nodes
    .flatMap((node) => {
      const child = node.lead
        ? entryByKey.get(
            sessionKey({ workspaceId: node.lead.workspaceId, sessionId: node.lead.sessionId }),
          )
        : undefined;
      return child ? [{ child, node }] : [];
    })
    .sort((a, b) => compareWorkflowNodes(a.node, b.node))
    .map(({ child, node }): TaskThread => ({
      id: keyOfEntry(child),
      label: cutTitle(node.taskId),
      status: THREAD_STATUS[child.session.status],
      needs_you: threadIndicator(child) === "waiting",
      ...(runningSource(child) === "rolled-up" ? { rolled_up_running: true } : {}),
      ...wireQuietMark(quietMark(child)),
    }));
  return { ...threadPart, workflow_threads: [ownPill(entry, key, "Workflow"), ...pills] };
}

export function projectThreads(
  state: DesktopAppState,
): Pick<PhoneProjection, "projects" | "threads"> {
  const model = buildThreadSidebarModel(state);
  const threads: ThreadSummary[] = [];
  const allProjects = model.folders.map((folder): Project => {
    const icon = folder.iconUrl ? iconVersionFromUrl(folder.iconUrl) : undefined;
    const offersProcess = !lifecycleBlock({
      environment: "worktree",
      usesOpenSpec: folder.usesOpenSpec,
      runtime: getEffectiveModelRuntime(state, folder),
    });
    return {
      id: folder.id,
      name: cutTitle(folder.name),
      ...(folder.isGitRepository ? { offers_worktree: true } : {}),
      ...(offersProcess ? { offers_process: true } : {}),
      ...(icon ? { icon } : {}),
      ...(folder.kind === "primary" ? { offers_run: true } : {}),
      ...(linkedWorktreeOf(state, folder.id) ? { offers_remove_worktree: true } : {}),
    };
  });
  const folderIds = new Set(model.folders.map((folder) => folder.id));
  const owners = new Set(
    model.recencyOrder.flatMap((entry) => (folderIds.has(entry.folderId) ? [entry.folderId] : [])),
  );
  const picked = new Set<string>();
  let projectBytes = 2;
  let blocked = false;
  for (const wantOwners of [true, false]) {
    for (const project of allProjects) {
      if (blocked || owners.has(project.id) !== wantOwners) continue;
      const next = projectBytes + jsonBytes(project) + (picked.size > 0 ? 1 : 0);
      if (next > PROJECT_BUDGET_BYTES) {
        blocked = true;
        continue;
      }
      projectBytes = next;
      picked.add(project.id);
    }
  }
  const projects = allProjects.filter((project) => picked.has(project.id));
  const entryByKey = new Map(
    model.recencyOrder.map((entry) => [
      sessionKey({ workspaceId: entry.workspaceId, sessionId: entry.session.id }),
      entry,
    ]),
  );
  for (const start of state.threadStarts) {
    if (!picked.has(start.rootWorkspaceId)) continue;
    threads.push({
      id: start.id,
      project_id: start.rootWorkspaceId,
      title: threadStartTitle(start),
      status: start.status === "running" ? ThreadStatus.Running : ThreadStatus.Failed,
      needs_you: false,
    });
  }
  for (const entry of model.recencyOrder) {
    if (!folderIds.has(entry.folderId)) continue;
    const config = entry.session.config;
    const split = splitStageTitle(entry.session.title);
    const stage = shownStage(
      split.stage,
      entry.session.pullRequests,
      entry.mergeStatus !== undefined,
      entry.isWorkflow,
    );
    const ref = { workspaceId: entry.workspaceId, sessionId: entry.session.id };
    const lead = taskLeadOf(state, ref);
    const isLead = lead?.workspaceId === ref.workspaceId && lead.sessionId === ref.sessionId;
    const pills = isLead ? taskThreadsOf(state, ref) : undefined;
    const summary: ThreadSummary = {
      id: sessionKey({ workspaceId: entry.workspaceId, sessionId: entry.session.id }),
      project_id: entry.folderId,
      title: cutTitle(split.title),
      status: THREAD_STATUS[entry.session.status],
      ...(stage ? { stage: stage.toLowerCase() } : {}),
      ...(split.backlogTask ? { backlog_task: split.backlogTask } : {}),
      ...(config?.provider && config.modelId
        ? { model: `${config.provider}:${config.modelId}` }
        : {}),
      ...(config?.thinkingLevel ? { thinking_level: config.thinkingLevel } : {}),
      needs_you: threadIndicator(entry) === "waiting",
      ...(runningSource(entry) === "rolled-up" ? { rolled_up_running: true } : {}),
      ...wireQuietMark(quietMark(entry)),
      ...(lead && !isLead ? { task_lead: sessionKey(lead) } : {}),
      ...(pills && pills.length > 0
        ? {
            task_threads: pills.map((pill) => {
              const key = sessionKey(pill);
              return ownPill(entryByKey.get(key), key, pill.label);
            }),
          }
        : {}),
      ...workflowFields(state, entry, entryByKey),
      ...(entry.workflowProgress ? { workflow_progress: entry.workflowProgress } : {}),
      ...(entry.mergeStatus ? { merge_status: entry.mergeStatus } : {}),
      ...wireDiskSize(entry.session.taskProgress?.disk),
      ...wirePause(entry.session),
    };
    threads.push(summary);
  }
  return { projects, threads };
}

/** What a starting thread shows: the prompt, then one tool row per setup step. */
export function threadStartTranscript(start: ThreadStartRecord): TimelineTranscriptItem[] {
  const items: TimelineTranscriptItem[] = threadStartPrompts(start).map((text) => ({
    kind: "message",
    id: `${start.id}:prompt`,
    role: "user",
    text,
    createdAt: start.createdAt,
  }));
  for (const step of start.steps) {
    const label = THREAD_START_STEP_LABELS[step.id];
    items.push({
      kind: "tool",
      id: `${start.id}:${step.id}`,
      callId: `${start.id}:${step.id}`,
      toolName: "setup",
      status: step.state === "running" ? "running" : step.state === "done" ? "success" : "error",
      label:
        step.state === "failed" && start.error
          ? `${label} failed. ${summarizeFailure(start.error)}`
          : label,
      ...(step.state === "failed" && start.error ? { errorText: start.error } : {}),
      createdAt: step.startedAt,
    });
  }
  return items;
}

/** The first question card of the thread's view, as the window draws it. */
export function projectCards(state: DesktopAppState, ref: SessionRef): Card[] {
  const card = threadCards(state, ref).find((entry) => isQuestionDialog(entry.dialog));
  return card ? [phoneCard(card)] : [];
}

const MCP_ERROR_MAX_BYTES = 1000;

const MCP_WAIT_STATES = {
  "needs-sign-in": McpWaitState.NeedsSignIn,
  starting: McpWaitState.Starting,
  "sign-in-open": McpWaitState.SignInOpen,
  "on-mac": McpWaitState.OnMac,
  failed: McpWaitState.Failed,
  checking: McpWaitState.Checking,
} as const;

export function projectMcpWaits(state: DesktopAppState, ref: SessionRef): McpWait[] {
  return (state.mcpWaitsBySession[sessionKey(ref)] ?? []).map((wait) => ({
    id: wait.id,
    server: wait.server,
    state: MCP_WAIT_STATES[wait.state],
    ...(wait.error ? { error: trimJsonText(wait.error, MCP_ERROR_MAX_BYTES) } : {}),
    ...(wait.signIn ? { sign_in: { ...wait.signIn } } : {}),
  }));
}

type KeptEntry = {
  messageId?: string;
  kind: EntryKind;
  text: string;
  running: boolean;
  decision?: NonNullable<TranscriptEntry["decision"]>;
  question?: NonNullable<TranscriptEntry["question"]>;
  sections?: readonly QuestionSection[];
  images?: readonly string[];
  imageData?: readonly string[];
  tool?: NonNullable<TranscriptEntry["tool"]>;
  workedMs?: number;
};

function imageAttachments(attachments: SessionTranscriptMessage["attachments"]): {
  names: string[];
  data: string[];
} {
  const names: string[] = [];
  const data: string[] = [];
  (attachments ?? []).forEach((attachment, position) => {
    if (attachment.kind !== "image") return;
    names.push(cutChars(attachment.name ?? `Attachment ${position + 1}`, LABEL_MAX_CHARS));
    data.push(attachment.data);
  });
  return { names, data };
}

/** The first protocol version that has decision entries and decision settings. */
export const DECISIONS_SINCE_VERSION = 13;
export const MCP_WAITS_SINCE_VERSION = 17;

/** The first protocol version that has the message id of a transcript entry. */
const MESSAGE_ID_SINCE_VERSION = 16;

/** The first protocol version that can read a decision entry saved under the removed Sub-thread cards type. */
const SUBTHREAD_CARDS_SINCE_VERSION = 15;

const DECISION_TEXT_MAX_CHARS = 1000;

function decisionEntry(
  decision: NonNullable<Extract<TimelineTranscriptItem, { kind: "custom" }>["decision"]>,
): NonNullable<TranscriptEntry["decision"]> {
  const cut = (text: string) => cutChars(text, DECISION_TEXT_MAX_CHARS);
  return {
    decision_type: decision.type as DecisionType,
    label: cutChars(decision.label, LABEL_MAX_CHARS),
    decided_by: decision.decidedBy === "lead" ? DecidedBy.Lead : DecidedBy.WorkflowLead,
    ...(decision.subtask
      ? {
          subtask: cutChars(
            `${decision.subtask.taskId} ${decision.subtask.title}`,
            LABEL_MAX_CHARS,
          ),
        }
      : {}),
    what: cut(decision.what),
    why: cut(decision.why),
    cost: cut(decision.cost),
    impact: cut(decision.impact),
  };
}

function keepTranscript(
  full: readonly TranscriptMessage[],
  openIds: ReadonlySet<string>,
  running: boolean,
  version: number,
): KeptEntry[] {
  const transcript = full.filter((item): item is TimelineTranscriptItem => item.kind !== "pin");
  const markers = turnMarkerPositions(transcript, running);
  const kept: KeptEntry[] = [];
  let pending: number | undefined;
  const keep = (entry: KeptEntry) => {
    if (pending !== undefined) {
      entry.workedMs = pending;
      pending = undefined;
    }
    kept.push(entry);
  };
  transcript.forEach((item, position) => {
    const marker = markers.get(position);
    if (marker) pending = marker.durationMs;
    if (item.kind === "message") {
      if (item.role === "user") {
        const { names, data } = imageAttachments(item.attachments);
        keep({
          kind: EntryKind.User,
          text: item.text,
          running: false,
          ...(version >= MESSAGE_ID_SINCE_VERSION && item.messageId
            ? { messageId: item.messageId }
            : {}),
          ...(names.length > 0 ? { images: names, imageData: data } : {}),
        });
      } else if (item.role === "assistant") {
        keep({ kind: EntryKind.Assistant, text: item.text, running: false });
      }
    } else if (item.kind === "tool") {
      keep({
        kind: EntryKind.Tool,
        text: item.label || item.toolName,
        running: item.status === "running",
        tool: {
          name: item.toolName,
          failed: item.status === "error",
          ...("errorText" in item && item.errorText
            ? { error: Array.from(item.errorText).slice(0, ERROR_MAX_CHARS).join("") }
            : {}),
        },
      });
    } else if (item.kind === "custom" && item.decision) {
      if (version < DECISIONS_SINCE_VERSION) return;
      if (item.decision.type === "subthread_card" && version < SUBTHREAD_CARDS_SINCE_VERSION)
        return;
      const decision = decisionEntry(item.decision);
      keep({
        kind: EntryKind.Decision,
        text: decision.what,
        running: false,
        decision,
      });
    } else if (item.kind === "question") {
      const open = openIds.has(item.requestId);
      if (!open && !item.outcome) return;
      const content = questionContent(item);
      keep({
        kind: EntryKind.Question,
        text: content.heading,
        running: false,
        sections: content.sections,
        question: {
          id: item.requestId,
          ...(content.subtask ? { subtask: content.subtask } : {}),
          ...(content.from ? { from: content.from } : {}),
          ...(!open && item.outcome
            ? { outcome: cutChars(questionOutcomeLabel(item.outcome), LABEL_MAX_CHARS) }
            : {}),
          sections: content.sections.map((section) => cutChars(section.label, LABEL_MAX_CHARS)),
        },
      });
    }
  });
  return kept;
}

export function projectTranscript(
  transcript: readonly TranscriptMessage[],
  status: SessionStatus,
  openIds: ReadonlySet<string> = new Set(),
  version: number = DECISIONS_SINCE_VERSION,
): TranscriptEntry[] {
  const kept = keepTranscript(transcript, openIds, status === "running", version);
  return kept.map((entry, index) => ({
    index,
    kind: entry.kind,
    text: trimEntryText(entry.text),
    streaming:
      entry.kind === EntryKind.Tool
        ? entry.running
        : entry.kind === EntryKind.Assistant && status === "running" && index === kept.length - 1,
    ...(entry.messageId ? { message_id: entry.messageId } : {}),
    ...(entry.question ? { question: entry.question } : {}),
    ...(entry.images ? { images: [...entry.images] } : {}),
    ...(entry.tool ? { tool: entry.tool } : {}),
    ...(entry.workedMs !== undefined ? { worked_ms: Math.round(entry.workedMs) } : {}),
    ...(entry.decision ? { decision: entry.decision } : {}),
  }));
}

/** The sections of every question record `projectTranscript` lists, by request id. */
export function projectQuestionSections(
  transcript: readonly TranscriptMessage[],
  openIds: ReadonlySet<string>,
  version: number = DECISIONS_SINCE_VERSION,
): Map<string, readonly QuestionSection[]> {
  const sections = new Map<string, readonly QuestionSection[]>();
  for (const entry of keepTranscript(transcript, openIds, false, version)) {
    if (entry.question && entry.sections) sections.set(entry.question.id, entry.sections);
  }
  return sections;
}

/** The base64 data of the image attachments of every listed entry that has some, by entry index. */
export function projectAttachments(
  transcript: readonly TranscriptMessage[],
  openIds: ReadonlySet<string>,
  version: number = DECISIONS_SINCE_VERSION,
): Map<number, readonly string[]> {
  const attachments = new Map<number, readonly string[]>();
  keepTranscript(transcript, openIds, false, version).forEach((entry, index) => {
    if (entry.imageData) attachments.set(index, entry.imageData);
  });
  return attachments;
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

const hidden = (thread: ThreadSummary) => Boolean(thread.task_lead || thread.workflow_thread);
const urgent = (thread: ThreadSummary) =>
  thread.needs_you || thread.status === ThreadStatus.Running || Boolean(thread.rolled_up_running);
const rankOf = (thread: ThreadSummary) => (hidden(thread) ? 2 : urgent(thread) ? 0 : 1);

/** The snapshot, then changes on the same `seq` that carry the rows it left out. */
export function snapshotMessages(seq: number, projection: PhoneProjection): Message[] {
  const { projects, threads, transcript, cards, limits, intent, workflow } = projection;
  const queuedItems = projection.queue;
  const mcpWaits = projection.mcpWaits ?? [];
  const lanes = projection.mergeQueue ?? [];
  const owning = new Set(threads.map((thread) => thread.project_id));
  const snapshotProjects = projects.filter((project) => owning.has(project.id));
  const sizes = threads.map(jsonBytes);
  const ranked = threads
    .map((_, index) => index)
    .sort((a, b) => rankOf(threads[a]!) - rankOf(threads[b]!) || a - b);
  const taken = new Set<number>();
  let bytes = jsonBytes({ projects: snapshotProjects, threads: [] });
  for (const index of ranked) {
    const next = bytes + sizes[index]! + (taken.size > 0 ? 1 : 0);
    if (next > LIST_BUDGET_BYTES) break;
    bytes = next;
    taken.add(index);
  }
  const inSnapshot = threads.filter((_, index) => taken.has(index));
  const baseNoLanes = {
    seq,
    projects: snapshotProjects,
    threads: inSnapshot,
    ...(cards.length > 0 ? { cards: [...cards] } : {}),
    ...(mcpWaits.length > 0 ? { mcp_waits: [...mcpWaits] } : {}),
    ...(queuedItems.length > 0 ? { queue: [...queuedItems] } : {}),
    ...(limits.length > 0 ? { limits: [...limits] } : {}),
  };
  let baseWithout: typeof baseNoLanes & { merge_queue?: MergeLane[] } = {
    ...baseNoLanes,
    ...(lanes.length > 0 ? { merge_queue: [...lanes] } : {}),
  };
  const buildSnapshot = (
    base: typeof baseWithout & { intent?: PhoneIntent; workflow?: PhoneBoard },
  ): Message =>
    !transcript
      ? { type: "state_snapshot", content: base }
      : fitPage(
          transcript.entries,
          Math.max(0, transcript.entries.length - PAGE_SIZE),
          transcript.entries.length,
          (start, entries) => ({
            type: "state_snapshot",
            content: { ...base, transcript: { thread: transcript.thread, start, entries } },
          }),
        );
  const shell = (extra: Partial<StateChange>): Message => ({
    type: "state_change",
    content: { seq, base: seq, ...extra },
  });
  const extras = { ...(intent ? { intent } : {}), ...(workflow ? { workflow } : {}) };
  // The merge queue, an intent or a board that makes even the smallest snapshot too big follows in its own change.
  const followUps: Message[] = [];
  const followUp = (extra: Partial<StateChange>, what: string) => {
    const message = shell(extra);
    if (messageBytes(message) <= MAX_PLAINTEXT_BYTES) followUps.push(message);
    else console.error(`[phone] ${what} does not fit a message and is left out`);
  };
  if (
    lanes.length > 0 &&
    messageBytes(buildSnapshot({ ...baseWithout, ...extras })) > MAX_PLAINTEXT_BYTES
  ) {
    baseWithout = baseNoLanes;
    followUp({ merge_queue: [...lanes] }, "merge queue");
  }
  let snapshot = buildSnapshot({ ...baseWithout, ...extras });
  if ((intent || workflow) && messageBytes(snapshot) > MAX_PLAINTEXT_BYTES) {
    snapshot = buildSnapshot({ ...baseWithout, ...(intent ? { intent } : {}) });
    if (workflow && messageBytes(snapshot) <= MAX_PLAINTEXT_BYTES) {
      followUp({ workflow }, "workflow board");
    } else {
      snapshot = buildSnapshot(baseWithout);
      if (intent) followUp({ intent }, "intent");
      if (workflow) followUp({ workflow }, "workflow board");
    }
  }
  const rest = threads.flatMap((thread, index) => (taken.has(index) ? [] : [index]));
  const fullProjects = projects.length !== snapshotProjects.length;
  const phoneOrder = [...inSnapshot, ...rest.map((index) => threads[index]!)];
  const needsOrder = phoneOrder.some((thread, index) => thread.id !== threads[index]!.id);
  if (rest.length === 0 && !fullProjects && !needsOrder) return [snapshot, ...followUps];

  const messages: Message[] = [snapshot, ...followUps];
  if (fullProjects) messages.push(shell({ projects: [...projects] }));
  let queue = [...rest];
  const order = needsOrder ? threads.map((thread) => thread.id) : undefined;
  const orderMessage = order ? shell({ thread_order: order }) : undefined;
  const orderFits = orderMessage ? messageBytes(orderMessage) <= MAX_PLAINTEXT_BYTES : true;
  while (queue.length > 0) {
    const fixed = messageBytes(shell({ threads: [] }));
    let used = fixed;
    const batch: ThreadSummary[] = [];
    while (queue.length > 0) {
      const index = queue[0]!;
      const add = sizes[index]! + (batch.length > 0 ? 1 : 0);
      if (batch.length > 0 && used + add > MAX_PLAINTEXT_BYTES) break;
      used += add;
      batch.push(threads[index]!);
      queue = queue.slice(1);
    }
    const last = queue.length === 0;
    const extra: Partial<StateChange> = { threads: batch };
    if (last && order && orderFits) {
      const withOrder = shell({ ...extra, thread_order: order });
      if (messageBytes(withOrder) <= MAX_PLAINTEXT_BYTES) {
        messages.push(withOrder);
        return messages;
      }
    }
    messages.push(shell(extra));
  }
  if (orderMessage) messages.push(orderMessage);
  return messages;
}

/** The change as a message, or a snapshot with the same `seq` when the change is too large. */
export function changeMessage(
  seq: number,
  base: number,
  change: PhoneChange,
  projection: PhoneProjection,
): Message[] {
  const message: Message = { type: "state_change", content: { seq, base, ...change } };
  return messageBytes(message) <= MAX_PLAINTEXT_BYTES
    ? [message]
    : snapshotMessages(seq, projection);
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

/** The page of a section of an open question record starting at a byte offset, or nothing for a bad request. */
export function sectionMessage(
  projection: PhoneProjection | undefined,
  thread: string,
  question: string,
  section: number,
  offset: number,
): Message | undefined {
  const transcript = projection?.transcript;
  if (!transcript || transcript.thread !== thread) return undefined;
  if (!Number.isInteger(section) || !Number.isInteger(offset) || offset < 0) return undefined;
  const markdown = transcript.questions.get(question)?.[section]?.markdown;
  if (markdown === undefined) return undefined;
  const bytes = Buffer.from(markdown, "utf8");
  const isStart = (at: number) => at >= bytes.length || (bytes[at]! & 0xc0) !== 0x80;
  if (offset > bytes.length || !isStart(offset)) return undefined;
  const pageAt = (end: number): Message => ({
    type: "section_page",
    content: {
      thread,
      question,
      section,
      offset,
      total: bytes.length,
      text: bytes.subarray(offset, end).toString("utf8"),
    },
  });
  const snap = (end: number) => {
    let at = end;
    while (at > offset && !isStart(at)) at -= 1;
    return at;
  };
  const fits = (end: number) => messageBytes(pageAt(snap(end))) <= MAX_PLAINTEXT_BYTES;
  // The largest end whose text, cut back to a whole character, fits.
  let low = offset;
  let high = bytes.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  return pageAt(snap(low));
}
