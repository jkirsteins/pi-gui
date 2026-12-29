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
import type { CardAnswer } from "../features/extensions/question-card";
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

  // The part of a picker change that all three share; the picked value shows until it lands.
  const pickerRequest = useCallback(
    (picker: PickerKind, value: HeldModel | HeldThinking) => {
      if (!api || !workspaceId || !sessionId) {
        return undefined;
      }
      const { key, label } = PICKER_ACTIONS[picker];
      return {
        api,
        ids: [workspaceId, sessionId] as const,
        action: { key: key(workspaceId, sessionId), label, value, replacePending: true },
      };
    },
    [api, workspaceId, sessionId],
  );

  const setSessionModel = useCallback(
    (provider: string, modelId: string, billing?: BillingType) => {
      const request = pickerRequest("model", {
        provider,
        modelId,
        billing,
        modelIsDefault: false,
      });
      if (!request) {
        return;
      }
      void runStateAction({
        ...request.action,
        run: () => request.api.setSessionModel(...request.ids, provider, modelId, billing),
      }).catch(logUnexpectedActionError);
    },
    [pickerRequest, runStateAction],
  );

  const setSessionThinking = useCallback(
    (level: string) => {
      const request = pickerRequest("effort", { thinkingLevel: level, thinkingIsDefault: false });
      if (!request) {
        return;
      }
      void runStateAction({
        ...request.action,
        run: () =>
          request.api.setSessionThinkingLevel(
            ...request.ids,
            level as NonNullable<RuntimeSnapshot["settings"]["defaultThinkingLevel"]>,
          ),
      }).catch(logUnexpectedActionError);
    },
    [pickerRequest, runStateAction],
  );

  const setSessionDefault = useCallback(
    (picker: PickerKind) => {
      const request = pickerRequest(picker, PICKER_ACTIONS[picker].onDefault);
      if (!request) {
        return;
      }
      void runStateAction({
        ...request.action,
        run: () => request.api.setSessionDefault(...request.ids, picker),
      }).catch(logUnexpectedActionError);
    },
    [pickerRequest, runStateAction],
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
    async (card: ThreadCard, answer: CardAnswer): Promise<boolean> => {
      if (!api) {
        return false;
      }
      const { workspaceId: ownerWorkspaceId, sessionId: ownerSessionId } = card.owner;
      return runStateAction({
        key: hostUiResponseKey(ownerWorkspaceId, ownerSessionId, card.dialog.requestId),
        label: "Answering...",
        run: () =>
          api.answerQuestionCard(ownerWorkspaceId, ownerSessionId, {
            requestId: card.dialog.requestId,
            ...answer,
          }),
      })
        .then((outcome) => {
          if (outcome.kind !== "succeeded") return false;
          focusComposer();
          const open =
            outcome.state.sessionExtensionUiBySession[`${ownerWorkspaceId}:${ownerSessionId}`]
              ?.pendingDialogs ?? [];
          return !open.some((dialog) => dialog.requestId === card.dialog.requestId);
        })
        .catch((error) => {
          logUnexpectedActionError(error);
          return false;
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
