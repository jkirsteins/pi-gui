import {
  ClientCore,
  eventView as coreEventView,
  initSync,
  imageShow as coreImageShow,
  isEventTool,
  mergeQueueStageBadge as coreMergeQueueStageBadge,
  namedImages as coreNamedImages,
  pickerView as corePickerView,
  shouldAdoptComposerSnapshot as coreShouldAdoptComposerSnapshot,
  threadCostRows as coreThreadCostRows,
  transcriptPatchTokens,
  usageCostText as coreUsageCostText,
  archiveAsks,
  canFork,
  canStop,
  runningText,
  changeOf,
  edit,
  nameChanges as coreNameChanges,
  pauseAction,
  pinnedOrder,
  question,
  rowButton,
  selectionAfterArchive,
  removal,
  selectionAfterArchiving,
  selectionAfterFamily,
  selectionAfterHeldArchive,
  threadMenu,
  buildThreadList,
  checkMilestones,
  compareByRecency,
  comparePinnedThreads,
  compareWorkflowNodes,
  earliestTime,
  flattenRows,
  folderActivity,
  isFinishedStage,
  isTaskWorkspace,
  leadCardsForUser,
  markFacts,
  milestoneName,
  nextMilestones,
  Plan,
  previewLength,
  previewOverflows,
  recencyBucket,
  resolveDecisions,
  rolledUpWorkers,
  shortcutOrder,
  threadMark,
  ThreadTree,
  workflowCounts,
  workflowProgressText,
} from "../../../crates/pi-client-wasm/pkg/pi_client_wasm.js";
import { bytes } from "../../../crates/pi-client-wasm/pkg/pi_client_wasm_bytes.js";
import type { SessionUsageSnapshot } from "@pi-gui/session-driver";
import type {
  ComposerDraftSyncSource,
  DesktopAppState,
  WorkspaceSessionTarget,
  SelectedTranscriptPatch,
  SelectedTranscriptRecord,
} from "./desktop-state";
import type { MergeQueueLaneView, MergeQueueMergedRecord, MergeQueuePlace } from "./merge-queue";
import type { TranscriptMessage } from "./timeline-types";

initSync({ module: bytes });

/** The images each block gets for the paths its `[node type, string]` pairs name. */
export function namedImages(
  blocks: readonly (readonly (readonly [string, string])[])[],
  embedded: string[],
): string[][] {
  return JSON.parse(
    coreNamedImages(JSON.stringify(blocks), JSON.stringify(embedded)),
  ) as string[][];
}

export function imageShow(
  src: string,
  failed: boolean,
  named: boolean,
): "image" | "missing" | "nothing" {
  return coreImageShow(src, failed, named) as "image" | "missing" | "nothing";
}

/** The thread and project action rules. */
export {
  archiveAsks,
  canFork,
  canStop,
  changeOf,
  edit,
  pauseAction,
  pinnedOrder,
  question,
  rowButton,
  runningText,
  selectionAfterArchive,
  removal,
  selectionAfterArchiving,
  selectionAfterFamily,
  selectionAfterHeldArchive,
  threadMenu,
};

export { isEventTool };

/** What the event box of a transcript item shows. */
export interface EventView {
  readonly kind: "thread" | "decision" | "system";
  readonly label: string;
  readonly preview: string;
  /** Why the call did not do its work. */
  readonly failure?: string;
  /** A tool call's main text, its other inputs and its result. */
  readonly text?: string;
  readonly inputs?: readonly { readonly name: string; readonly value: string }[];
  readonly result?: string;
}

export function eventView(item: object): EventView | null {
  return JSON.parse(coreEventView(JSON.stringify(item))) as EventView | null;
}

const utf16 = (text: string): Uint16Array =>
  Uint16Array.from({ length: text.length }, (_, index) => text.charCodeAt(index));

/** Whether a trimmed name is a change; JavaScript strings go to the core as UTF-16 code units. */
export function nameChanges(current: string, next: string): boolean {
  return coreNameChanges(utf16(current), utf16(next));
}

/** The thread list rules, which take and give numbers, places and JSON text. */
export {
  buildThreadList,
  checkMilestones,
  compareByRecency,
  comparePinnedThreads,
  compareWorkflowNodes,
  earliestTime,
  flattenRows,
  folderActivity,
  isFinishedStage,
  isTaskWorkspace,
  leadCardsForUser,
  markFacts,
  milestoneName,
  nextMilestones,
  Plan,
  previewLength,
  previewOverflows,
  recencyBucket,
  resolveDecisions,
  rolledUpWorkers,
  shortcutOrder,
  threadMark,
  ThreadTree,
  workflowCounts,
  workflowProgressText,
};

