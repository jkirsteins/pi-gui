import type { BillingType } from "@pi-gui/session-driver/billing";
import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type {
  CreateScheduledTaskInput,
  SessionRecord,
  WorkspaceRecord,
} from "../../contracts/desktop-state";
import type { PiDesktopApi } from "../../contracts/ipc";
import type { ThreadCard } from "../../contracts/workflow-cards";
import type { CardAnswer, CardSettled } from "../features/extensions/question-card";
import type { ScheduledEditorState } from "../features/scheduled-tasks/scheduled-task-editor";
import {
  hostUiResponseKey,
  mentionExtensionKey,
  scheduledTaskSaveKey,
  SCHEDULED_TASK_INTERVIEW_KEY,
  sessionModelKey,
  sessionThinkingKey,
  threadComposerScope,
} from "./actions/action-keys";
import type { HeldModel, HeldThinking } from "./actions/pending-values";
import type { PickerKind } from "../../contracts/extension-flags";
import {
  dismissAction,
  isActionPending,
  logUnexpectedActionError,
  type RunStateAction,
} from "./actions/use-desktop-actions";

type HostUiResponse =
  | { readonly requestId: string; readonly value: string }
  | { readonly requestId: string; readonly confirmed: boolean }
  | { readonly requestId: string; readonly cancelled: true };

interface UseAppActionsParams {
  readonly api: PiDesktopApi | undefined;
  readonly runStateAction: RunStateAction;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedSession: SessionRecord | undefined;
  readonly scheduledEditor: ScheduledEditorState | null;
  readonly setScheduledEditor: Dispatch<SetStateAction<ScheduledEditorState | null>>;
  readonly focusComposer: () => void;
}

const PICKER_ACTIONS = {
  model: {
    key: sessionModelKey,
    label: "Changing model...",
    onDefault: { modelIsDefault: true },
  },
  effort: {
    key: sessionThinkingKey,
    label: "Changing thinking level...",
    onDefault: { thinkingIsDefault: true },
  },
} as const;

/** The part of a picker change that all three share; its value shows until it lands. */
function pickerAction(picker: PickerKind, workspaceId: string, sessionId: string) {
  const { key, label } = PICKER_ACTIONS[picker];
  return { key: key(workspaceId, sessionId), label, replacePending: true };
}

