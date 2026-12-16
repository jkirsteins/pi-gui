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
  useRef,
  useState,
} from "react";
import {
  type ComposerImageAttachment,
  type DesktopAppState,
  type SessionRecord,
  type WorkspaceSessionTarget,
} from "../../../../contracts/desktop-state";
import type { ClipboardImageRead } from "../../../../contracts/composer-attachments";
import {
  composerAddAttachmentsKey,
  composerPickAttachmentsKey,
  composerRemoveAttachmentKey,
  composerSendKey,
  composerStopKey,
  queuedEditCancelKey,
  queuedMessageDeleteKey,
  queuedMessageEditKey,
  queuedMessageSteerKey,
} from "../../../app/actions/action-keys";
import {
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
import { formatAnnotatedPrompt } from "../annotations/annotation-prompt";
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
  /** Rises on every change of the composer text made in the window, typing included. */
  readonly readComposerEditCount: () => number;
  /** Sends a debounced draft write now, so it cannot land after a host action that replaces the draft. */
  readonly flushComposerDraft: () => void;
  /** Empties the composer for a send without saving the empty draft; main clears it on accept. */
  readonly clearComposerDraftForSubmit: () => void;
  readonly composerRef: MutableRefObject<HTMLTextAreaElement | null>;
  readonly requiresModelSelection: boolean;
  /** The thread's MCP card has a row that is neither connected nor skipped. */
  readonly mcpSendBlocked: boolean;
  readonly showMcpCard: () => void;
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
}

const EMPTY_ID_SET: ReadonlySet<string> = new Set();