/** What the window's shell must do after a call into the core. It runs these and decides nothing. */
export interface StopTimer {
  readonly kind: "arm-stop-timer";
  readonly stop: number;
  readonly ms: number;
}

export type DesktopEffect =
  | { readonly kind: "arm-draft-timer"; readonly ms: number }
  | { readonly kind: "cancel-draft-timer" }
  | {
      readonly kind: "save-draft";
      readonly write: number;
      readonly draft: string;
      readonly workspaceId: string;
      readonly sessionId: string;
      readonly editedMessageId?: string;
    }
  | {
      readonly kind: "submit";
      readonly send: number;
      readonly text: string;
      readonly deliverAs?: "steer" | "followUp";
      readonly messageId: string;
      readonly editedMessageId?: string;
      readonly retry?: boolean;
    }
  | { readonly kind: "edit-failed"; readonly messageId: string; readonly draft: string }
  | { readonly kind: "release-send"; readonly send: number }
  | { readonly kind: "hide-attachments"; readonly ids: readonly string[] }
  | { readonly kind: "show-attachments" }
  | { readonly kind: "tick-card"; readonly card: string; readonly option: number }
  | {
      readonly kind: "return-draft";
      readonly workspaceId: string;
      readonly sessionId: string;
      readonly draft: string;
    }
  | { readonly kind: "error-on-row" }
  | { readonly kind: "undo-annotations" }
  | { readonly kind: "jump-to-latest" }
  | StopTimer;

/** A message that shows after the transcript. */
export interface MessageRow {
  readonly id: string;
  readonly text: string;
  readonly attachmentIds: readonly string[];
  /** The option a card answer picked. */
  readonly option: string | null;
  readonly status: readonly MessageSendStatus[];
}

/** The line under a message that is on its way, waits in the queue or was not sent. */
export interface MessageSendStatus {
  readonly state: "sending" | "queued" | "steering" | "failed";
  readonly label: string;
  readonly reasons: readonly string[];
  readonly actions: readonly {
    readonly kind: "retry" | "edit" | "edit-queued" | "steer" | "delete";
    readonly label: string;
  }[];
}

/** A card answer as the composer sends it. */
export interface CardAnswerInput {
  readonly card: string;
  /** The thread that raised the card. */
  readonly cardWorkspaceId: string;
  readonly cardSessionId: string;
  /** The thread whose composer the answer comes from. */
  readonly workspaceId: string;
  readonly sessionId: string;
  /** The place of the picked option on the card. */
  readonly option?: number;
  readonly optionLabel?: string;
  readonly text: string;
  readonly draft: string;
  readonly attachmentIds: readonly string[];
}

export interface CardAnswerBeginResult extends CoreResult {
  /** The message id of the answer's text. */
  readonly id: string;
}

/** What the jump-to-latest button shows. */
export type JumpButton = "hidden" | "latest" | "new-activity";

/** The answer to a call: the composer text to show when it changed, and the effects to run. */
export interface CoreResult {
  readonly show?: string;
  readonly effects: readonly DesktopEffect[];
}

export interface DraftSelectResult extends CoreResult {
  /** The composer now shows another thread, and took the host's draft for it. */
  readonly hydrated: boolean;
}

export interface SendBeginResult extends CoreResult {
  readonly send: number;
}

/** How an explicit draft flush goes on. */
export type DraftFlushStep =
  | { readonly state: "stale" }
  | {
      readonly state: "wait";
      readonly earlier: readonly number[];
      readonly effects: readonly DesktopEffect[];
    }
  | {
      readonly state: "write";
      readonly write: number;
      readonly draft: string;
      readonly effects: readonly DesktopEffect[];
    }
  | { readonly state: "done"; readonly effects: readonly DesktopEffect[] }
  | { readonly state: "again" };

/** The transcript record to show for the selected thread, and whether the window shows the loading state. */
export interface ShownTranscript {
  readonly record: SelectedTranscriptRecord | null;
  readonly loading: boolean;
}

export type TranscriptDecision = "apply" | "resend" | "ignore";