export function useAppActions(params: UseAppActionsParams) {
  const {
    api,
    runStateAction,
    selectedWorkspace,
    selectedSession,
    scheduledEditor,
    setScheduledEditor,
    focusComposer,
  } = params;
  const workspaceId = selectedWorkspace?.id;
  const sessionId = selectedSession?.id;

  // Runs a picker change for the selected thread, when there is one.
  const onThread = useCallback(
    (change: (api: PiDesktopApi, workspaceId: string, sessionId: string) => Promise<unknown>) => {
      if (!api || !workspaceId || !sessionId) {
        return;
      }
      void change(api, workspaceId, sessionId).catch(logUnexpectedActionError);
    },
    [api, workspaceId, sessionId],
  );

  const setSessionModel = useCallback(
    (provider: string, modelId: string, billing?: BillingType) => {
      onThread((api, workspaceId, sessionId) =>
        runStateAction({
          ...pickerAction("model", workspaceId, sessionId),
          value: { provider, modelId, billing, modelIsDefault: false },
          run: () => api.setSessionModel(workspaceId, sessionId, provider, modelId, billing),
        }),
      );
    },
    [onThread, runStateAction],
  );

  const setSessionThinking = useCallback(
    (level: string) => {
      onThread((api, workspaceId, sessionId) =>
        runStateAction({
          ...pickerAction("effort", workspaceId, sessionId),
          value: { thinkingLevel: level, thinkingIsDefault: false },
          run: () =>
            api.setSessionThinkingLevel(
              workspaceId,
              sessionId,
              level as NonNullable<RuntimeSnapshot["settings"]["defaultThinkingLevel"]>,
            ),
        }),
      );
    },
    [onThread, runStateAction],
  );

  const setSessionDefault = useCallback(
    (picker: PickerKind) => {
      onThread((api, workspaceId, sessionId) =>
        runStateAction({
          ...pickerAction(picker, workspaceId, sessionId),
          value: PICKER_ACTIONS[picker].onDefault,
          run: () => api.setSessionDefault(workspaceId, sessionId, picker),
        }),
      );
    },
    [onThread, runStateAction],
  );

  const respondToDialog = useCallback(
    (card: ThreadCard, response: HostUiResponse) => {
      if (!api) {
        return;
      }
      const { workspaceId: ownerWorkspaceId, sessionId: ownerSessionId } = card.owner;
      void runStateAction({
        key: hostUiResponseKey(ownerWorkspaceId, ownerSessionId, response.requestId),
        label: "Answering...",
        run: () => api.respondToHostUiRequest(ownerWorkspaceId, ownerSessionId, response),
      })
        .then((outcome) => {
          if (outcome.kind === "succeeded") {
            focusComposer();
          }
        })
        .catch(logUnexpectedActionError);
    },
    [api, runStateAction, focusComposer],
  );

  const answerCard = useCallback(
    async (card: ThreadCard, compose: () => CardAnswer): Promise<CardSettled | undefined> => {
      if (!api) {
        return undefined;
      }
      const { workspaceId: ownerWorkspaceId, sessionId: ownerSessionId } = card.owner;
      return runStateAction({
        key: hostUiResponseKey(ownerWorkspaceId, ownerSessionId, card.dialog.requestId),
        label: "Answering...",
        run: () =>
          api.answerQuestionCard(ownerWorkspaceId, ownerSessionId, {
            requestId: card.dialog.requestId,
            ...compose(),
          }),
      })
        .then((outcome) => {
          if (outcome.kind === "skipped") return undefined;
          if (!outcome.error) focusComposer();
          const key = `${ownerWorkspaceId}:${ownerSessionId}`;
          const open = outcome.state?.sessionExtensionUiBySession[key]?.pendingDialogs;
          return {
            error: outcome.error,
            cardOpen: Boolean(open?.some((dialog) => dialog.requestId === card.dialog.requestId)),
            failedIds: outcome.state?.failedMessages.map((message) => message.id),
          };
        })
        .catch((error) => {
          logUnexpectedActionError(error);
          return undefined;
        });
    },
    [api, runStateAction, focusComposer],
  );

  const createScheduledTaskWithPi = useCallback(() => {
    if (!api) {
      return;
    }
    void runStateAction({
      key: SCHEDULED_TASK_INTERVIEW_KEY,
      label: "Starting interview...",
      run: () => api.beginScheduledTaskInterview(),
    }).catch(logUnexpectedActionError);
  }, [api, runStateAction]);

  const editedTaskId = scheduledEditor?.mode === "edit" ? scheduledEditor.taskId : undefined;
  const scheduledSaveKey = scheduledTaskSaveKey(editedTaskId);

  const submitScheduledTask = useCallback(
    (input: CreateScheduledTaskInput) => {
      if (!api) {
        return;
      }
      const editorAtSubmit = scheduledEditor;
      void runStateAction({
        key: scheduledTaskSaveKey(editedTaskId),
        label: editedTaskId ? "Saving scheduled task..." : "Creating scheduled task...",
        run: () =>
          editedTaskId
            ? api.updateScheduledTask(editedTaskId, input)
            : api.createScheduledTask(input),
      })
        .then((outcome) => {
          if (outcome.kind === "succeeded") {
            setScheduledEditor((current) => (current === editorAtSubmit ? null : current));
          }
        })
        .catch(logUnexpectedActionError);
    },
    [api, runStateAction, editedTaskId, scheduledEditor, setScheduledEditor],
  );

  const closeScheduledEditor = useCallback(() => {
    if (isActionPending(scheduledSaveKey)) {
      return;
    }
    dismissAction(scheduledSaveKey);
    setScheduledEditor(null);
  }, [scheduledSaveKey, setScheduledEditor]);

  const openScheduledEditor = useCallback(
    (next: ScheduledEditorState) => {
      if (scheduledEditor && isActionPending(scheduledSaveKey)) {
        return;
      }
      setScheduledEditor(next);
    },
    [scheduledEditor, scheduledSaveKey, setScheduledEditor],
  );

  const enableMentionExtension = useCallback(
    (filePath: string) => {
      if (!api || !workspaceId || !sessionId) {
        return Promise.resolve();
      }
      return runStateAction({
        key: mentionExtensionKey(threadComposerScope(workspaceId, sessionId)),
        label: "Enabling extension...",
        run: () => api.setExtensionEnabled(workspaceId, filePath, true),
      }).then((outcome) => {
        if (outcome.kind !== "succeeded") {
          throw new Error("The extension was not enabled.");
        }
      });
    },
    [api, runStateAction, workspaceId, sessionId],
  );

  return {
    setSessionModel,
    setSessionThinking,
    setSessionDefault,
    respondToDialog,
    answerCard,
    createScheduledTaskWithPi,
    submitScheduledTask,
    closeScheduledEditor,
    openScheduledEditor,
    enableMentionExtension,
    scheduledSaveKey,
  };
}
