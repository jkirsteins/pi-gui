import {
  type ClipboardEvent,
  type ComponentProps,
  isValidElement,
  type Dispatch,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  composerAddAttachmentsKey,
  composerPickAttachmentsKey,
  composerRemoveAttachmentKey,
  composerAuthKey,
  composerSendKey,
  composerStopKey,
  mentionExtensionKey,
  sessionModelKey,
  sessionThinkingKey,
  threadComposerScope,
} from "../../app/actions/action-keys";
import { ActionErrorAlert, ActionPendingIndicator } from "../../app/actions/action-feedback";
import { useActionStatuses, usePendingKeys } from "../../app/actions/use-desktop-actions";
import { useRenderSection } from "../../lib/lag-probe";
import { useRenderCount } from "../../lib/render-counts";
import type { McpOpenCard } from "./hooks/use-mcp-open-card";
import { useTranslation } from "../../i18n";
import type { ExtensionFlagValues, SessionUsageSnapshot } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type {
  ComposerAttachment,
  QueuedComposerMessage,
  SessionExtensionNoticeRecord,
  SessionRecord,
} from "../../../contracts/desktop-state";
import type { MentionOption } from "./hooks/use-mention-menu";
import { ArrowUpIcon, PlusIcon, StopSquareIcon } from "../../ui/icons";
import type {
  ComposerSlashCommand,
  ComposerSlashCommandSection,
  ComposerSlashOption,
  ComposerSlashOptionEmptyState,
} from "./composer-commands";
import { ComposerSurface } from "./composer-surface";
import { AnnotationChip } from "./annotations/annotation-chip";
import type { TranscriptAnnotations } from "./annotations/use-transcript-annotations";
import { ModelOnboardingNoticeBanner } from "../settings/model-onboarding-notice";
import type {
  ModelOnboardingState,
  ModelOnboardingSettingsSection,
} from "../settings/model-onboarding";
import { ContextMeter } from "./context-meter";
import { ModelSelector } from "./model-selector";
import { TaskPills, type TaskPillsProps } from "./task-pills";
import type { ReadOnlyEntry, TaskThread } from "../../../contracts/task-threads";
import { ExtensionNotices } from "../extensions/extension-notices";
import { PendingQuestionCardAnswerOnPick } from "../extensions/question-card";
import { McpComposerBlockedNotice } from "./mcp-card";
import { ExtensionFlagsBadge } from "../threads/extension-flags-selector";
import type { ExtensionDockModel } from "../extensions/extension-session-ui";

