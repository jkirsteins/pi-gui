import { parseShellCommand, shellDraftMode } from "@pi-gui/session-driver";
import {
  type ClipboardEvent,
  type Dispatch,
  type DragEvent,
  type KeyboardEvent,
  type MutableRefObject,
  type SetStateAction,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  windowCore,
  type CoreResult,
  type DesktopEffect,
  type SendBeginResult,
} from "../../../../contracts/client-core";
import { hostMessages } from "./use-timeline-rows";
import { useStableProps } from "../../../lib/stable-props";
import { earlyPatch } from "../../../app/actions/state-patches";
import {
  type ComposerImageAttachment,
  type DesktopAppState,
  type SessionRecord,
  type WorkspaceSessionTarget,
} from "../../../../contracts/desktop-state";
import type { ClipboardImageRead } from "../../../../contracts/composer-attachments";
import {
  composerAddAttachmentsKey,
  composerClearAnsweredDraftKey,
  composerPickAttachmentsKey,
  composerRemoveAttachmentKey,
  composerSendKey,
  composerEditFailedKey,
  composerStopKey,
  queuedEditCancelKey,
  queuedMessageDeleteKey,
  queuedMessageEditKey,
  queuedMessageSteerKey,
} from "../../../app/actions/action-keys";
import {
  dismissAction,
  isActionPending,
  logUnexpectedActionError,
  useStateActionRunner,
} from "../../../app/actions/use-desktop-actions";
import type { DesktopAppSession } from "../../../app/desktop-app-state";
import {
  extractFilesFromDataTransfer,
  extractImageFilesFromClipboardData,
  readComposerAttachmentsFromFiles,
} from "../composer-attachments";
import { parseTreeComposerCommand } from "../composer-commands";
import { formatAnnotatedPrompt } from "../../../../contracts/annotation-prompt";
import type { TranscriptAnnotations } from "../annotations/use-transcript-annotations";
import type { PiDesktopApi } from "../../../../contracts/ipc";
import type { ThreadCard } from "../../../../contracts/workflow-cards";
import type { OpenQuestion } from "../../extensions/use-open-question";
import type { CardAnswer } from "../../extensions/question-card";

interface UseSessionComposerParams {
  readonly api: PiDesktopApi | undefined;
  readonly desktop: DesktopAppSession;
  readonly workspaceId: string | undefined;
  readonly selectedSession: SessionRecord | undefined;
  readonly composerDraft: string;
  readonly setComposerDraft: Dispatch<SetStateAction<string>>;
  readonly composerDraftRef: MutableRefObject<string>;
  /** Sends a debounced draft write now, so it cannot land after a host action that replaces the draft. */
  readonly flushComposerDraft: () => void;
  /** Empties the composer for a send without saving the empty draft; main clears it on accept. */
  readonly clearComposerDraftForSubmit: () => void;
  /** Shows the composer text a call into the core returned, and runs its draft effects. */
  readonly applyComposerDraftResult: (result: CoreResult) => void;
  readonly composerRef: MutableRefObject<HTMLTextAreaElement | null>;
  readonly requiresModelSelection: boolean;
  /** The thread's MCP card has a row that is neither connected nor skipped. */
  readonly openTreeModal: () => void;
  readonly handleMentionKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  readonly handleSlashKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  readonly newThreadComposerRef: MutableRefObject<HTMLTextAreaElement | null>;
  readonly appendNewThreadAttachment: (attachment: ComposerImageAttachment) => void;
  readonly onNewThreadComposerError: (message: string) => void;
  readonly annotations: TranscriptAnnotations;
  /** The open question card the message box answers, with its ticked option. */
  readonly openQuestion?: OpenQuestion;
  /** Answers a card; resolves true when the card closed. */
  readonly answerCard: (card: ThreadCard, answer: CardAnswer) => Promise<boolean>;
  /** Brings the transcript view to the bottom. */
  readonly onJumpToLatest: () => void;
}

