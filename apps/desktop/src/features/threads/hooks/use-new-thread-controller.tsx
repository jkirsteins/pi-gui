import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type SetStateAction,
} from "react";
import { parseShellCommand, shellDraftMode } from "@pi-gui/session-driver";
import type { ExtensionFlagValues } from "@pi-gui/session-driver";
import {
  type AppView,
  type ComposerAttachment,
  type DesktopAppState,
  type NewThreadEnvironment,
  type StartThreadInput,
  type WorkspaceRecord,
} from "../../../../contracts/desktop-state";
import { acceptComposerAttachments } from "../../../../contracts/composer-attachments";
import {
  composerAuthKey,
  mentionExtensionKey,
  newThreadComposerScope,
  newThreadStartKey,
} from "../../../app/actions/action-keys";
import {
  dismissAction,
  logUnexpectedActionError,
  usePendingKeys,
  useStateActionRunner,
  type StateActionDeps,
} from "../../../app/actions/use-desktop-actions";
import type { SwitchView } from "../../../app/actions/view-switch";
import {
  extractFilesFromDataTransfer,
  extractImageFilesFromClipboardData,
  readComposerAttachmentsFromFiles,
} from "../../conversation/composer-attachments";
import { buildModelOptions, parseTreeComposerCommand } from "../../conversation/composer-commands";
import type { PiDesktopApi } from "../../../../contracts/ipc";
import { deriveModelOnboardingState } from "../../settings/model-onboarding";
import { getEffectiveModelRuntime } from "../../settings/model-settings";
import type { SettingsSection } from "../../settings/settings-view";
import { useMentionMenu } from "../../conversation/hooks/use-mention-menu";
import { useSlashMenu } from "../../conversation/hooks/use-slash-menu";
import { resolveRepoWorkspaceId } from "../../../../contracts/workspace-roots";
import { TASK_KIND_FLAG } from "../../../../contracts/extension-flags";
import { pickerFlags } from "../picker-flags";
import { usePromptRefine } from "./use-prompt-refine";
import { showsTaskKindChoice, type TaskKind } from "../task-kind-choice";

interface UseNewThreadControllerParams {
  readonly api: PiDesktopApi | undefined;
  readonly snapshot: DesktopAppState | null;
  /** The app's state and optimistic updates, for the start action's runner. */
  readonly desktop: StateActionDeps;
  readonly rootWorkspace: WorkspaceRecord | undefined;
  readonly rootWorkspaceOptions: readonly WorkspaceRecord[];
  readonly visibleWorkspaces: readonly WorkspaceRecord[];
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly openSettings: (workspaceId?: string, section?: SettingsSection) => void;
  readonly switchView: SwitchView;
  readonly flushComposerDraft: () => void;
}