/** One count of the Merge queue summary that is not zero. */
export interface MergeQueueChip {
  readonly kind: "paused" | "merging" | "waiting" | "fixing";
  readonly count: number;
}

/** What the Merge queue row shows, as the core decides it. */
export interface MergeQueueRowView {
  readonly state: "open" | "closed";
  readonly summary: {
    /** The summary as words: the accessible name of the chips. */
    readonly text: string;
    readonly attention: boolean;
    /** The chips to draw, in order. */
    readonly chips: readonly MergeQueueChip[];
    /** The text to show in place of the chips; empty when there are chips. */
    readonly emptyText: string;
  };
  /** Indices of the lanes to show in full. */
  readonly shownLanes: readonly number[];
  /** Indices of the lanes whose errors show on the closed row. */
  readonly alertLanes: readonly number[];
  readonly mergedGroups: readonly {
    readonly rows: readonly {
      readonly index: number;
      readonly queuedFor: string;
      readonly kind: "open" | "gone";
    }[];
  }[];
}

/** The label and the queue mark of a thread row's stage badge. */
export interface StageBadgeView {
  readonly label: string;
  readonly mark?: { readonly text: string; readonly attention: boolean; readonly status: string };
}

const parse = <T>(text: string): T => JSON.parse(text) as T;

/** The window's side of the core: typed calls over the WebAssembly class. */
class WindowCore {
  private readonly core = new ClientCore();
  private readonly mergeQueueListeners = new Set<() => void>();

  constructor() {
    this.core.mergeQueueTick(Date.now());
  }

  readonly subscribeMergeQueueRow = (listener: () => void): (() => void) => {
    this.mergeQueueListeners.add(listener);
    return () => {
      this.mergeQueueListeners.delete(listener);
    };
  };

  readonly mergeQueueRevision = (): number => this.core.mergeQueueRevision();

  mergeQueueToggle(): void {
    this.core.mergeQueueToggle();
    this.mergeQueueListeners.forEach((listener) => listener());
  }

  mergeQueueTick(nowMs: number): void {
    this.core.mergeQueueTick(nowMs);
    this.mergeQueueListeners.forEach((listener) => listener());
  }

  mergeQueueRowView(
    lanes: readonly MergeQueueLaneView[],
    merged: readonly MergeQueueMergedRecord[],
    listed: ReadonlySet<string>,
  ): MergeQueueRowView {
    return parse(
      this.core.mergeQueueView(
        JSON.stringify({
          lanes: lanes.map((lane) => ({
            activity: lane.activity,
            entries: lane.entries.map((entry) => ({ head: entry.head, step: entry.step })),
          })),
          merged: merged.map((record) => ({
            joinedMs: Date.parse(record.joinedAt),
            mergedMs: Date.parse(record.mergedAt),
            listed: listed.has(`${record.workspaceId}:${record.sessionId}`),
          })),
        }),
      ),
    );
  }

  transcriptPayload(isPatch: boolean, receivedPushed: boolean, fits: boolean): TranscriptDecision {
    return parse<{ kind: TranscriptDecision }>(
      this.core.transcriptPayload(isPatch, receivedPushed, fits),
    ).kind;
  }

  draftSelect(
    workspaceId: string | undefined,
    sessionId: string | undefined,
    hostDraft: string,
    hostNonce: number,
    source: ComposerDraftSyncSource | undefined,
  ): DraftSelectResult {
    return parse(this.core.draftSelect(workspaceId, sessionId, hostDraft, hostNonce, source));
  }

  rememberTranscript(record: SelectedTranscriptRecord | null): void {
    this.core.rememberTranscript(record?.workspaceId, record?.sessionId, record);
  }

  shownTranscript(
    workspaceId: string | undefined,
    sessionId: string | undefined,
    held: SelectedTranscriptRecord | null,
  ): ShownTranscript {
    const shown = this.core.shownTranscript(
      workspaceId,
      sessionId,
      held?.workspaceId,
      held?.sessionId,
      held,
    );
    const result = {
      record: shown.record as SelectedTranscriptRecord | null,
      loading: shown.loading,
    };
    shown.free();
    return result;
  }

  /** Main answered the click on `target`: resolves text typed during an open the window left. */
  draftOpenAnswered(target: WorkspaceSessionTarget, state: DesktopAppState): void {
    this.core.draftOpenAnswered(
      target.workspaceId,
      target.sessionId,
      state.selectedWorkspaceId,
      state.selectedSessionId,
      state.composerDraft,
    );
  }