export function useSessionComposer(params: UseSessionComposerParams) {
  const {
    api,
    desktop,
    workspaceId,
    selectedSession,
    composerDraft,
    setComposerDraft,
    composerDraftRef,
    flushComposerDraft,
    clearComposerDraftForSubmit,
    applyComposerDraftResult,
    composerRef,
    requiresModelSelection,
    openTreeModal,
    handleMentionKeyDown,
    handleSlashKeyDown,
    newThreadComposerRef,
    appendNewThreadAttachment,
    onNewThreadComposerError,
    annotations,
    openQuestion,
    answerCard,
    onJumpToLatest,
  } = params;
  const { snapshot } = desktop;
  const runStateAction = useStateActionRunner(desktop);

  // The core hides attachments while their submit is in flight. They are scoped to the
  // submitted ids (not a blanket flag) because the submit IPC resolves only after the
  // whole agent turn finishes. A call into the core that changes what shows here renders again.
  const [, renderAgain] = useReducer((count: number) => count + 1, 0);
  const hiddenAttachmentIds = windowCore.hiddenAttachmentIds();
  const snapshotAttachments = snapshot?.composerAttachments ?? [];
  const composerAttachments = snapshotAttachments.filter(
    (attachment) => !hiddenAttachmentIds.includes(attachment.id),
  );

  // The core gives no target while a selection waits for main, so every main-bound action waits too.
  const target = () => windowCore.actionTarget(workspaceId, selectedSession?.id);

  // The thread shown now. An add that finishes reading files after a switch goes to the thread
  // main has selected then, so its feedback must go there too.
  const latestTargetRef = useRef<WorkspaceSessionTarget | undefined>(undefined);
  const selectedSessionId = selectedSession?.id;
  useLayoutEffect(() => {
    latestTargetRef.current =
      workspaceId && selectedSessionId ? { workspaceId, sessionId: selectedSessionId } : undefined;
    if (windowCore.composerSelect()) renderAgain();
  }, [workspaceId, selectedSessionId]);

  // The sending thread's key -> the action key of its latest card answer.
  const [answering, setAnswering] = useState<ReadonlyMap<string, string>>(() => new Map());
  const targetKey = (sessionTarget: WorkspaceSessionTarget) =>
    `${sessionTarget.workspaceId}:${sessionTarget.sessionId}`;
  const showWindowError = (
    sessionTarget: WorkspaceSessionTarget | null | undefined,
    message: string,
  ) => {
    if (!sessionTarget) return;
    windowCore.showComposerError(sessionTarget.workspaceId, sessionTarget.sessionId, message);
    renderAgain();
  };
  const clearWindowError = (sessionTarget: WorkspaceSessionTarget) => {
    if (windowCore.clearComposerError(sessionTarget.workspaceId, sessionTarget.sessionId)) {
      renderAgain();
    }
  };
  // Errors the window sets itself live in the core, not in the pushed snapshot, so a push cannot clear them.
  const windowComposerError =
    workspaceId && selectedSessionId
      ? windowCore.composerError(workspaceId, selectedSessionId)
      : undefined;

  // The release of each send to a thread that was not running, by send id. The core ends the send
  // once its thread shows running, so follow-ups and Stop work while the turn runs.
  const releasesBySend = useRef(new Map<number, () => void>());
  useEffect(() => {
    for (const watched of windowCore.releaseWatch()) {
      const status = snapshot?.workspaces
        .find((workspace) => workspace.id === watched.workspaceId)
        ?.sessions.find((candidate) => candidate.id === watched.sessionId)?.status;
      for (const effect of windowCore.threadStatus(watched.workspaceId, watched.sessionId, status)
        .effects) {
        if (effect.kind === "release-send") {
          const release = releasesBySend.current.get(effect.send);
          releasesBySend.current.delete(effect.send);
          release?.();
        }
      }
    }
  }, [snapshot]);

  const stopCurrentRun = () => {
    const sessionTarget = target();
    if (!api || !sessionTarget || !selectedSession) {
      return;
    }
    const stop = windowCore.stopBegin(
      sessionTarget.workspaceId,
      sessionTarget.sessionId,
      selectedSession.status === "running",
      Boolean(selectedSession.subThread),
    );
    if (stop === undefined) {
      return;
    }
    renderAgain();
    void runStateAction({
      key: composerStopKey(sessionTarget.workspaceId, sessionTarget.sessionId),
      label: "Stopping...",
      // The core sends one stop per run, so an earlier one still pending belongs to an ended run.
      replacePending: true,
      run: () => api.cancelCurrentRun(),
      optimistic: earlyPatch({
        kind: "stop",
        thread: [sessionTarget.workspaceId, sessionTarget.sessionId],
      }),
    })
      .then((outcome) => {
        windowCore.stopSettled(stop, outcome.kind === "succeeded").effects.forEach((timer) => {
          window.setTimeout(() => {
            windowCore.stopExpired(timer.stop);
            renderAgain();
          }, timer.ms);
        });
        renderAgain();
      })
      .catch(logUnexpectedActionError);
  };

  // For the actions that need the host and a thread to act on.
  const withHost = (run: (api: PiDesktopApi, thread: WorkspaceSessionTarget) => void) => {
    const sessionTarget = target();
    if (!api || !sessionTarget) {
      return;
    }
    run(api, sessionTarget);
  };

  const runSendEffects = (
    result: CoreResult,
    undoAnnotations?: () => void,
    clearActionError?: () => void,
  ) => {
    const sendEffects: Partial<Record<DesktopEffect["kind"], (() => void) | undefined>> = {
      "undo-annotations": undoAnnotations,
      "error-on-row": clearActionError,
      "hide-attachments": renderAgain,
      "show-attachments": renderAgain,
      "jump-to-latest": onJumpToLatest,
    };
    applyComposerDraftResult(result);
    for (const effect of result.effects) sendEffects[effect.kind]?.();
  };

  // One send of a thread. `begin` asks the core, whose submit effect goes to main.
  const runSend = (
    api: PiDesktopApi,
    thread: WorkspaceSessionTarget,
    send: {
      readonly begin: () => SendBeginResult;
      readonly annotations?: () => ReturnType<TranscriptAnnotations["take"]> | null;
      readonly attachmentIds?: readonly string[];
    },
  ) => {
    let text = "";
    let sendId: number | undefined;
    const undoAnnotations = () => send.annotations?.()?.undo();
    // Everything that changes the composer happens inside run, so a skipped start changes nothing.
    void runStateAction({
      key: composerSendKey(thread.workspaceId, thread.sessionId),
      label: "Sending...",
      run: (release) => {
        const begin = send.begin();
        renderAgain();
        sendId = begin.send;
        // The core asks for the release only of a send to a thread that was not running.
        releasesBySend.current.set(begin.send, release);
        runSendEffects(begin, undoAnnotations);
        const submit = begin.effects.find(
          (effect): effect is Extract<typeof effect, { kind: "submit" }> =>
            effect.kind === "submit",
        );
        text = String(submit?.text);
        // The effect carries the delivery mode and the message id.
        return api.submitComposer(text, { ...submit, attachmentIds: send.attachmentIds });
      },
    })
      .then((outcome) => {
        if (outcome.kind === "skipped" || sendId === undefined) {
          return;
        }
        releasesBySend.current.delete(sendId);
        // A failed send hands the text back as the draft; the core puts it back unless the user
        // typed meanwhile or a newer send's text is back, and gives back the annotations.
        runSendEffects(
          windowCore.sendSettled(
            sendId,
            outcome.state?.composerDraft,
            outcome.state?.sendError,
            text,
            Boolean(send.annotations?.()?.taken.length),
            outcome.state?.failedMessages.map((message) => message.id),
            // A rejected call has no state; its error is the message's reason.
            outcome.error,
          ),
          undoAnnotations,
          () => dismissAction(composerSendKey(thread.workspaceId, thread.sessionId)),
        );
        // The core's rows changed, and the host pushed its state before this answer.
        renderAgain();
      })
      .catch(logUnexpectedActionError);
  };

  const submitComposerDraft = (options: { readonly deliverAs?: "steer" | "followUp" } = {}) => {
    const sessionTarget = target();
    if (!api || !selectedSession || !sessionTarget) {
      return;
    }
    const pendingAnswer = answering.get(targetKey(sessionTarget));
    if (pendingAnswer !== undefined && isActionPending(pendingAnswer)) {
      return;
    }

    const hasComposerInput =
      composerDraft.trim().length > 0 ||
      composerAttachments.length > 0 ||
      annotations.list.length > 0;
    if (openQuestion) {
      const ticked = openQuestion.ticked;
      if (isActionPending(openQuestion.key)) return;
      if (ticked === undefined && !hasComposerInput) {
        stopCurrentRun();
        return;
      }
      const sendKey = targetKey(sessionTarget);
      const sent = composerDraft;
      const taken = annotations.list.length > 0 ? annotations.take() : null;
      const text = taken ? formatAnnotatedPrompt(taken.taken, sent) : sent.trim();
      setAnswering((current) => new Map(current).set(sendKey, openQuestion.key));
      const answerEffects: Partial<Record<DesktopEffect["kind"], () => void>> = {
        "jump-to-latest": onJumpToLatest,
      };
      for (const effect of windowCore.cardAnswerBegin().effects) answerEffects[effect.kind]?.();
      void answerCard(openQuestion.card, {
        ...(ticked !== undefined ? { option: ticked } : {}),
        ...(text ? { text } : {}),
        ...(composerAttachments.length > 0 ? { withAttachments: true as const } : {}),
      })
        .then((closed) => {
          if (closed) {
            if (sent === "") return;
            if (latestTargetRef.current && targetKey(latestTargetRef.current) === sendKey) {
              if (composerDraftRef.current === sent) setComposerDraft("");
            } else {
              void runStateAction({
                key: composerClearAnsweredDraftKey(
                  sessionTarget.workspaceId,
                  sessionTarget.sessionId,
                ),
                label: "Clearing draft...",
                replacePending: true,
                run: () => api.clearAnsweredComposerDraft(sessionTarget, sent),
              }).catch(logUnexpectedActionError);
            }
          } else {
            taken?.undo();
          }
        })
        .catch(logUnexpectedActionError);
      return;
    }
    if (selectedSession.status === "running" && !hasComposerInput) {
      stopCurrentRun();
      return;
    }

    const key = composerSendKey(sessionTarget.workspaceId, sessionTarget.sessionId);
    // A pending send blocks every other submit on this thread, local commands too. Stop has its own key.
    if (isActionPending(key)) return;

    if (!hasComposerInput) {
      return;
    }
    if (requiresModelSelection) {
      return;
    }

    clearWindowError(sessionTarget);
    const treeCommand = parseTreeComposerCommand(composerDraft);
    if (treeCommand?.type === "error") {
      showWindowError(sessionTarget, treeCommand.message);
      return;
    }
    if (treeCommand?.type === "tree") {
      openTreeModal();
      return;
    }

    // `!` with nothing after it has no command to run, and is not a message either.
    const isShellCommand = parseShellCommand(composerDraft) !== undefined;
    if (shellDraftMode(composerDraft) !== undefined && !isShellCommand) {
      return;
    }

    const previousDraft = composerDraft;
    const startedRunning = selectedSession.status === "running";
    const sendAttachments = composerAttachments;
    let sentAnnotations: ReturnType<TranscriptAnnotations["take"]> | null = null;
    runSend(api, sessionTarget, {
      annotations: () => sentAnnotations,
      begin: () => {
        // A slash command or a shell command keeps the annotations for the next message rather
        // than breaking the command.
        sentAnnotations =
          previousDraft.trimStart().startsWith("/") || isShellCommand ? null : annotations.take();
        const text = sentAnnotations?.taken.length
          ? formatAnnotatedPrompt(sentAnnotations.taken, previousDraft)
          : previousDraft;
        clearComposerDraftForSubmit();
        // A shell command leaves the attachments for the next message.
        return windowCore.sendBegin(
          sessionTarget.workspaceId,
          sessionTarget.sessionId,
          previousDraft,
          text,
          isShellCommand ? [] : sendAttachments.map((attachment) => attachment.id),
          startedRunning,
          options.deliverAs,
          isShellCommand || previousDraft.trimStart().startsWith("/"),
        );
      },
    });
  };

  const retryFailedMessage = (messageId: string, attachmentIds: readonly string[]) => {
    withHost((api, thread) => {
      runSend(api, thread, {
        attachmentIds,
        begin: () =>
          windowCore.retryFailed(
            thread.workspaceId,
            thread.sessionId,
            messageId,
            hostMessages(snapshot),
            selectedSession?.status === "running",
          ),
      });
    });
  };

  const editFailedMessage = (messageId: string) => {
    withHost((api, thread) => {
      const result = windowCore.editFailed(
        thread.workspaceId,
        thread.sessionId,
        messageId,
        hostMessages(snapshot),
      );
      applyComposerDraftResult(result);
      result.effects
        .filter((effect) => effect.kind === "edit-failed")
        .forEach((effect) => {
          void runStateAction({
            key: composerEditFailedKey(thread.workspaceId, thread.sessionId, effect.messageId),
            label: "Editing...",
            run: () => api.editFailedMessage(effect.messageId, effect.draft),
          }).catch(logUnexpectedActionError);
        });
      renderAgain();
      composerRef.current?.focus();
    });
  };

  const handlePickAttachments = () => {
    const sessionTarget = target();
    if (!api || !sessionTarget) {
      return;
    }
    const before = new Set(snapshotAttachments.map((attachment) => attachment.id));
    void runStateAction({
      key: composerPickAttachmentsKey(sessionTarget.workspaceId, sessionTarget.sessionId),
      label: "Adding attachments...",
      run: () => api.pickComposerAttachments(),
    })
      .then((outcome) => {
        if (
          outcome.kind === "succeeded" &&
          outcome.state.composerAttachments.some((attachment) => !before.has(attachment.id))
        ) {
          clearWindowError(sessionTarget);
        }
      })
      .catch(logUnexpectedActionError);
  };

  const handleRemoveAttachment = (attachmentId: string) => {
    withHost((api, thread) => {
      void runStateAction({
        key: composerRemoveAttachmentKey(thread.workspaceId, thread.sessionId, attachmentId),
        label: "Removing attachment...",
        run: () => api.removeComposerAttachment(attachmentId),
      }).catch(logUnexpectedActionError);
    });
  };

  const handleEditQueuedMessage = (messageId: string) => {
    const sessionTarget = target();
    if (!api || !sessionTarget) {
      return;
    }
    flushComposerDraft();
    void runStateAction({
      key: queuedMessageEditKey(sessionTarget.workspaceId, sessionTarget.sessionId, messageId),
      label: "Editing...",
      run: () => api.editQueuedComposerMessage(messageId, composerDraft),
    })
      .then((outcome) => {
        if (outcome.kind === "succeeded") {
          composerRef.current?.focus();
        }
      })
      .catch(logUnexpectedActionError);
  };

  const handleCancelQueuedEdit = () => {
    const sessionTarget = target();
    if (!api || !sessionTarget) {
      return;
    }
    flushComposerDraft();
    void runStateAction({
      key: queuedEditCancelKey(sessionTarget.workspaceId, sessionTarget.sessionId),
      label: "Cancelling edit...",
      run: () => api.cancelQueuedComposerEdit(),
    })
      .then((outcome) => {
        if (outcome.kind === "succeeded") {
          composerRef.current?.focus();
        }
      })
      .catch(logUnexpectedActionError);
  };

  const handleRemoveQueuedMessage = (messageId: string) => {
    const sessionTarget = target();
    if (!api || !sessionTarget) {
      return;
    }
    flushComposerDraft();
    void runStateAction({
      key: queuedMessageDeleteKey(sessionTarget.workspaceId, sessionTarget.sessionId, messageId),
      label: "Deleting...",
      run: () => api.removeQueuedComposerMessage(messageId),
    }).catch(logUnexpectedActionError);
  };

  const handleSteerQueuedMessage = (messageId: string) => {
    const sessionTarget = target();
    if (!api || !sessionTarget) {
      return;
    }
    void runStateAction({
      key: queuedMessageSteerKey(sessionTarget.workspaceId, sessionTarget.sessionId, messageId),
      label: "Steering...",
      run: () => api.steerQueuedComposerMessage(messageId),
    }).catch(logUnexpectedActionError);
  };

  // Two adds are two requests: a newer one replaces the older one's pending state, both run.
  const addComposerAttachmentsToSession = (
    attachments: Parameters<PiDesktopApi["addComposerAttachments"]>[0],
  ) => {
    const sessionTarget = windowCore.actionTarget(
      latestTargetRef.current?.workspaceId,
      latestTargetRef.current?.sessionId,
    );
    if (!api || !sessionTarget) {
      return;
    }
    void runStateAction({
      key: composerAddAttachmentsKey(sessionTarget.workspaceId, sessionTarget.sessionId),
      label: "Adding attachments...",
      replacePending: true,
      run: () => api.addComposerAttachments(attachments),
    })
      .then((outcome) => {
        if (outcome.kind === "succeeded") clearWindowError(sessionTarget);
      })
      .catch(logUnexpectedActionError);
  };

  const handleImagePaste = (
    event: ClipboardEvent<HTMLDivElement>,
    onFiles: (files: File[]) => void,
  ) => {
    const files = extractImageFilesFromClipboardData(event.clipboardData);
    if (files.length === 0) {
      return;
    }
    event.preventDefault();
    onFiles(files);
  };

  const handleAttachmentDrop = (
    event: DragEvent<HTMLDivElement>,
    onFiles: (files: File[]) => void,
  ) => {
    event.preventDefault();
    const files = extractFilesFromDataTransfer(event.dataTransfer);
    if (files.length === 0) {
      return;
    }
    onFiles(files);
  };

  async function addAttachmentsToSessionComposer(files: File[]) {
    if (!api) {
      return;
    }
    const valid = await readComposerAttachmentsFromFiles(
      files,
      snapshot?.composerAttachments ?? [],
    );
    if (valid.length === 0) {
      return;
    }
    addComposerAttachmentsToSession(valid);
  }

  const handleComposerPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    handleImagePaste(event, (files) => {
      void addAttachmentsToSessionComposer(files).catch((error: unknown) => {
        setComposerLimitError(error);
        console.error("[renderer] addAttachmentsToSessionComposer failed", error);
      });
    });
  };

  const handleComposerDrop = (event: DragEvent<HTMLDivElement>) => {
    handleAttachmentDrop(event, (files) => {
      void addAttachmentsToSessionComposer(files).catch((error: unknown) => {
        setComposerLimitError(error);
        console.error("[renderer] addAttachmentsToSessionComposer failed", error);
      });
    });
  };

  function setComposerLimitError(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    showWindowError(latestTargetRef.current, message);
  }

  function handlePastedClipboardImage(clipboardImage: ClipboardImageRead) {
    if (!clipboardImage.ok) {
      if (!clipboardImage.message) {
        return;
      }
      if (document.activeElement === newThreadComposerRef.current) {
        onNewThreadComposerError(clipboardImage.message);
        return;
      }
      setComposerLimitError(clipboardImage.message);
      return;
    }
    const activeElement = document.activeElement;
    if (activeElement === composerRef.current) {
      addComposerAttachmentsToSession([clipboardImage.attachment]);
      return;
    }

    if (activeElement === newThreadComposerRef.current) {
      appendNewThreadAttachment(clipboardImage.attachment);
    }
  }

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (handleMentionKeyDown(event)) {
      return;
    }

    // A pending send makes Enter do nothing, also in the slash menu, so the text stays and no
    // command runs. The mention menu above only edits the text; an empty composer's Enter is Stop.
    const sessionTarget = target();
    if (
      !openQuestion &&
      sessionTarget &&
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      (composerDraft.trim().length > 0 ||
        composerAttachments.length > 0 ||
        annotations.list.length > 0) &&
      isActionPending(composerSendKey(sessionTarget.workspaceId, sessionTarget.sessionId))
    ) {
      event.preventDefault();
      return;
    }

    if (handleSlashKeyDown(event)) {
      return;
    }

    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      selectedSession?.status === "running"
    ) {
      event.preventDefault();
      submitComposerDraft({ deliverAs: event.metaKey || event.ctrlKey ? "steer" : "followUp" });
      return;
    }

    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
      return;
    }

    event.preventDefault();
    if (
      !composerDraft.trim() &&
      composerAttachments.length === 0 &&
      annotations.list.length === 0 &&
      openQuestion?.ticked === undefined
    ) {
      return;
    }
    submitComposerDraft();
  };

  const answerKey =
    workspaceId && selectedSessionId
      ? answering.get(`${workspaceId}:${selectedSessionId}`)
      : undefined;

  // One object for the timeline, so it does not render again with each keystroke.
  const messageActions = useStableProps({ retry: retryFailedMessage, edit: editFailedMessage });
  return {
    answerKey,
    composerAttachments,
    windowComposerError,
    submitComposerDraft,
    stopCurrentRun,
    handlePickAttachments,
    handleRemoveAttachment,
    handleEditQueuedMessage,
    handleCancelQueuedEdit,
    handleRemoveQueuedMessage,
    handleSteerQueuedMessage,
    handleComposerPaste,
    handleComposerDrop,
    handlePastedClipboardImage,
    handleComposerKeyDown,
    messageActions,
  };
}