export function useNewThreadController(params: UseNewThreadControllerParams) {
  const {
    api,
    snapshot,
    desktop,
    rootWorkspace,
    rootWorkspaceOptions,
    visibleWorkspaces,
    selectedWorkspace,
    openSettings,
    switchView,
    flushComposerDraft,
  } = params;
  const runStateAction = useStateActionRunner(desktop);

  const [pendingWorkspaceId, setPendingWorkspaceId] = useState("");
  const [rootWorkspaceId, setRootWorkspaceId] = useState("");
  const [environmentChoice, setEnvironment] = useState<NewThreadEnvironment>("worktree");
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<readonly ComposerAttachment[]>([]);
  const [provider, setProvider] = useState<string | undefined>();
  const [modelId, setModelId] = useState<string | undefined>();
  const [thinkingLevel, setThinkingLevel] = useState<string | undefined>();
  // Flag edits on this surface, laid over the workspace's remembered defaults.
  const [extensionFlagEdits, setExtensionFlagEdits] = useState<ExtensionFlagValues>({});
  const [taskKind, setTaskKind] = useState<TaskKind>("spec");
  const [composerError, setComposerError] = useState<string | undefined>();
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const previousActiveViewRef = useRef<AppView | null>(null);
  // Set while an in-app open is switching to New thread, so its chosen folder
  // is not replaced by the selected one when the view change arrives.
  const openedInAppRef = useRef(false);

  const workspace =
    rootWorkspaceOptions.find((entry) => entry.id === rootWorkspaceId) ?? rootWorkspaceOptions[0];
  const canUseWorktree = workspace?.isGitRepository ?? false;
  const environment: NewThreadEnvironment = canUseWorktree ? environmentChoice : "local";
  const runtime = snapshot ? getEffectiveModelRuntime(snapshot, workspace) : undefined;
  const defaultEnabled = buildModelOptions(runtime).some(
    (m) =>
      m.providerId === runtime?.settings.defaultProvider &&
      m.modelId === runtime?.settings.defaultModelId,
  );
  const resolvedProvider =
    provider ?? (defaultEnabled ? runtime?.settings.defaultProvider : undefined);
  const resolvedModelId =
    modelId ?? (defaultEnabled ? runtime?.settings.defaultModelId : undefined);
  const resolvedThinkingLevel = thinkingLevel ?? runtime?.settings.defaultThinkingLevel;
  const workspaceFlagDefaults = workspace
    ? snapshot?.extensionFlagsByWorkspace[workspace.id]
    : undefined;
  const extensionFlags = useMemo(
    () => ({ ...workspaceFlagDefaults, ...extensionFlagEdits }),
    [workspaceFlagDefaults, extensionFlagEdits],
  );
  const taskKindChoiceShown = showsTaskKindChoice({
    environment,
    usesOpenSpec: workspace?.usesOpenSpec ?? false,
    runtime,
  });
  const setExtensionFlag = useCallback((name: string, value: boolean | string) => {
    setExtensionFlagEdits((current) => ({ ...current, [name]: value }));
  }, []);
  const flagControls = useMemo(
    () => ({
      extensionFlags,
      onSetExtensionFlag: setExtensionFlag,
      showTaskKindChoice: taskKindChoiceShown,
      taskKind,
      onSelectTaskKind: setTaskKind,
    }),
    [extensionFlags, setExtensionFlag, taskKind, taskKindChoiceShown],
  );
  const modelOnboarding = deriveModelOnboardingState(runtime, {
    provider: resolvedProvider,
    modelId: resolvedModelId,
  });

  const focusComposer = useCallback(() => {
    window.requestAnimationFrame(() => {
      composerRef.current?.focus();
    });
  }, []);

  const updatePrompt = useCallback((value: SetStateAction<string>) => {
    setComposerError(undefined);
    setPrompt(value);
  }, []);

  const promptRefine = usePromptRefine({
    api,
    workspaceId: workspace?.id,
    prompt,
    setPrompt,
    setComposerError,
  });
  const resetPromptRefine = promptRefine.reset;

  const addAttachments = useCallback(
    (files: File[]) => {
      void readComposerAttachmentsFromFiles(files, attachments)
        .then((added) => {
          if (added.length === 0) {
            return;
          }
          setAttachments((current) => {
            const accepted = acceptComposerAttachments(current, added);
            if (!accepted.ok) {
              setComposerError(accepted.error.message);
              return current;
            }
            setComposerError(undefined);
            return [...current, ...accepted.attachments];
          });
        })
        .catch((error: unknown) => {
          setComposerError(error instanceof Error ? error.message : String(error));
        });
    },
    [attachments],
  );

  const removeAttachment = useCallback((attachmentId: string) => {
    setAttachments((current) => current.filter((attachment) => attachment.id !== attachmentId));
  }, []);

  const appendAttachment = useCallback((attachment: ComposerAttachment) => {
    setAttachments((current) => {
      const accepted = acceptComposerAttachments(current, [attachment]);
      if (!accepted.ok) {
        setComposerError(accepted.error.message);
        return current;
      }
      setComposerError(undefined);
      return [...current, ...accepted.attachments];
    });
  }, []);

  // Each fresh New thread surface gets a generation, so a start still in flight from an
  // earlier surface neither blocks nor clears what the user types into this one.
  const surfaceGenerationRef = useRef(0);
  const resetSurface = useCallback(
    (workspaceId?: string) => {
      surfaceGenerationRef.current += 1;
      const nextWorkspaceId =
        (workspaceId &&
          (rootWorkspaceOptions.find((w) => w.id === workspaceId)?.id ||
            (snapshot ? resolveRepoWorkspaceId(snapshot.workspaces, workspaceId) : undefined))) ||
        rootWorkspace?.id ||
        visibleWorkspaces[0]?.id ||
        "";
      if (nextWorkspaceId) {
        setRootWorkspaceId(nextWorkspaceId);
      }
      setEnvironment("worktree");
      setPrompt("");
      setAttachments([]);
      setProvider(undefined);
      setModelId(undefined);
      setThinkingLevel(undefined);
      setExtensionFlagEdits({});
      setTaskKind("spec");
      setComposerError(undefined);
      resetPromptRefine();
    },
    [resetPromptRefine, rootWorkspace?.id, rootWorkspaceOptions, snapshot, visibleWorkspaces],
  );

  const openSurface = useCallback(
    (workspaceId?: string) => {
      // Save the outgoing conversation before the new-thread flow can change its selection.
      flushComposerDraft();
      setPendingWorkspaceId("");
      resetSurface(workspaceId);
      openedInAppRef.current = true;
      switchView("new-thread");
    },
    [flushComposerDraft, resetSurface, switchView],
  );

  const selectWorkspace = useCallback((workspaceId: string) => {
    setPendingWorkspaceId("");
    setRootWorkspaceId(workspaceId);
    setEnvironment("worktree");
    setAttachments([]);
    setProvider(undefined);
    setModelId(undefined);
    setThinkingLevel(undefined);
    setExtensionFlagEdits({});
    setTaskKind("spec");
    setComposerError(undefined);
  }, []);

  const slashMenu = useSlashMenu({
    composerDraft: prompt,
    setComposerDraft: updatePrompt,
    selectedRuntime: runtime,
    selectedModelRuntime: runtime,
    sessionCommands: [],
    commandCompatibility: [],
    selectedSessionKey: `new-thread:${workspace?.id ?? ""}`,
    selectedSession: undefined,
    selectedWorkspace: workspace,
    isRunning: false,
    api,
    runStateAction,
    authActionKey: composerAuthKey(newThreadComposerScope(workspace?.id ?? "")),
    focusComposer,
    openSettings,
    allowTreeCommand: false,
    immediateCommandMode: "prefill",
    onSelectModelOption: (nextProvider, nextModelId) => {
      setProvider(nextProvider);
      setModelId(nextModelId);
    },
    onSelectThinkingOption: setThinkingLevel,
    onSelectLoginProvider: (providerId) => {
      if (!api || !workspace) {
        return;
      }
      void runStateAction({
        key: composerAuthKey(newThreadComposerScope(workspace.id)),
        label: "Signing in...",
        run: () => api.loginProvider(workspace.id, providerId),
      }).catch(logUnexpectedActionError);
    },
    onSelectLogoutProvider: (providerId) => {
      if (!api || !workspace) {
        return;
      }
      void runStateAction({
        key: composerAuthKey(newThreadComposerScope(workspace.id)),
        label: "Signing out...",
        run: () => api.logoutProvider(workspace.id, providerId),
      }).catch(logUnexpectedActionError);
    },
  });

  const enableMentionExtension = useCallback(
    (filePath: string) => {
      if (!api || !workspace) {
        return Promise.resolve();
      }
      return runStateAction({
        key: mentionExtensionKey(newThreadComposerScope(workspace.id)),
        label: "Enabling extension...",
        run: () => api.setExtensionEnabled(workspace.id, filePath, true),
      }).then((outcome) => {
        if (outcome.kind !== "succeeded") {
          throw new Error("The extension was not enabled.");
        }
      });
    },
    [api, runStateAction, workspace],
  );

  const mentionMenu = useMentionMenu({
    composerDraft: prompt,
    setComposerDraft: setPrompt,
    composerRef,
    workspaceId: workspace?.id,
    runtime,
    api,
    onEnableExtension: enableMentionExtension,
  });

  const startThread = useCallback(() => {
    // The prompt clears only once the thread exists, so a second Enter or click before
    // then would otherwise start the same thread again (a worktree start takes seconds).
    const generation = surfaceGenerationRef.current;
    if (!api) return;
    if (!rootWorkspaceId || (!prompt.trim() && attachments.length === 0)) {
      return;
    }
    if (modelOnboarding.requiresModelSelection) {
      return;
    }
    // `!` with nothing after it has no command to run, and is not a message either.
    if (shellDraftMode(prompt) !== undefined && !parseShellCommand(prompt)) {
      return;
    }
    const treeCommand = parseTreeComposerCommand(prompt);
    if (treeCommand?.type === "error") {
      setComposerError(treeCommand.message);
      return;
    }
    if (treeCommand?.type === "tree") {
      setComposerError("/tree is only available inside an existing session.");
      return;
    }
    const flags = {
      ...(taskKindChoiceShown && taskKind === "plan"
        ? { ...extensionFlags, [TASK_KIND_FLAG]: "plan" }
        : extensionFlags),
      ...pickerFlags({ modelId, thinkingLevel }),
    };
    const input: StartThreadInput = {
      rootWorkspaceId,
      environment,
      prompt,
      attachments,
      provider: resolvedProvider,
      modelId: resolvedModelId,
      thinkingLevel: resolvedThinkingLevel,
      ...(Object.keys(flags).length > 0 ? { extensionFlags: flags } : {}),
    };
    const key = newThreadStartKey(generation);
    void runStateAction({ key, label: "Starting thread...", run: () => api.startThread(input) })
      .then((outcome) => {
        if (outcome.kind === "skipped") return;
        if (outcome.kind === "failed") {
          // The thread did not open: keep what the user typed and show why next to it.
          dismissAction(key);
          if (surfaceGenerationRef.current !== generation) return;
          setComposerError(outcome.error);
          return;
        }
        if (surfaceGenerationRef.current !== generation) return;
        setPrompt("");
        setAttachments([]);
        setProvider(undefined);
        setModelId(undefined);
        setThinkingLevel(undefined);
        setExtensionFlagEdits({});
        setTaskKind("spec");
        setEnvironment("worktree");
        resetPromptRefine();
      })
      .catch(logUnexpectedActionError);
  }, [
    api,
    attachments,
    environment,
    extensionFlags,
    modelId,
    modelOnboarding.requiresModelSelection,
    prompt,
    resetPromptRefine,
    resolvedModelId,
    resolvedProvider,
    resolvedThinkingLevel,
    rootWorkspaceId,
    runStateAction,
    taskKind,
    taskKindChoiceShown,
    thinkingLevel,
  ]);

  const handleComposerPaste = useCallback(
    (event: ClipboardEvent<HTMLDivElement>) => {
      const files = extractImageFilesFromClipboardData(event.clipboardData);
      if (files.length === 0) {
        return;
      }
      event.preventDefault();
      addAttachments(files);
    },
    [addAttachments],
  );

  const handleComposerDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const files = extractFilesFromDataTransfer(event.dataTransfer);
      if (files.length === 0) {
        return;
      }
      addAttachments(files);
    },
    [addAttachments],
  );

  const handleComposerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (mentionMenu.handleMentionKeyDown(event)) {
        return;
      }

      if (slashMenu.handleSlashKeyDown(event)) {
        return;
      }

      if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
        return;
      }

      event.preventDefault();
      if (!prompt.trim() && attachments.length === 0) {
        return;
      }
      if (modelOnboarding.requiresModelSelection) {
        return;
      }

      startThread();
    },
    [
      api,
      appendAttachment,
      attachments.length,
      mentionMenu,
      modelOnboarding.requiresModelSelection,
      prompt,
      slashMenu,
      startThread,
    ],
  );

  useEffect(() => {
    if (rootWorkspaceOptions.length === 0) {
      setPendingWorkspaceId("");
      setRootWorkspaceId("");
      setEnvironment("worktree");
      setAttachments([]);
      return;
    }
    setRootWorkspaceId((current) =>
      rootWorkspaceOptions.some((w) => w.id === current)
        ? current
        : current || rootWorkspaceOptions[0]?.id || "",
    );
  }, [rootWorkspaceOptions]);

  useEffect(() => {
    if (!snapshot || !pendingWorkspaceId) {
      return;
    }
    const nextRootWorkspaceId = resolveRepoWorkspaceId(snapshot.workspaces, pendingWorkspaceId);
    if (!nextRootWorkspaceId || !rootWorkspaceOptions.some((w) => w.id === nextRootWorkspaceId)) {
      return;
    }
    setRootWorkspaceId(nextRootWorkspaceId);
    setPendingWorkspaceId("");
  }, [pendingWorkspaceId, rootWorkspaceOptions, snapshot]);

  useEffect(() => {
    if (!snapshot) {
      return;
    }
    const entering =
      snapshot.activeView === "new-thread" && previousActiveViewRef.current !== "new-thread";
    // Every way into New thread starts on Spec, including main opening it after an archive.
    if (entering) setTaskKind("spec");
    if (entering && !openedInAppRef.current) {
      const nextRootWorkspaceId = resolveRepoWorkspaceId(
        snapshot.workspaces,
        selectedWorkspace?.id,
      );
      if (nextRootWorkspaceId) {
        setRootWorkspaceId(nextRootWorkspaceId);
      }
    }
    if (snapshot.activeView === "new-thread") openedInAppRef.current = false;
    previousActiveViewRef.current = snapshot.activeView;
  }, [selectedWorkspace?.id, snapshot]);

  const startKey = newThreadStartKey(surfaceGenerationRef.current);
  const starting = usePendingKeys([startKey]).has(startKey);
  const submitControls = useMemo(
    () => ({ onSubmit: startThread, starting }),
    [startThread, starting],
  );

  return useMemo(
    () => ({
      composerRef,
      submitControls,
      workspace,
      runtime,
      rootWorkspaceId,
      environment,
      canUseWorktree,
      prompt,
      attachments,
      composerError,
      promptRefine,
      resolvedProvider,
      resolvedModelId,
      resolvedThinkingLevel,
      flagControls,
      modelOnboarding,
      slashMenu,
      mentionMenu,
      setPrompt,
      setEnvironment,
      setProvider,
      setModelId,
      setThinkingLevel,
      setPendingWorkspaceId,
      selectWorkspace,
      addAttachments,
      removeAttachment,
      appendAttachment,
      handleComposerPaste,
      handleComposerDrop,
      handleComposerKeyDown,
      startThread,
      openSurface,
      resetSurface,
      setComposerError,
    }),
    [
      submitControls,
      workspace,
      runtime,
      rootWorkspaceId,
      environment,
      canUseWorktree,
      prompt,
      attachments,
      composerError,
      promptRefine,
      resolvedProvider,
      resolvedModelId,
      resolvedThinkingLevel,
      flagControls,
      modelOnboarding,
      slashMenu,
      mentionMenu,
      selectWorkspace,
      addAttachments,
      removeAttachment,
      appendAttachment,
      handleComposerPaste,
      handleComposerDrop,
      handleComposerKeyDown,
      startThread,
      openSurface,
      resetSurface,
    ],
  );
}