interface ComposerPanelProps {
  readonly preparingTaskDraft?: boolean;
  readonly workspaceId: string;
  readonly loadingThread?: boolean;
  readonly selectedSession: SessionRecord;
  readonly lastError?: string;
  readonly runtime?: RuntimeSnapshot;
  readonly usage?: SessionUsageSnapshot;
  /** Flag values this thread's pi session started with. */
  readonly extensionFlags?: ExtensionFlagValues;
  /** The thread's MCP card has an open row, so a message cannot be sent yet. */
  readonly mcp?: McpOpenCard;
  readonly activeSlashCommand?: ComposerSlashCommand;
  readonly activeSlashCommandMeta?: string;
  readonly composerDraft: string;
  readonly setComposerDraft: Dispatch<SetStateAction<string>>;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  readonly attachments: readonly ComposerAttachment[];
  readonly queuedMessages: readonly QueuedComposerMessage[];
  readonly editingQueuedMessageId?: string;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
  readonly slashSections: readonly ComposerSlashCommandSection[];
  readonly slashOptions: readonly ComposerSlashOption[];
  readonly selectedSlashCommand?: ComposerSlashCommand;
  readonly selectedSlashOption?: ComposerSlashOption;
  readonly showSlashMenu: boolean;
  readonly showSlashOptionMenu: boolean;
  readonly slashOptionEmptyState?: ComposerSlashOptionEmptyState;
  readonly slashOptionsDisabled?: boolean;
  readonly onClearSlashCommand: () => void;
  readonly onComposerKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onComposerPaste: (event: ClipboardEvent<HTMLDivElement>) => void;
  readonly onComposerDrop: (event: DragEvent<HTMLDivElement>) => void;
  readonly onPickAttachments: () => void;
  readonly onRemoveAttachment: (attachmentId: string) => void;
  readonly onEditQueuedMessage: (messageId: string) => void;
  readonly onCancelQueuedEdit: () => void;
  readonly onRemoveQueuedMessage: (messageId: string) => void;
  readonly onSteerQueuedMessage: (messageId: string) => void;
  readonly onSelectSlashCommand: (command: ComposerSlashCommand) => void;
  readonly onSelectSlashOption: (option: ComposerSlashOption) => void;
  readonly onSetModel: (provider: string, modelId: string) => void;
  readonly onSetThinking: (level: string) => void;
  readonly modelOnboarding: ModelOnboardingState;
  readonly onOpenModelSettings: (section: ModelOnboardingSettingsSection) => void;
  readonly onSubmit: () => void;
  readonly onStop: () => void;
  readonly showMentionMenu: boolean;
  readonly mentionOptions: readonly MentionOption[];
  readonly selectedMentionIndex: number;
  readonly onSelectMention: (option: MentionOption) => void;
  readonly onEnableMentionExtension: (
    option: Extract<MentionOption, { kind: "extension" }>,
  ) => void;
  readonly pinnedCards?: ReactNode;
  /** An open question for this thread, drawn inside the message box. */
  readonly questionCard?: ReactNode;
  /** Set while a question card is open: its tick and the key of its pending answer. */
  readonly questionAnswer?: { readonly ticked: boolean; readonly actionKey: string };
  /** The key of the answer this box last sent to a card; it keeps the box busy after the card is gone. */
  readonly answerKey?: string;
  readonly extensionDock?: ExtensionDockModel;
  readonly extensionDockExpanded: boolean;
  readonly onToggleExtensionDock: () => void;
  readonly onDismissExtensionDock: () => void;
  readonly extensionNotices?: readonly SessionExtensionNoticeRecord[];
  readonly annotations: TranscriptAnnotations;
  /** Set in a task thread: the pill row, with the lead first. */
  readonly taskThreads?: readonly TaskThread[];
  /** Set when the thread is read-only: the thread to chat with instead. */
  readonly readOnlyEntry?: ReadOnlyEntry;
  /** The thread's worktree was removed after its owner was archived. */
  readonly worktreeRemoved?: boolean;
  readonly taskIndicators?: TaskPillsProps["indicators"];
  readonly taskMarks?: TaskPillsProps["marks"];
  readonly onSelectThread?: TaskPillsProps["onSelect"];
}

const WORKFLOW_READ_ONLY_NOTICE =
  "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.";

