import type { BillingType } from "@pi-gui/session-driver/billing";
import {
  useEffect,
  useRef,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { ExtensionFlagValues } from "@pi-gui/session-driver";
import type {
  ComposerAttachment,
  NewThreadEnvironment,
  WorkspaceRecord,
} from "../../../contracts/desktop-state";
import type { MentionOption } from "../conversation/hooks/use-mention-menu";
import { ArrowUpIcon, PiLogoMark, PlusIcon } from "../../ui/icons";
import {
  MODEL_OPTIONS_EMPTY_TITLE,
  type ComposerSlashCommand,
  type ComposerSlashCommandSection,
  type ComposerSlashOption,
  type ComposerSlashOptionEmptyState,
} from "../conversation/composer-commands";
import { ModelSetupPanel, type ModelSetupAccess } from "./model-setup-panel";
import { ComposerSurface } from "../conversation/composer-surface";
import { ModelOnboardingNoticeBanner } from "../settings/model-onboarding-notice";
import { useTranslation } from "../../i18n";
import type {
  ModelOnboardingState,
  ModelOnboardingSettingsSection,
} from "../settings/model-onboarding";
import { RefineQuestionCard } from "./refine-question-card";
import type { usePromptRefine } from "./hooks/use-prompt-refine";
import { ModelSelector } from "../conversation/model-selector";
import { ExtensionFlagsSelector } from "./extension-flags-selector";
import {
  processChoice,
  type LifecycleBlock,
  type ThreadProcess,
} from "../../../contracts/new-thread";
import { ProjectPickerMenu } from "./project-picker-menu";
import {
  composerAuthKey,
  mentionExtensionKey,
  newThreadComposerScope,
  PICK_WORKSPACE_KEY,
} from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";
import type { ActionStatus } from "../../app/actions/action-tracker";

type PromptRefineControls = ReturnType<typeof usePromptRefine>;

interface NewThreadViewProps {
  readonly workspaces: readonly WorkspaceRecord[];
  readonly selectedWorkspaceId: string;
  readonly runtime?: RuntimeSnapshot;
  readonly environment: NewThreadEnvironment;
  readonly canUseWorktree: boolean;
  readonly prompt: string;
  readonly attachments: readonly ComposerAttachment[];
  readonly lastError?: string;
  readonly promptRefine: PromptRefineControls;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly billing: BillingType | undefined;
  readonly thinkingLevel: string | undefined;
  readonly modelOnboarding: ModelOnboardingState;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  readonly activeSlashCommand?: ComposerSlashCommand;
  readonly activeSlashCommandMeta?: string;
  readonly slashSections: readonly ComposerSlashCommandSection[];
  readonly slashOptions: readonly ComposerSlashOption[];
  readonly selectedSlashCommand?: ComposerSlashCommand;
  readonly selectedSlashOption?: ComposerSlashOption;
  readonly showSlashMenu: boolean;
  readonly showSlashOptionMenu: boolean;
  readonly slashOptionEmptyState?: ComposerSlashOptionEmptyState;
  readonly slashOptionsDisabled?: boolean;
  readonly showMentionMenu: boolean;
  readonly mentionOptions: readonly MentionOption[];
  readonly selectedMentionIndex: number;
  readonly onChangePrompt: (prompt: string) => void;
  readonly onSelectEnvironment: (environment: NewThreadEnvironment) => void;
  readonly onSelectWorkspace: (workspaceId: string) => void;
  readonly onAddFolder: () => void;
  readonly onNewProject: () => void;
  readonly onSetModel: (provider: string, modelId: string, billing?: BillingType) => void;
  readonly onSetThinking: (level: string) => void;
  readonly modelIsDefault: boolean;
  readonly thinkingIsDefault: boolean;
  readonly onSetModelDefault: () => void;
  readonly onSetThinkingDefault: () => void;
  readonly extensionFlags: ExtensionFlagValues;
  readonly onSetExtensionFlag: (name: string, value: boolean | string) => void;
  readonly lifecycleBlocked: LifecycleBlock | undefined;
  readonly threadProcess: ThreadProcess;
  readonly onSelectProcess: (process: ThreadProcess) => void;
  readonly onOpenModelSettings: (section: ModelOnboardingSettingsSection) => void;
  readonly onComposerKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onComposerPaste: (event: ClipboardEvent<HTMLDivElement>) => void;
  readonly onComposerDrop: (event: DragEvent<HTMLDivElement>) => void;
  readonly onClearSlashCommand: () => void;
  readonly onSelectSlashCommand: (command: ComposerSlashCommand) => void;
  readonly onSelectSlashOption: (option: ComposerSlashOption) => void;
  readonly onSelectMention: (option: MentionOption) => void;
  readonly onEnableMentionExtension: (
    option: Extract<MentionOption, { kind: "extension" }>,
  ) => void;
  readonly onAddAttachments: (files: File[]) => void;
  readonly onRemoveAttachment: (attachmentId: string) => void;
  readonly onSubmit: () => void;
  readonly starting: boolean;
  readonly setup: ModelSetupAccess & { readonly shows: "panel" | "composer" };
}

export function NewThreadView({
  workspaces,
  selectedWorkspaceId,
  runtime,
  environment,
  canUseWorktree,
  prompt,
  attachments,
  lastError,
  promptRefine,
  provider,
  modelId,
  billing,
  thinkingLevel,
  modelOnboarding,
  composerRef,
  activeSlashCommand,
  activeSlashCommandMeta,
  slashSections,
  slashOptions,
  selectedSlashCommand,
  selectedSlashOption,
  showSlashMenu,
  showSlashOptionMenu,
  slashOptionEmptyState,
  slashOptionsDisabled,
  showMentionMenu,
  mentionOptions,
  selectedMentionIndex,
  onChangePrompt,
  onSelectEnvironment,
  onSelectWorkspace,
  onAddFolder,
  onNewProject,
  onSetModel,
  onSetThinking,
  modelIsDefault,
  thinkingIsDefault,
  onSetModelDefault,
  onSetThinkingDefault,
  extensionFlags,
  onSetExtensionFlag,
  lifecycleBlocked,
  threadProcess,
  onSelectProcess,
  onOpenModelSettings,
  onComposerKeyDown,
  onComposerPaste,
  onComposerDrop,
  onClearSlashCommand,
  onSelectSlashCommand,
  onSelectSlashOption,
  onSelectMention,
  onEnableMentionExtension,
  onAddAttachments,
  onRemoveAttachment,
  onSubmit,
  starting,
  setup,
}: NewThreadViewProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workspace = workspaces.find((entry) => entry.id === selectedWorkspaceId);
  const composerScope = newThreadComposerScope(workspace?.id ?? "");
  const composerActionStatuses = useActionStatuses([
    composerAuthKey(composerScope),
    mentionExtensionKey(composerScope),
  ]);

  useEffect(() => {
    composerRef.current?.focus();
  }, [composerRef]);

  useEffect(() => {
    const composer = composerRef.current;
    if (!composer) {
      return;
    }

    composer.style.height = "0px";
    composer.style.height = `${Math.min(composer.scrollHeight, 260)}px`;
  }, [composerRef, prompt]);

  if (!workspace) {
    return (
      <section className="canvas canvas--empty">
        <div className="empty-panel">
          <div className="session-header__eyebrow">New thread</div>
          <h1>Open a folder to begin</h1>
          <p>
            Select a repository from the sidebar first, then start a local or worktree-backed
            thread.
          </p>
        </div>
      </section>
    );
  }

  const composer = (
    <div className="new-thread__composer composer">
      <div className="conversation conversation--composer">
        {promptRefine.dialog ? (
          <RefineQuestionCard
            key={promptRefine.dialog.requestId}
            dialog={promptRefine.dialog}
            onPick={promptRefine.answer}
            onAnswerText={promptRefine.answer}
            onSkip={promptRefine.skip}
          />
        ) : null}
        <ComposerSurface
          lastError={lastError}
          activeSlashCommand={activeSlashCommand}
          activeSlashCommandMeta={activeSlashCommandMeta}
          topNotice={
            <div className="new-thread__notice-slot" data-testid="new-thread-notice-slot">
              {modelOnboarding.waitingForPi ? (
                <div className="runtime-status" role="status" data-testid="runtime-status">
                  <span className="runtime-status__text">{t("runtime.starting")}</span>
                </div>
              ) : (
                <ModelOnboardingNoticeBanner
                  notice={modelOnboarding.notice}
                  onOpenSettings={onOpenModelSettings}
                />
              )}
            </div>
          }
          queuedMessages={[]}
          composerDraft={prompt}
          setComposerDraft={onChangePrompt}
          composerRef={composerRef}
          attachments={attachments}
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
          onEditQueuedMessage={() => undefined}
          onCancelQueuedEdit={() => undefined}
          onRemoveQueuedMessage={() => undefined}
          onSteerQueuedMessage={() => undefined}
          onRemoveAttachment={onRemoveAttachment}
          onSelectSlashCommand={onSelectSlashCommand}
          onSelectSlashOption={onSelectSlashOption}
          showMentionMenu={showMentionMenu}
          mentionOptions={mentionOptions}
          selectedMentionIndex={selectedMentionIndex}
          onSelectMention={onSelectMention}
          onEnableMentionExtension={onEnableMentionExtension}
          textareaLabel="New thread prompt"
          textareaTestId="new-thread-composer"
          textareaClassName="new-thread__textarea"
          textareaPlaceholder="Ask pi anything, use / for commands and skills"
          footer={
            <NewThreadComposerFooter
              runtime={runtime}
              environment={environment}
              canUseWorktree={canUseWorktree}
              provider={provider}
              modelId={modelId}
              billing={billing}
              thinkingLevel={thinkingLevel}
              modelOnboarding={modelOnboarding}
              hasContent={Boolean(prompt.trim() || attachments.length > 0)}
              refine={promptRefine}
              canRefine={Boolean(prompt.trim())}
              fileInputRef={fileInputRef}
              onSelectEnvironment={onSelectEnvironment}
              onSetModel={onSetModel}
              onSetThinking={onSetThinking}
              modelIsDefault={modelIsDefault}
              thinkingIsDefault={thinkingIsDefault}
              onSetModelDefault={onSetModelDefault}
              onSetThinkingDefault={onSetThinkingDefault}
              extensionFlags={extensionFlags}
              onSetExtensionFlag={onSetExtensionFlag}
              lifecycleBlocked={lifecycleBlocked}
              threadProcess={threadProcess}
              onSelectProcess={onSelectProcess}
              onAddAttachments={onAddAttachments}
              onSubmit={onSubmit}
              starting={starting}
              actionStatuses={composerActionStatuses}
            />
          }
        />
        {composerActionStatuses.some((status) => status.phase === "failed") ? (
          <div className="composer__action-errors" data-testid="new-thread-action-errors">
            <ActionErrorAlert statuses={composerActionStatuses} />
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <section className="canvas canvas--new-thread">
      <div className="new-thread">
        <div className="new-thread__hero">
          <div className="new-thread__logo" data-testid="new-thread-logo">
            <PiLogoMark />
          </div>
          <div className="new-thread__eyebrow">New thread</div>
          <h1 className="new-thread__title">Let&apos;s build</h1>
          <ProjectPickerMenu
            projects={workspaces}
            selectedId={workspace.id}
            onSelect={onSelectWorkspace}
            onAddFolder={onAddFolder}
            onNewProject={onNewProject}
          />
        </div>

        {
          {
            composer,
            panel: (
              <div className="new-thread__composer">
                <ModelSetupPanel {...setup} workspace={workspace} runtime={runtime} />
              </div>
            ),
          }[setup.shows]
        }
      </div>
    </section>
  );
}

export function NewThreadNoProjects({ onAddFolder }: { readonly onAddFolder: () => void }) {
  const pickStatuses = useActionStatuses([PICK_WORKSPACE_KEY]);
  const picking = isActionBusy(pickStatuses);
  return (
    <section className="canvas canvas--empty">
      <div className="empty-panel">
        <div className="session-header__eyebrow">Workspace</div>
        <h1>Open a folder to start</h1>
        <p>Add a project folder before creating a new thread.</p>
        <div className="empty-panel__actions">
          <button
            className="button button--primary"
            type="button"
            disabled={picking}
            aria-busy={picking || undefined}
            onClick={onAddFolder}
          >
            Add folder...
          </button>
          <ActionPendingIndicator statuses={pickStatuses} />
          <ActionErrorAlert statuses={pickStatuses} />
        </div>
      </div>
    </section>
  );
}

interface NewThreadComposerFooterProps {
  readonly runtime?: RuntimeSnapshot;
  readonly environment: NewThreadEnvironment;
  readonly canUseWorktree: boolean;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly billing: BillingType | undefined;
  readonly thinkingLevel: string | undefined;
  readonly modelOnboarding: ModelOnboardingState;
  readonly hasContent: boolean;
  readonly refine: PromptRefineControls;
  readonly canRefine: boolean;
  readonly fileInputRef: RefObject<HTMLInputElement | null>;
  readonly onSelectEnvironment: (environment: NewThreadEnvironment) => void;
  readonly onSetModel: (provider: string, modelId: string, billing?: BillingType) => void;
  readonly onSetThinking: (level: string) => void;
  readonly modelIsDefault: boolean;
  readonly thinkingIsDefault: boolean;
  readonly onSetModelDefault: () => void;
  readonly onSetThinkingDefault: () => void;
  readonly extensionFlags: ExtensionFlagValues;
  readonly onSetExtensionFlag: (name: string, value: boolean | string) => void;
  readonly lifecycleBlocked: LifecycleBlock | undefined;
  readonly threadProcess: ThreadProcess;
  readonly onSelectProcess: (process: ThreadProcess) => void;
  readonly onAddAttachments: (files: File[]) => void;
  readonly onSubmit: () => void;
  readonly starting: boolean;
  readonly actionStatuses: readonly ActionStatus[];
}

function NewThreadComposerFooter({
  runtime,
  environment,
  canUseWorktree,
  provider,
  modelId,
  billing,
  thinkingLevel,
  modelOnboarding,
  hasContent,
  refine,
  canRefine,
  fileInputRef,
  onSelectEnvironment,
  onSetModel,
  onSetThinking,
  modelIsDefault,
  thinkingIsDefault,
  onSetModelDefault,
  onSetThinkingDefault,
  extensionFlags,
  onSetExtensionFlag,
  lifecycleBlocked,
  threadProcess,
  onSelectProcess,
  onAddAttachments,
  onSubmit,
  starting,
  actionStatuses,
}: NewThreadComposerFooterProps) {
  const choice = processChoice(lifecycleBlocked, threadProcess);
  return (
    <>
      <div className="composer__footer">
        <div className="composer__footer-row">
          <div className="composer__hint new-thread__hint">
            <div className="new-thread__environment-group">
              <button
                className={`new-thread__environment ${environment === "local" ? "new-thread__environment--active" : ""}`}
                type="button"
                onClick={() => onSelectEnvironment("local")}
              >
                <span>Local</span>
              </button>
              <button
                className={`new-thread__environment ${environment === "worktree" ? "new-thread__environment--active" : ""}`}
                type="button"
                disabled={!canUseWorktree}
                onClick={() => onSelectEnvironment("worktree")}
              >
                <span>Worktree</span>
              </button>
            </div>
            <span className="new-thread__hint-separator">·</span>
            <ModelSelector
              runtime={runtime}
              provider={provider}
              modelId={modelId}
              billing={billing}
              thinkingLevel={thinkingLevel}
              dropdownPlacement="below"
              showEmptyModelControl
              unselectedModelLabel={modelOnboarding.unselectedModelLabel}
              emptyModelLabel={MODEL_OPTIONS_EMPTY_TITLE}
              emptyModelTitle={modelOnboarding.emptyModelTitle}
              onSetModel={onSetModel}
              onSetThinking={onSetThinking}
              modelIsDefault={modelIsDefault}
              asksForModel={modelOnboarding.requiresModelSelection}
              thinkingIsDefault={thinkingIsDefault}
              onSetModelDefault={onSetModelDefault}
              onSetThinkingDefault={onSetThinkingDefault}
            />
            <ActionPendingIndicator statuses={actionStatuses} />
            <div
              className="new-thread__environment-group"
              data-testid="process-choice"
              title={choice.reason}
            >
              {choice.buttons.map((button) => (
                <button
                  key={button.process}
                  aria-pressed={button.pressed}
                  className={`new-thread__environment ${button.pressed ? "new-thread__environment--active" : ""}`}
                  type="button"
                  disabled={button.disabled}
                  onClick={() => onSelectProcess(button.process)}
                >
                  <span>{button.label}</span>
                </button>
              ))}
            </div>
            <ExtensionFlagsSelector
              runtime={runtime}
              values={extensionFlags}
              onSetFlag={onSetExtensionFlag}
            />
          </div>

          <div className="composer__actions">
            <input
              ref={fileInputRef}
              hidden
              type="file"
              multiple
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length > 0) {
                  onAddAttachments(files);
                }
                event.currentTarget.value = "";
              }}
            />
            {refine.canUndo ? (
              <button
                className="button button--ghost"
                type="button"
                aria-label="Undo refine"
                onClick={refine.undo}
              >
                Undo
              </button>
            ) : null}
            <button
              aria-label="Refine prompt"
              aria-busy={refine.refining || undefined}
              className="button button--secondary"
              type="button"
              disabled={refine.refining || !canRefine}
              onClick={refine.refine}
            >
              {refine.refining ? (
                <span className="action-indicator__spinner" aria-hidden="true" />
              ) : (
                "Refine"
              )}
            </button>
            <button
              aria-label="Attach files"
              className="icon-button composer__attach"
              type="button"
              onClick={() => fileInputRef.current?.click()}
            >
              <PlusIcon />
            </button>
            <button
              aria-label={starting ? "Starting thread..." : "Start thread"}
              title={starting ? "Starting thread..." : undefined}
              aria-busy={starting || undefined}
              className="button button--primary button--cta-icon"
              type="button"
              disabled={starting || !hasContent || modelOnboarding.requiresModelSelection}
              onClick={onSubmit}
            >
              {starting ? (
                <span className="action-indicator__spinner" aria-hidden="true" />
              ) : (
                <ArrowUpIcon />
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
