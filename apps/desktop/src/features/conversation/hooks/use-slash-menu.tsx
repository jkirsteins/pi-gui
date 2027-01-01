import type { BillingType } from "@pi-gui/session-driver/billing";
import { useStableCallback } from "../../../lib/use-stable-callback";
import { useEffect, useState, type Dispatch, type KeyboardEvent, type SetStateAction } from "react";
import {
  composerSendKey,
  sessionModelKey,
  sessionThinkingKey,
} from "../../../app/actions/action-keys";
import type { HeldModel, HeldThinking } from "../../../app/actions/pending-values";
import {
  logUnexpectedActionError,
  usePendingKeys,
  type RunStateAction,
} from "../../../app/actions/use-desktop-actions";
import type { RuntimeCommandRecord, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type {
  ExtensionCommandCompatibilityRecord,
  SessionRecord,
  WorkspaceRecord,
} from "../../../../contracts/desktop-state";
import {
  buildModelOptions,
  isExactSlashCommand,
  buildSlashCommandSections,
  flattenSlashSections,
  slashOptionEmptyState,
  slashOptionsForCommand,
  type ComposerModelOption,
  type ComposerSlashCommand,
  type ComposerSlashCommandSection,
  type ComposerSlashOptionEmptyState,
  type ComposerSlashOption,
} from "../composer-commands";
import { slashArgument } from "../../../../contracts/model-options";
import { windowCore } from "../../../../contracts/client-core";
import type { PiDesktopApi } from "../../../../contracts/ipc";
import { deriveModelOnboardingState } from "../../settings/model-onboarding";
import type { SettingsSection } from "../../settings/settings-view";

interface ActiveSlashFlow {
  readonly command: ComposerSlashCommand;
}

interface ActiveSlashQuery {
  readonly query: string;
  readonly start: number;
  readonly end: number;
  readonly isPrimary: boolean;
}

export function nextMenuIndex(current: number, delta: number, total: number): number {
  if (!total) {
    return 0;
  }
  return (current + delta + total) % total;
}

function extractActiveSlashQuery(text: string): ActiveSlashQuery | undefined {
  const match = /\/[^\s]*$/.exec(text);
  if (!match || match.index < 0) {
    return undefined;
  }

  const query = match[0];
  const start = match.index;
  const prefix = text.slice(0, start);
  return {
    query,
    start,
    end: start + query.length,
    isPrimary: prefix.trim().length === 0,
  };
}

interface UseSlashMenuParams {
  readonly composerDraft: string;
  readonly setComposerDraft: Dispatch<SetStateAction<string>>;
  readonly selectedRuntime: RuntimeSnapshot | undefined;
  readonly selectedModelRuntime: RuntimeSnapshot | undefined;
  readonly sessionCommands: readonly RuntimeCommandRecord[];
  readonly commandCompatibility: readonly ExtensionCommandCompatibilityRecord[];
  readonly selectedSessionKey: string;
  readonly selectedSession: SessionRecord | undefined;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly isRunning: boolean;
  readonly api: PiDesktopApi | undefined;
  readonly runStateAction: RunStateAction;
  readonly authActionKey: string;
  readonly focusComposer: () => void;
  readonly openSettings: (workspaceId?: string, section?: SettingsSection) => void;
  readonly allowTreeCommand?: boolean;
  readonly immediateCommandMode?: "submit" | "prefill";
  readonly onRunTreeCommand?: () => void;
  readonly onSelectModelOption?: (provider: string, modelId: string, billing?: BillingType) => void;
  readonly onSelectThinkingOption?: (level: string) => void;
  readonly onSelectLoginProvider?: (providerId: string) => void;
  readonly onSelectLogoutProvider?: (providerId: string) => void;
}

export interface SlashMenuState {
  readonly slashSections: readonly ComposerSlashCommandSection[];
  readonly slashSuggestions: readonly ComposerSlashCommand[];
  readonly showSlashMenu: boolean;
  readonly showSlashOptionMenu: boolean;
  readonly selectedSlashCommand: ComposerSlashCommand | undefined;
  readonly selectedSlashOption: ComposerSlashOption | undefined;
  readonly slashOptions: readonly ComposerSlashOption[];
  readonly slashOptionEmptyState: ComposerSlashOptionEmptyState | undefined;
  readonly activeSlashFlow: ActiveSlashFlow | undefined;
  readonly activeSlashOptionCommand: ComposerSlashCommand | undefined;
  readonly resetSlashUi: () => void;
  readonly applySlashCommandSelection: (
    command: ComposerSlashCommand,
    mode: "click" | "tab" | "enter",
  ) => void;
  readonly applySlashOptionSelection: (option: ComposerSlashOption) => void;
  readonly handleSlashKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  readonly slashOptionsDisabled: boolean;
  readonly fillComposerFromSlash: (draft: string, options?: { suppressMenu?: boolean }) => void;
}

export function useSlashMenu(params: UseSlashMenuParams): SlashMenuState {
  const {
    composerDraft,
    setComposerDraft,
    selectedRuntime,
    selectedModelRuntime,
    sessionCommands,
    commandCompatibility,
    selectedSessionKey,
    selectedSession,
    selectedWorkspace,
    isRunning,
    api,
    runStateAction,
    authActionKey,
    focusComposer,
    openSettings,
    allowTreeCommand = true,
    immediateCommandMode = "submit",
    onRunTreeCommand,
    onSelectModelOption,
    onSelectThinkingOption,
    onSelectLoginProvider,
    onSelectLogoutProvider,
  } = params;

  const [slashIndex, setSlashIndex] = useState(0);
  const [slashOptionIndex, setSlashOptionIndex] = useState(0);
  const [activeSlashFlow, setActiveSlashFlow] = useState<ActiveSlashFlow | undefined>();
  const [slashMenuSuppressedDraft, setSlashMenuSuppressedDraft] = useState("");

  const activeSlashQuery = extractActiveSlashQuery(composerDraft);
  const slashQuery = activeSlashQuery?.query ?? "";
  const slashSections = activeSlashQuery
    ? buildSlashCommandSections(
        slashQuery,
        selectedRuntime,
        sessionCommands,
        commandCompatibility,
        {
          allowTreeCommand,
        },
      )
    : [];
  const slashSuggestions = flattenSlashSections(slashSections);
  const exactSlashCommand = slashSuggestions.find((cmd) => isExactSlashCommand(slashQuery, cmd));
  const activeSlashOptionCommand =
    activeSlashFlow?.command ??
    (exactSlashCommand?.submitMode === "pick-option" ? exactSlashCommand : undefined);
  const slashOptionKind = activeSlashOptionCommand?.kind;
  const slashOptionsDisabled =
    usePendingKeys(
      slashOptionKind === "login" || slashOptionKind === "logout" ? [authActionKey] : [],
    ).size > 0;
  const showSlashMenu =
    !isRunning &&
    Boolean(activeSlashQuery) &&
    !activeSlashOptionCommand &&
    composerDraft !== slashMenuSuppressedDraft &&
    slashSuggestions.length > 0;
  const selectedSlashCommand = showSlashMenu
    ? slashSuggestions[slashIndex % slashSuggestions.length]
    : undefined;
  const slashOptions =
    activeSlashOptionCommand?.kind === "model"
      ? buildModelOptions(selectedModelRuntime, selectedSession?.config)
      : slashOptionsForCommand(activeSlashOptionCommand, selectedRuntime);
  const activeSlashOptionEmptyState = slashOptionEmptyState(
    activeSlashOptionCommand,
    activeSlashOptionCommand?.kind === "model" ? undefined : selectedRuntime,
  );
  const modelSlashEmptyState =
    activeSlashOptionCommand?.kind === "model" && slashOptions.length === 0
      ? (() => {
          const state = deriveModelOnboardingState(selectedModelRuntime, {
            provider: undefined,
            modelId: undefined,
          });
          return {
            title: state.emptyModelTitle,
            description: state.emptyModelDescription,
          };
        })()
      : undefined;
  const showSlashOptionMenu =
    !isRunning &&
    Boolean(activeSlashOptionCommand) &&
    (slashOptions.length > 0 || Boolean(modelSlashEmptyState ?? activeSlashOptionEmptyState));
  const selectedSlashOption = showSlashOptionMenu
    ? slashOptions[slashOptionIndex % slashOptions.length]
    : undefined;

  useEffect(() => {
    setSlashIndex(0);
  }, [slashQuery]);

  useEffect(() => {
    if (slashMenuSuppressedDraft && composerDraft !== slashMenuSuppressedDraft) {
      setSlashMenuSuppressedDraft("");
    }
  }, [composerDraft, slashMenuSuppressedDraft]);

  useEffect(() => {
    if (!activeSlashQuery) {
      if (!composerDraft.trim() && activeSlashFlow) {
        return;
      }
      setActiveSlashFlow(undefined);
      setSlashOptionIndex(0);
      return;
    }

    if (
      activeSlashFlow?.command &&
      slashQuery.trim().length > activeSlashFlow.command.command.length
    ) {
      setActiveSlashFlow(undefined);
      setSlashOptionIndex(0);
    }
  }, [activeSlashFlow, activeSlashQuery, slashQuery]);

  useEffect(() => {
    setActiveSlashFlow(undefined);
    setSlashOptionIndex(0);
    setSlashMenuSuppressedDraft("");
  }, [selectedSessionKey]);

  const closeSlashOptionMenu = () => {
    setActiveSlashFlow(undefined);
    setSlashOptionIndex(0);
  };

  const resetSlashUi = useStableCallback(() => {
    closeSlashOptionMenu();
    setSlashMenuSuppressedDraft("");
  });

  const fillComposerFromSlash = (draft: string, options?: { suppressMenu?: boolean }) => {
    const nextDraft = activeSlashQuery
      ? `${composerDraft.slice(0, activeSlashQuery.start)}${draft}${composerDraft.slice(activeSlashQuery.end)}`
      : draft;
    setComposerDraft(nextDraft);
    setSlashMenuSuppressedDraft(options?.suppressMenu ? nextDraft : "");
    focusComposer();
  };

  const openSlashOptionMenu = (command: ComposerSlashCommand) => {
    if (!activeSlashQuery?.isPrimary) {
      closeSlashOptionMenu();
      fillComposerFromSlash(command.command);
      return;
    }
    setSlashMenuSuppressedDraft("");
    setActiveSlashFlow({ command });
    setSlashOptionIndex(0);
    setComposerDraft("");
    focusComposer();
  };

  const applySlashCommandSelection = (
    command: ComposerSlashCommand,
    mode: "click" | "tab" | "enter",
  ) => {
    const submitMode = command.submitMode ?? "prefill";
    if (submitMode === "pick-option") {
      openSlashOptionMenu(command);
      return;
    }

    if (!activeSlashQuery?.isPrimary) {
      closeSlashOptionMenu();
      fillComposerFromSlash(submitMode === "prefill" ? command.template : command.command, {
        suppressMenu: true,
      });
      return;
    }

    if (command.kind === "settings" || command.kind === "scoped-models") {
      resetSlashUi();
      setComposerDraft("");
      openSettings(
        selectedWorkspace?.rootWorkspaceId ?? selectedWorkspace?.id,
        command.kind === "scoped-models" ? "models" : undefined,
      );
      return;
    }

    if (command.kind === "tree") {
      resetSlashUi();
      setComposerDraft("");
      onRunTreeCommand?.();
      return;
    }

    if (submitMode === "immediate") {
      if (mode === "enter" && immediateCommandMode === "submit") {
        // The core gives no target while a selection waits for main: the command waits too.
        const target = windowCore.actionTarget(selectedWorkspace?.id, selectedSession?.id);
        if (!api || !target) {
          return;
        }
        resetSlashUi();
        setComposerDraft(command.command);
        void runStateAction({
          key: composerSendKey(target.workspaceId, target.sessionId),
          label: "Sending...",
          beside: true,
          run: () => api.submitComposer(command.command),
        })
          .then((outcome) => {
            if (outcome.kind === "succeeded") {
              setComposerDraft(outcome.state.composerDraft);
            }
          })
          .catch(logUnexpectedActionError);
        return;
      }

      closeSlashOptionMenu();
      fillComposerFromSlash(command.command, { suppressMenu: true });
      return;
    }

    closeSlashOptionMenu();
    fillComposerFromSlash(command.template, { suppressMenu: true });
  };

  const applySlashOptionSelection = (option: ComposerSlashOption) => {
    if (!activeSlashOptionCommand) {
      return;
    }

    // A model or thinking pick replaces a pending one; only sign-in and sign-out wait.
    if (slashOptionsDisabled) {
      return;
    }

    if (!activeSlashQuery?.isPrimary) {
      closeSlashOptionMenu();
      fillComposerFromSlash(`${activeSlashOptionCommand.command} ${slashArgument(option)}`, {
        suppressMenu: true,
      });
      return;
    }

    if (activeSlashOptionCommand.kind === "model") {
      const { providerId, modelId, billing } = option as Partial<ComposerModelOption>;
      if (!providerId) {
        return;
      }
      if (onSelectModelOption) {
        resetSlashUi();
        setComposerDraft("");
        onSelectModelOption(providerId, modelId!, billing);
        return;
      }
      // Refuse before clearing, as the immediate command does: a refused pick changes nothing.
      const target = windowCore.actionTarget(selectedWorkspace?.id, selectedSession?.id);
      if (!target || !api) {
        return;
      }
      resetSlashUi();
      setComposerDraft("");
      // The pick consumed the command text: save the cleared draft now rather than after the
      // debounce, so quitting right away cannot bring "/model" back.
      void runStateAction({
        key: sessionModelKey(target.workspaceId, target.sessionId),
        label: "Changing model...",
        value: {
          provider: providerId,
          modelId: modelId!,
          billing,
          modelIsDefault: false,
        } satisfies HeldModel,
        replacePending: true,
        // Both are sent now, so a newer pick cannot reach main before this one.
        run: async () => {
          const [, state] = await Promise.all([
            api.updateComposerDraft("", target),
            api.setSessionModel(
              target.workspaceId,
              target.sessionId,
              providerId,
              modelId!,
              billing,
            ),
          ]);
          return state;
        },
      }).catch(logUnexpectedActionError);
      return;
    }

    if (activeSlashOptionCommand.kind === "thinking") {
      if (onSelectThinkingOption) {
        resetSlashUi();
        setComposerDraft("");
        onSelectThinkingOption(option.value);
        return;
      }
      // Refuse before clearing, as the immediate command does: a refused pick changes nothing.
      const target = windowCore.actionTarget(selectedWorkspace?.id, selectedSession?.id);
      if (!target || !api) {
        return;
      }
      resetSlashUi();
      setComposerDraft("");
      void runStateAction({
        key: sessionThinkingKey(target.workspaceId, target.sessionId),
        label: "Changing thinking level...",
        value: { thinkingLevel: option.value, thinkingIsDefault: false } satisfies HeldThinking,
        replacePending: true,
        run: async () => {
          const [, state] = await Promise.all([
            api.updateComposerDraft("", target),
            api.setSessionThinkingLevel(
              target.workspaceId,
              target.sessionId,
              option.value as NonNullable<RuntimeSnapshot["settings"]["defaultThinkingLevel"]>,
            ),
          ]);
          return state;
        },
      }).catch(logUnexpectedActionError);
      return;
    }

    if (activeSlashOptionCommand.kind === "login") {
      resetSlashUi();
      setComposerDraft("");
      if (onSelectLoginProvider) {
        onSelectLoginProvider(option.value);
        return;
      }
      if (!selectedWorkspace || !api) {
        return;
      }
      void runStateAction({
        key: authActionKey,
        label: "Signing in...",
        run: () => api.loginProvider(selectedWorkspace.id, option.value),
      })
        .then((outcome) => {
          if (outcome.kind === "succeeded") {
            setComposerDraft(outcome.state.composerDraft);
          }
        })
        .catch(logUnexpectedActionError);
      return;
    }

    if (activeSlashOptionCommand.kind === "logout") {
      resetSlashUi();
      setComposerDraft("");
      if (onSelectLogoutProvider) {
        onSelectLogoutProvider(option.value);
        return;
      }
      if (!selectedWorkspace || !api) {
        return;
      }
      void runStateAction({
        key: authActionKey,
        label: "Signing out...",
        run: () => api.logoutProvider(selectedWorkspace.id, option.value),
      })
        .then((outcome) => {
          if (outcome.kind === "succeeded") {
            setComposerDraft(outcome.state.composerDraft);
          }
        })
        .catch(logUnexpectedActionError);
      return;
    }

    closeSlashOptionMenu();
    fillComposerFromSlash(`${activeSlashOptionCommand.command} ${option.value}`);
  };

  const handleSlashKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if ((showSlashMenu || showSlashOptionMenu) && event.key === "Escape") {
      event.preventDefault();
      resetSlashUi();
      return true;
    }

    if (showSlashOptionMenu && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setSlashOptionIndex((current) =>
        nextMenuIndex(current, event.key === "ArrowDown" ? 1 : -1, slashOptions.length),
      );
      return true;
    }

    if (
      showSlashOptionMenu &&
      (event.key === "Tab" || event.key === "Enter") &&
      selectedSlashOption
    ) {
      event.preventDefault();
      applySlashOptionSelection(selectedSlashOption);
      return true;
    }

    if (showSlashMenu && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setSlashIndex((current) =>
        nextMenuIndex(current, event.key === "ArrowDown" ? 1 : -1, slashSuggestions.length),
      );
      return true;
    }

    if (showSlashMenu && event.key === "Tab" && selectedSlashCommand) {
      event.preventDefault();
      applySlashCommandSelection(selectedSlashCommand, "tab");
      return true;
    }

    if (
      showSlashMenu &&
      event.key === "Enter" &&
      selectedSlashCommand &&
      !slashQuery.includes(" ")
    ) {
      event.preventDefault();
      applySlashCommandSelection(selectedSlashCommand, "enter");
      return true;
    }

    return false;
  };

  return {
    slashSections,
    slashSuggestions,
    showSlashMenu,
    showSlashOptionMenu,
    selectedSlashCommand,
    selectedSlashOption,
    slashOptions,
    slashOptionEmptyState: modelSlashEmptyState ?? activeSlashOptionEmptyState,
    activeSlashFlow,
    activeSlashOptionCommand,
    slashOptionsDisabled,
    resetSlashUi,
    applySlashCommandSelection,
    applySlashOptionSelection,
    handleSlashKeyDown,
    fillComposerFromSlash,
  };
}