export function ComposerPanel({
  preparingTaskDraft = false,
  workspaceId,
  loadingThread = false,
  selectedSession,
  lastError,
  runtime,
  usage,
  extensionFlags,
  activeSlashCommand,
  activeSlashCommandMeta,
  composerDraft,
  setComposerDraft,
  composerRef,
  attachments,
  queuedMessages,
  editingQueuedMessageId,
  mcp,
  provider,
  modelId,
  thinkingLevel,
  slashSections,
  slashOptions,
  selectedSlashCommand,
  selectedSlashOption,
  showSlashMenu,
  showSlashOptionMenu,
  slashOptionEmptyState,
  slashOptionsDisabled,
  onClearSlashCommand,
  onComposerKeyDown,
  onComposerPaste,
  onComposerDrop,
  onPickAttachments,
  onRemoveAttachment,
  onEditQueuedMessage,
  onCancelQueuedEdit,
  onRemoveQueuedMessage,
  onSteerQueuedMessage,
  onSelectSlashCommand,
  onSelectSlashOption,
  onSetModel,
  onSetThinking,
  modelOnboarding,
  onOpenModelSettings,
  onSubmit,
  onStop,
  showMentionMenu,
  mentionOptions,
  selectedMentionIndex,
  onSelectMention,
  onEnableMentionExtension,
  pinnedCards,
  questionCard,
  questionAnswer,
  answerKey,
  extensionDock,
  extensionDockExpanded,
  onToggleExtensionDock,
  onDismissExtensionDock,
  extensionNotices,
  annotations,
  taskThreads,
  readOnlyEntry,
  worktreeRemoved = false,
  taskIndicators,
  taskMarks,
  onSelectThread,
}: ComposerPanelProps) {
  useRenderSection("render:composer");
  useRenderCount("composer");
  const { t } = useTranslation();
  const namesWhere = (needsSignIn: boolean) =>
    (mcp?.openRows ?? [])
      .filter((row) => (row.state === "needs-auth" || row.state === "signing-in") === needsSignIn)
      .map((row) => row.name)
      .join(", ");
  const signInNames = namesWhere(true);
  const failedNames = namesWhere(false);
  const blockedTooltip = [
    signInNames && t("mcpCard.blockedTooltipSignIn", { names: signInNames }),
    failedNames && t("mcpCard.blockedTooltipFailed", { names: failedNames }),
  ]
    .filter(Boolean)
    .join(" ");
  const hasComposerInput =
    composerDraft.trim().length > 0 || attachments.length > 0 || annotations.list.length > 0;
  const hasSendInput = questionAnswer
    ? questionAnswer.ticked || hasComposerInput
    : hasComposerInput;
  const primaryActionIsStop = selectedSession.status === "running" && !hasSendInput;

  const sendKey = composerSendKey(workspaceId, selectedSession.id);
  const stopKey = composerStopKey(workspaceId, selectedSession.id);
  const pickKey = composerPickAttachmentsKey(workspaceId, selectedSession.id);
  const addKey = composerAddAttachmentsKey(workspaceId, selectedSession.id);
  const removeKeys = attachments.map((attachment) =>
    composerRemoveAttachmentKey(workspaceId, selectedSession.id, attachment.id),
  );
  const pendingKeys = usePendingKeys([
    sendKey,
    stopKey,
    pickKey,
    addKey,
    ...(questionAnswer ? [questionAnswer.actionKey] : []),
    ...(answerKey ? [answerKey] : []),
  ]);
  const sendStopStatuses = useActionStatuses([sendKey, stopKey]);
  const attachStatuses = useActionStatuses([pickKey, addKey]);
  const modelKey = sessionModelKey(workspaceId, selectedSession.id);
  const thinkingKey = sessionThinkingKey(workspaceId, selectedSession.id);
  const composerScope = threadComposerScope(workspaceId, selectedSession.id);
  const authKey = composerAuthKey(composerScope);
  const mentionKey = mentionExtensionKey(composerScope);
  const pickerStatuses = useActionStatuses([modelKey, thinkingKey, authKey, mentionKey]);
  const pickerPending = usePendingKeys([modelKey, thinkingKey]);
  const actionErrorStatuses = useActionStatuses([
    sendKey,
    stopKey,
    pickKey,
    addKey,
    ...removeKeys,
    modelKey,
    thinkingKey,
    authKey,
    mentionKey,
    ...(answerKey && answerKey !== questionAnswer?.actionKey ? [answerKey] : []),
  ]);
  const cardPending =
    (questionAnswer ? pendingKeys.has(questionAnswer.actionKey) : false) ||
    (answerKey ? pendingKeys.has(answerKey) : false);
  const sendPending = pendingKeys.has(sendKey);
  const stopPending = pendingKeys.has(stopKey);
  const attachBusy = pendingKeys.has(pickKey) || pendingKeys.has(addKey);

  const readOnly = worktreeRemoved || readOnlyEntry !== undefined;

  return (
    <footer className="composer" aria-busy={preparingTaskDraft || loadingThread}>
      <div
        className="conversation conversation--composer"
        inert={preparingTaskDraft || loadingThread}
      >
        {taskThreads && onSelectThread ? (
          <TaskPills
            threads={taskThreads}
            selected={{ workspaceId, sessionId: selectedSession.id }}
            indicators={taskIndicators ?? new Map()}
            marks={taskMarks ?? new Map()}
            onSelect={onSelectThread}
          />
        ) : null}
        <ExtensionNotices notices={extensionNotices} />
        {readOnly && questionAnswer && isValidElement(questionCard) ? (
          <div className="composer__surface composer__surface--question">
            <PendingQuestionCardAnswerOnPick
              {...(questionCard.props as ComponentProps<typeof PendingQuestionCardAnswerOnPick>)}
            />
          </div>
        ) : null}
        {readOnly ? (
          <div className="composer__read-only" data-testid="composer-read-only">
            <p className="composer__read-only-notice">
              {worktreeRemoved
                ? "This thread's worktree was removed. The thread is read-only."
                : readOnlyEntry?.kind === "workflow"
                  ? WORKFLOW_READ_ONLY_NOTICE
                  : "Subagents are read-only. The Lead Agent coordinates with them as necessary."}
            </p>
            <div className="composer__footer-row">
              <div className="composer__config">
                <ModelSelector
                  runtime={runtime}
                  provider={provider}
                  modelId={modelId}
                  thinkingLevel={thinkingLevel}
                  disabled
                  modelBusy={false}
                  thinkingBusy={false}
                  unselectedModelLabel={modelOnboarding.unselectedModelLabel}
                  emptyModelTitle={modelOnboarding.emptyModelTitle}
                  onSetModel={onSetModel}
                  onSetThinking={onSetThinking}
                />
                <ContextMeter usage={usage} />
              </div>
              {worktreeRemoved || !readOnlyEntry ? null : (
                <button
                  type="button"
                  className="button"
                  onClick={() => onSelectThread?.(readOnlyEntry.thread)}
                >
                  {readOnlyEntry.kind === "workflow" ? "Chat with Workflow" : "Chat with Lead"}
                </button>
              )}
            </div>
          </div>
        ) : (
          <ComposerSurface
            questionCard={questionAnswer ? questionCard : undefined}
            lastError={lastError}
            activeSlashCommand={activeSlashCommand}
            activeSlashCommandMeta={activeSlashCommandMeta}
            topNotice={
              <ModelOnboardingNoticeBanner
                notice={modelOnboarding.notice}
                onOpenSettings={onOpenModelSettings}
              />
            }
            composerDraft={composerDraft}
            setComposerDraft={setComposerDraft}
            composerRef={composerRef}
            attachments={attachments}
            queuedMessages={queuedMessages}
            editingQueuedMessageId={editingQueuedMessageId}
            slashSections={slashSections}
            slashOptions={slashOptions}
            selectedSlashCommand={selectedSlashCommand}
            selectedSlashOption={selectedSlashOption}
            showSlashMenu={showSlashMenu}
            showSlashOptionMenu={showSlashOptionMenu}
            slashOptionEmptyState={slashOptionEmptyState}
            slashOptionsDisabled={slashOptionsDisabled}
            onClearSlashCommand={onClearSlashCommand}
            onComposerKeyDown={onComposerKeyDown}
            onComposerPaste={onComposerPaste}
            onComposerDrop={onComposerDrop}
            onRemoveAttachment={onRemoveAttachment}
            onEditQueuedMessage={onEditQueuedMessage}
            onCancelQueuedEdit={onCancelQueuedEdit}
            onRemoveQueuedMessage={onRemoveQueuedMessage}
            onSteerQueuedMessage={onSteerQueuedMessage}
            onSelectSlashCommand={onSelectSlashCommand}
            onSelectSlashOption={onSelectSlashOption}
            showMentionMenu={showMentionMenu}
            mentionOptions={mentionOptions}
            selectedMentionIndex={selectedMentionIndex}
            onSelectMention={onSelectMention}
            onEnableMentionExtension={onEnableMentionExtension}
            textareaLabel="Composer"
            textareaTestId="composer"
            textareaPlaceholder="Ask pi to inspect the repo, run a fix, or continue the current thread..."
            pinnedCards={pinnedCards}
            actionTarget={{ workspaceId, sessionId: selectedSession.id }}
            extensionDock={extensionDock}
            extensionDockExpanded={extensionDockExpanded}
            onToggleExtensionDock={onToggleExtensionDock}
            onDismissExtensionDock={onDismissExtensionDock}
            annotationChip={
              <AnnotationChip annotations={annotations.list} onRemove={annotations.remove} />
            }
            footer={
              <div className="composer__footer">
                <div className="composer__footer-row">
                  <div className="composer__config">
                    <ModelSelector
                      runtime={runtime}
                      provider={provider}
                      modelId={modelId}
                      thinkingLevel={thinkingLevel}
                      disabled={selectedSession.status === "running"}
                      modelBusy={pickerPending.has(modelKey)}
                      thinkingBusy={pickerPending.has(thinkingKey)}
                      unselectedModelLabel={modelOnboarding.unselectedModelLabel}
                      emptyModelTitle={modelOnboarding.emptyModelTitle}
                      onSetModel={onSetModel}
                      onSetThinking={onSetThinking}
                    />
                    <ActionPendingIndicator statuses={pickerStatuses} />
                    <ExtensionFlagsBadge values={extensionFlags} />
                    <ContextMeter usage={usage} />
                  </div>
                  <div className="composer__actions">
                    <ActionPendingIndicator statuses={attachStatuses} />
                    <button
                      aria-label="Attach files"
                      aria-busy={attachBusy || undefined}
                      className="icon-button composer__attach"
                      type="button"
                      disabled={pendingKeys.has(pickKey)}
                      onClick={onPickAttachments}
                    >
                      <PlusIcon />
                    </button>
                    <ActionPendingIndicator statuses={sendStopStatuses} />
                    <button
                      aria-label={primaryActionIsStop ? "Stop run" : "Send message"}
                      aria-busy={
                        cardPending ||
                        (primaryActionIsStop ? stopPending : !questionAnswer && sendPending) ||
                        undefined
                      }
                      title={mcp?.sendBlocked && !primaryActionIsStop ? blockedTooltip : undefined}
                      className="button button--primary button--cta-icon"
                      data-testid="send"
                      type="button"
                      disabled={
                        cardPending ||
                        (primaryActionIsStop
                          ? stopPending
                          : questionAnswer
                            ? !hasSendInput
                            : sendPending ||
                              !hasSendInput ||
                              modelOnboarding.requiresModelSelection ||
                              mcp?.sendBlocked)
                      }
                      onClick={(event) => {
                        // The second click of a double click on Send can land on the Stop button.
                        if (primaryActionIsStop && event.detail > 1) {
                          return;
                        }
                        onSubmit();
                      }}
                    >
                      {primaryActionIsStop ? <StopSquareIcon /> : <ArrowUpIcon />}
                    </button>
                  </div>
                </div>
              </div>
            }
          />
        )}
        {!readOnly && actionErrorStatuses.some((status) => status.phase === "failed") ? (
          <div className="composer__action-errors" data-testid="composer-action-errors">
            <ActionErrorAlert statuses={actionErrorStatuses} />
          </div>
        ) : null}
        {!readOnly && mcp?.sendBlocked ? (
          <McpComposerBlockedNotice rows={mcp.openRows ?? []} onShowCard={mcp.showCard} />
        ) : null}
      </div>
      {preparingTaskDraft ? (
        <div className="composer__footer-row">
          <p className="composer__hint" role="status" data-testid="composer-prepare-task-status">
            Preparing task… Your current draft is saved before opening it.
          </p>
          {selectedSession.status === "running" ? (
            <button
              aria-label="Stop run"
              className="button button--primary button--cta-icon"
              data-testid="stop-while-preparing-task"
              onClick={onStop}
              type="button"
            >
              <StopSquareIcon />
            </button>
          ) : null}
        </div>
      ) : null}
    </footer>
  );
}

export { RuntimeStatusLine } from "./runtime-status-line";