  /** Call before the draft of the same state: the core follows which queued message it edits. */
  draftQueuedEdit(thread: WorkspaceSessionTarget | null, state: DesktopAppState): void {
    this.core.draftQueuedEdit(
      JSON.stringify({
        thread,
        editing: state.editingQueuedMessageId,
        overtaken: state.overtakenQueuedEdit,
      }),
    );
  }

  draftHostSnapshot(
    hostDraft: string,
    nonce: number,
    source: ComposerDraftSyncSource | undefined,
  ): CoreResult {
    return parse(this.core.draftHostSnapshot(hostDraft, nonce, source));
  }

  draftEdit(text: string): CoreResult {
    // The core's UTF-8 text cannot hold half an emoji, so the composer keeps the text as typed.
    return { ...parse<CoreResult>(this.core.draftEdit(text)), show: text };
  }

  draftTimerFired(): CoreResult {
    return parse(this.core.draftTimerFired());
  }

  /** A draft save ended; `state` is main's answer, undefined when the save failed. */
  draftSaveDone(write: number, state: DesktopAppState | undefined): void {
    this.core.draftSaveDone(
      write,
      state?.composerDraft,
      state?.selectedWorkspaceId,
      state?.selectedSessionId,
    );
  }

  draftFlush(): CoreResult {
    return parse(this.core.draftFlush());
  }

  draftClearForSubmit(): CoreResult {
    return parse(this.core.draftClearForSubmit());
  }

  draftExplicitFlushStart(workspaceId: string, sessionId: string): DraftFlushStep {
    return parse(this.core.draftExplicitFlushStart(workspaceId, sessionId));
  }

  draftExplicitFlushWrite(workspaceId: string, sessionId: string): DraftFlushStep {
    return parse(this.core.draftExplicitFlushWrite(workspaceId, sessionId));
  }

  draftExplicitFlushDone(write: number, failed: boolean): DraftFlushStep {
    return parse(this.core.draftExplicitFlushDone(write, failed));
  }

  /** The thread a composer action may target, or null while a selection waits for main. */
  actionTarget(
    workspaceId: string | undefined,
    sessionId: string | undefined,
  ): WorkspaceSessionTarget | null {
    return parse(this.core.actionTarget(workspaceId, sessionId));
  }

  draftEditCount(): number {
    return this.core.draftEditCount();
  }

  draftEditPending(): boolean {
    return this.core.draftEditPending();
  }

  draftText(): string {
    return this.core.draftText();
  }

  sendBegin(
    workspaceId: string,
    sessionId: string,
    previousDraft: string,
    text: string,
    attachmentIds: readonly string[],
    startedRunning: boolean,
    deliverAs: "steer" | "followUp" | undefined,
    command: boolean,
  ): SendBeginResult {
    return parse(
      this.core.sendBegin(
        workspaceId,
        sessionId,
        previousDraft,
        text,
        [...attachmentIds],
        startedRunning,
        deliverAs,
        command,
        crypto.getRandomValues(new Uint8Array(16)),
      ),
    );
  }

  sendSettled(
    send: number,
    stateDraft: string | undefined,
    sendError: string | undefined,
    text: string,
    annotated: boolean,
    failedIds: string[] | undefined,
    rejected: string | undefined,
  ): CoreResult {
    return parse(
      this.core.sendSettled(send, stateDraft, sendError, text, annotated, failedIds, rejected),
    );
  }

  /** `host` is the JSON of what the host shows of the thread's messages. */
  messageRows(
    workspaceId: string | undefined,
    sessionId: string | undefined,
    host: string,
  ): readonly MessageRow[] {
    return parse(this.core.messageRows(workspaceId, sessionId, host));
  }

  /** Throws when the message cannot be sent now. */
  retryFailed(
    workspaceId: string,
    sessionId: string,
    messageId: string,
    host: string,
    startedRunning: boolean,
  ): SendBeginResult {
    return parse(this.core.retryFailed(workspaceId, sessionId, messageId, host, startedRunning));
  }

  editFailed(workspaceId: string, sessionId: string, messageId: string, host: string): CoreResult {
    return parse(this.core.editFailed(workspaceId, sessionId, messageId, host));
  }