export function useSessionComposer(params: UseSessionComposerParams) {
  const {
    api,
    desktop,
    workspaceId,
    selectedSession,
    composerDraft,
    setComposerDraft,
    composerDraftRef,
    readComposerEditCount,
    flushComposerDraft,
    clearComposerDraftForSubmit,
    composerRef,
    requiresModelSelection,
    mcpSendBlocked,
    showMcpCard,
    openTreeModal,
    handleMentionKeyDown,
    handleSlashKeyDown,
    newThreadComposerRef,
    appendNewThreadAttachment,
    onNewThreadComposerError,
    annotations,
    openQuestion,
    answerCard,
  } = params;
  const { snapshot } = desktop;
  const runStateAction = useStateActionRunner(desktop);

  // Attachments optimistically hidden while their submit is in flight. Scoped to the
  // submitted ids (not a blanket flag) because the submit IPC resolves only after the
  // whole agent turn finishes; a blanket flag hid every attachment added mid-run.
  const [submittedAttachmentIds, setSubmittedAttachmentIds] =
    useState<ReadonlySet<string>>(EMPTY_ID_SET);
  const snapshotAttachments = snapshot?.composerAttachments ?? [];
  const composerAttachments =
    submittedAttachmentIds.size === 0
      ? snapshotAttachments
      : snapshotAttachments.filter((attachment) => !submittedAttachmentIds.has(attachment.id));

  const clearSubmittedAttachmentIds = (submittedIds: ReadonlySet<string>) => {
    // Only clear this submit's ids; a newer overlapping submit may own the state now.
    setSubmittedAttachmentIds((current) => (current === submittedIds ? EMPTY_ID_SET : current));
  };

  const target = () =>
    workspaceId && selectedSession ? { workspaceId, sessionId: selectedSession.id } : undefined;

  // The thread shown now. An add that finishes reading files after a switch goes to the thread
  // main has selected then, so its feedback must go there too.
  const latestTargetRef = useRef<WorkspaceSessionTarget | undefined>(undefined);
  const selectedSessionId = selectedSession?.id;
  useLayoutEffect(() => {
    latestTargetRef.current =
      workspaceId && selectedSessionId ? { workspaceId, sessionId: selectedSessionId } : undefined;
    setWindowError(undefined);
  }, [workspaceId, selectedSessionId]);

  // Errors the window sets itself live here, not in the pushed snapshot, so a push cannot clear them.
  const [windowError, setWindowError] = useState<
    { readonly sessionKey: string; readonly message: string } | undefined
  >(undefined);
  const [answering, setAnswering] = useState<
    { readonly sessionKey: string; readonly key: string } | undefined
  >();
  // Each thread's draft as last shown here: a thread that is not shown cannot change its draft in this window.
  const shownDraftsRef = useRef(new Map<string, string>());
  useEffect(() => {
    if (workspaceId && selectedSessionId) {
      shownDraftsRef.current.set(`${workspaceId}:${selectedSessionId}`, composerDraft);
    }
  }, [workspaceId, selectedSessionId, composerDraft]);
  const targetKey = (sessionTarget: WorkspaceSessionTarget) =>
    `${sessionTarget.workspaceId}:${sessionTarget.sessionId}`;
  const showWindowError = (sessionTarget: WorkspaceSessionTarget | undefined, message: string) => {
    if (!sessionTarget) return;
    setWindowError({ sessionKey: targetKey(sessionTarget), message });
  };
  const clearWindowError = (sessionTarget: WorkspaceSessionTarget) => {
    setWindowError((current) =>
      current?.sessionKey === targetKey(sessionTarget) ? undefined : current,
    );
  };
  const windowComposerError =
    windowError &&
    workspaceId &&
    selectedSessionId &&
    windowError.sessionKey === `${workspaceId}:${selectedSessionId}`
      ? windowError.message
      : undefined;

  const sendSeqRef = useRef(0);
  const rollbackRef = useRef<
    { sessionKey: string; seq: number; text: string; editCount: number } | undefined
  >(undefined);
  const restoreSentText = (sessionKey: string, seq: number, text: string) => {
    if (text === "") return;
    const current = composerDraftRef.current;
    const last = rollbackRef.current;
    const olderRollback =
      last !== undefined &&
      last.sessionKey === sessionKey &&
      last.seq < seq &&
      last.editCount === readComposerEditCount() &&
      current === last.text;
    if (current !== "" && !olderRollback) return;
    setComposerDraft(text);
    rollbackRef.current = { sessionKey, seq, text, editCount: readComposerEditCount() };
  };

  // Sends to a thread that was not running, until the thread shows running (then the send ends
  // its pending state early, so follow-ups and Stop work while the turn runs).
  const sendReleases = useRef(
    new Map<string, { workspaceId: string; sessionId: string; release: () => void }>(),
  );
  useEffect(() => {
    for (const [key, entry] of sendReleases.current) {
      const session = snapshot?.workspaces
        .find((workspace) => workspace.id === entry.workspaceId)
        ?.sessions.find((candidate) => candidate.id === entry.sessionId);
      if (session?.status === "running") {
        sendReleases.current.delete(key);
        entry.release();
      }
    }
  }, [snapshot]);

  const stopCurrentRun = () => {
    const sessionTarget = target();
    if (!api || !sessionTarget || selectedSession?.status !== "running") return;
    void runStateAction({
      key: composerStopKey(sessionTarget.workspaceId, sessionTarget.sessionId),
      label: "Stopping...",
      run: () => api.cancelCurrentRun(),
    }).catch(logUnexpectedActionError);
  };

  const submitComposerDraft = (options: { readonly deliverAs?: "steer" | "followUp" } = {}) => {
    const sessionTarget = target();
    if (!api || !selectedSession || !sessionTarget) {
      return;
    }
    if (answering?.sessionKey === targetKey(sessionTarget) && isActionPending(answering.key)) {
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
      setAnswering({ sessionKey: sendKey, key: openQuestion.key });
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
            } else if (shownDraftsRef.current.get(sendKey) === sent) {
              shownDraftsRef.current.set(sendKey, "");
              void api.updateComposerDraft("", sessionTarget).catch(logUnexpectedActionError);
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
    if (mcpSendBlocked) {
      showMcpCard();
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
    const sendSeq = ++sendSeqRef.current;
    const sendSessionKey = targetKey(sessionTarget);
    const startedRunning = selectedSession.status === "running";
    const sendAttachments = composerAttachments;
    let sentAnnotations: ReturnType<TranscriptAnnotations["take"]> | null = null;
    let text = previousDraft;
    let submittedIds: ReadonlySet<string> = EMPTY_ID_SET;
    let sendRelease: (() => void) | undefined;
    // Everything that changes the composer happens inside run, so a skipped start changes nothing.
    void runStateAction({
      key,
      label: "Sending...",
      run: (release) => {
        // A slash command or a shell command keeps the annotations for the next message rather
        // than breaking the command.
        sentAnnotations =
          previousDraft.trimStart().startsWith("/") || isShellCommand ? null : annotations.take();
        text = sentAnnotations?.taken.length
          ? formatAnnotatedPrompt(sentAnnotations.taken, previousDraft)
          : previousDraft;
        clearComposerDraftForSubmit();
        // A shell command leaves the attachments for the next message.
        submittedIds = new Set(
          isShellCommand ? [] : sendAttachments.map((attachment) => attachment.id),
        );
        if (submittedIds.size > 0) {
          setSubmittedAttachmentIds(submittedIds);
        }
        if (!startedRunning) {
          sendRelease = release;
          sendReleases.current.set(key, { ...sessionTarget, release });
        }
        return api.submitComposer(
          text,
          startedRunning ? { deliverAs: options.deliverAs ?? "followUp" } : undefined,
        );
      },
    })
      .then((outcome) => {
        if (sendRelease && sendReleases.current.get(key)?.release === sendRelease) {
          sendReleases.current.delete(key);
        }
        if (outcome.kind === "skipped") {
          return;
        }
        const nextState = outcome.state;
        if (!nextState) {
          restoreSentText(sendSessionKey, sendSeq, previousDraft);
          sentAnnotations?.undo();
          clearSubmittedAttachmentIds(submittedIds);
          return;
        }
        // A failed send hands the text back as the draft; give back the annotations and the
        // typed text rather than their formatted blocks.
        const returnedToComposer =
          sentAnnotations?.taken.length && nextState.composerDraft === text;
        if (returnedToComposer) sentAnnotations?.undo();
        // Puts the text back unless the user typed meanwhile or a newer send's text is back.
        restoreSentText(
          sendSessionKey,
          sendSeq,
          returnedToComposer ? previousDraft : nextState.composerDraft,
        );
        clearSubmittedAttachmentIds(submittedIds);
      })
      .catch(logUnexpectedActionError);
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
    const sessionTarget = target();
    if (!api || !sessionTarget) {
      return;
    }
    void runStateAction({
      key: composerRemoveAttachmentKey(
        sessionTarget.workspaceId,
        sessionTarget.sessionId,
        attachmentId,
      ),
      label: "Removing attachment...",
      run: () => api.removeComposerAttachment(attachmentId),
    }).catch(logUnexpectedActionError);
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
    const sessionTarget = latestTargetRef.current;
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
    answering && workspaceId && answering.sessionKey === `${workspaceId}:${selectedSessionId}`
      ? answering.key
      : undefined;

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
  };
}