  /** The id of the change to settle; undefined when it must not be sent. */
  queueChangeBegin(
    workspaceId: string,
    sessionId: string,
    messageId: string,
    remove: boolean,
  ): string | undefined {
    return this.core.queueChangeBegin(workspaceId, sessionId, messageId, remove);
  }

  /** False when `error` is for the line under the composer. */
  queueChangeSettled(request: string, error: string | undefined): boolean {
    return this.core.queueChangeSettled(request, error);
  }

  queuedEditBegin(workspaceId: string, sessionId: string, messageId: string): CoreResult {
    return parse(this.core.queuedEditBegin(workspaceId, sessionId, messageId));
  }

  queuedEditSettled(
    workspaceId: string,
    sessionId: string,
    messageId: string,
    error: string | undefined,
  ): CoreResult {
    return parse(this.core.queuedEditSettled(workspaceId, sessionId, messageId, error));
  }

  /** The queued message the edit bar is for; `host` is the one main holds open. */
  editingMessage(
    workspaceId: string,
    sessionId: string,
    host: string | undefined,
  ): string | undefined {
    return this.core.editingMessage(workspaceId, sessionId, host);
  }

  cardAnswered(workspaceId: string, sessionId: string, card: string): boolean {
    return this.core.cardAnswered(workspaceId, sessionId, card);
  }

  cardAnswerPending(workspaceId: string, sessionId: string): boolean {
    return this.core.cardAnswerPending(workspaceId, sessionId);
  }

  /** Null while the card has an answer. */
  cardAnswerBegin(answer: CardAnswerInput): CardAnswerBeginResult | null {
    return parse(
      this.core.cardAnswerBegin(JSON.stringify(answer), crypto.getRandomValues(new Uint8Array(16))),
    );
  }

  cardAnswerSettled(
    id: string,
    error: string | undefined,
    cardOpen: boolean,
    failedIds: string[] | undefined,
  ): CoreResult {
    return parse(this.core.cardAnswerSettled(id, error, cardOpen, failedIds));
  }

  attachmentAddBegin(workspaceId: string, sessionId: string, ids: readonly string[]): void {
    this.core.attachmentAddBegin(workspaceId, sessionId, [...ids]);
  }

  attachmentAddSettled(ids: readonly string[]): void {
    this.core.attachmentAddSettled([...ids]);
  }

  /** The ids of the files on their way that main's `listed` ones do not have. */
  attachmentsAdding(
    workspaceId: string,
    sessionId: string,
    listed: readonly string[],
  ): readonly string[] {
    return this.core.attachmentsAdding(workspaceId, sessionId, [...listed]);
  }

  /** `id`, or nothing for a later click of a double click. */
  clicked(id: string, clicks: number): string[] {
    return this.core.clicked(id, clicks);
  }

  attachmentRemoveBegin(attachmentId: string): void {
    this.core.attachmentRemoveBegin(attachmentId);
  }

  attachmentRemoveSettled(attachmentId: string): void {
    this.core.attachmentRemoveSettled(attachmentId);
  }

  viewportButton(
    thread: string,
    following: boolean,
    remaining: number,
    content: string,
  ): JumpButton {
    return this.core.viewportButton(thread, following, remaining, content) as JumpButton;
  }

  /** The id of the stop to send; undefined when it must not be sent. */
  stopBegin(
    workspaceId: string,
    sessionId: string,
    running: boolean,
    led: boolean,
  ): number | undefined {
    return this.core.stopBegin(workspaceId, sessionId, running, led);
  }

  stopSettled(stop: number, ok: boolean): { readonly effects: readonly StopTimer[] } {
    return parse(this.core.stopSettled(stop, ok));
  }

  stopExpired(stop: number): void {
    this.core.stopExpired(stop);
  }

  stopping(
    workspaceId: string | undefined,
    sessionId: string | undefined,
    running: boolean,
  ): boolean {
    return this.core.stopping(workspaceId, sessionId, running);
  }

  releaseWatch(): readonly { readonly workspaceId: string; readonly sessionId: string }[] {
    return parse(this.core.releaseWatch());
  }

  threadStatus(workspaceId: string, sessionId: string, status: string | undefined): CoreResult {
    return parse(this.core.threadStatus(workspaceId, sessionId, status));
  }

  hiddenAttachmentIds(): readonly string[] {
    return this.core.hiddenAttachmentIds();
  }

  /** True when an error of the window went away. */
  composerSelect(): boolean {
    return this.core.composerSelect();
  }

  composerError(workspaceId: string, sessionId: string): string | undefined {
    return this.core.composerError(workspaceId, sessionId) ?? undefined;
  }

  showComposerError(workspaceId: string, sessionId: string, message: string): void {
    this.core.showComposerError(workspaceId, sessionId, message);
  }

  valueStart(key: string, id: number, value: unknown): void {
    this.core.valueStart(key, id, value);
  }

  valueSettle(key: string, id: number, ok: boolean, readBack: boolean): void {
    this.core.valueSettle(key, id, ok, readBack);
  }

  valueReadBacks(): number {
    return this.core.valueReadBacks();
  }

  valueConfirmAll(): void {
    this.core.valueConfirmAll();
  }

  valueShown<T>(key: string, live: T): T {
    return this.core.valueShown(key, live) as T;
  }

  /** True when there was an error to clear. */
  clearComposerError(workspaceId: string, sessionId: string): boolean {
    return this.core.clearComposerError(workspaceId, sessionId);
  }
}

/** The one client core of this window. */
export const windowCore = new WindowCore();

/** The label and queue mark of a thread row's stage badge. */
export function stageBadgeView(
  stage: string,
  status: string | undefined,
  place: MergeQueuePlace | undefined,
): StageBadgeView {
  return parse(coreMergeQueueStageBadge(JSON.stringify({ stage, status, place })));
}

export interface PickerFacts {
  readonly modelLabel: string | undefined;
  readonly thinkingLevel: string | undefined;
  readonly modelIsDefault: boolean;
  readonly asksForModel: boolean;
  readonly thinkingIsDefault: boolean;
  readonly showDefaultValue: boolean;
  readonly hasModels: boolean;
  readonly shownModels: boolean;
  readonly filtering: boolean;
  readonly showEmptyControl: boolean;
  readonly unselectedLabel: string;
  readonly emptyLabel: string;
  readonly emptyTitle: string;
}

export interface PickerState {
  readonly badge: string;
  readonly isDefault: boolean;
  readonly defaultValue: string | null;
}

export interface PickerView {
  readonly model: PickerState | null;
  readonly thinking: PickerState | null;
  readonly defaultModelLine: boolean;
  readonly emptyHeading: string | null;
  readonly noMatch: boolean;
}

/** What the model and effort pickers show, including their Default lines. */
export function pickerView(facts: PickerFacts): PickerView {
  return parse(corePickerView(JSON.stringify(facts)));
}

/** Applies a patch to the record held, keeping every row object it does not replace. Undefined when it does not fit. */
export function applyTranscriptPatch(
  record: SelectedTranscriptRecord | null,
  patch: SelectedTranscriptPatch,
): SelectedTranscriptRecord | undefined {
  const tokens = transcriptPatchTokens(
    record ? `${record.workspaceId}:${record.sessionId}` : undefined,
    `${patch.workspaceId}:${patch.sessionId}`,
    record?.transcript.length ?? 0,
    patch.baseLength,
    patch.start,
    patch.deleteCount,
    patch.rows.length,
  );
  if (!tokens || !record) {
    return undefined;
  }
  const held = record.transcript.length;
  return {
    ...record,
    transcript: Array.from(
      tokens,
      (token) =>
        (token < held ? record.transcript[token] : patch.rows[token - held]) as TranscriptMessage,
    ),
  };
}

/** Persist/state/command restore saved or submitted text. They must not overwrite a newer local edit. */
export function shouldAdoptComposerSnapshot(
  source: ComposerDraftSyncSource | undefined,
  localEditPending: boolean,
): boolean {
  return coreShouldAdoptComposerSnapshot(source, localEditPending);
}

/** One row of the thread's usage card. */
export interface CostRow {
  readonly label: string;
  readonly value: string;
}

const dollars = (usage: SessionUsageSnapshot): string => `$${usage.totals.cost.toFixed(2)}`;

/** The thread's cost text; it follows the billing type. */
export function usageCostText(usage: SessionUsageSnapshot): string {
  return coreUsageCostText(usage.billing, usage.subscription, dollars(usage));
}

/** The usage card rows after the token rows. */
export function threadCostRows(usage: SessionUsageSnapshot): readonly CostRow[] {
  return parse(coreThreadCostRows(usage.billing, usage.subscription, dollars(usage)));
}
