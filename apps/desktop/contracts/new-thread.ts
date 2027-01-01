import type { BillingType } from "@pi-gui/session-driver/billing";
import type { ExtensionFlagValues } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { ComposerAttachment, NewThreadEnvironment, StartThreadInput } from "./desktop-state";
import { missingBilling, type ModelSelection } from "./model-options";
import { EFFORT_PICKED_FLAG, MODEL_PICKED_FLAG, STARTED_BY_FLAG } from "./extension-flags";

export type ThreadProcess = "lifecycle" | "freeform";

export type LifecycleBlock = "local" | "no-openspec" | "off";

export const LIFECYCLE_BLOCK_TEXT: Record<LifecycleBlock, string> = {
  local: "Lifecycle runs only in a Worktree thread.",
  "no-openspec": "Lifecycle needs OpenSpec in this project.",
  off: "The lifecycle is switched off in Settings.",
};

/** Why a new thread cannot run Lifecycle, or undefined when it can. A runtime that is not loaded yet counts as on. */
export function lifecycleBlock({
  environment,
  usesOpenSpec,
  runtime,
}: {
  readonly environment: NewThreadEnvironment;
  readonly usesOpenSpec: boolean;
  readonly runtime: RuntimeSnapshot | undefined;
}): LifecycleBlock | undefined {
  if (environment !== "worktree") return "local";
  if (!usesOpenSpec) return "no-openspec";
  const on =
    !runtime ||
    runtime.extensions.some(
      (extension) =>
        extension.enabled && extension.flagDetails.some((flag) => flag.name === STARTED_BY_FLAG),
    );
  return on ? undefined : "off";
}

export interface ProcessButton {
  readonly process: ThreadProcess;
  readonly label: string;
  readonly pressed: boolean;
  readonly disabled: boolean;
}

/** The Lifecycle and Freeform buttons of New thread, and why Lifecycle is disabled when it is. */
export function processChoice(
  block: LifecycleBlock | undefined,
  picked: ThreadProcess,
): { readonly reason: string | undefined; readonly buttons: readonly ProcessButton[] } {
  const pressed = block ? "freeform" : picked;
  return {
    reason: block && LIFECYCLE_BLOCK_TEXT[block],
    buttons: [
      {
        process: "lifecycle",
        label: "Lifecycle",
        pressed: pressed === "lifecycle",
        disabled: block !== undefined,
      },
      { process: "freeform", label: "Freeform", pressed: pressed === "freeform", disabled: false },
    ],
  };
}

/** Whether a new thread could send on the default, so the setup may close as done. */
export function defaultModelReady(runtime: RuntimeSnapshot | undefined): boolean {
  const { provider, modelId, billing } = newThreadDefaults(runtime);
  return Boolean(runtime && modelId && !missingBilling(runtime, { provider, modelId, billing }));
}

/** The workspace's default model when it is enabled, and its default thinking level. */
export function newThreadDefaults(runtime: RuntimeSnapshot | undefined): {
  readonly provider?: string;
  readonly modelId?: string;
  /** The saved billing type of the default model. */
  readonly billing?: BillingType;
  readonly thinkingLevel?: string;
} {
  const settings = runtime?.settings;
  const record = runtime?.models.find(
    (model) =>
      model.providerId === settings?.defaultProvider && model.modelId === settings?.defaultModelId,
  );
  // A default without its credential is kept, so it can be named. Pi reads every unavailable
  // model as off, so only an available one can be switched off.
  const defaultEnabled = record?.available
    ? record.scope !== "off"
    : Boolean(
        runtime &&
        settings?.defaultModelId &&
        missingBilling(runtime, {
          provider: settings.defaultProvider,
          modelId: settings.defaultModelId,
          billing: settings.defaultBilling,
        }),
      );
  return {
    ...(defaultEnabled && settings?.defaultProvider ? { provider: settings.defaultProvider } : {}),
    ...(defaultEnabled && settings?.defaultModelId ? { modelId: settings.defaultModelId } : {}),
    ...(defaultEnabled && settings?.defaultBilling ? { billing: settings.defaultBilling } : {}),
    ...(settings?.defaultThinkingLevel ? { thinkingLevel: settings.defaultThinkingLevel } : {}),
  };
}

/** The model New thread starts on: the pick, else the default with its saved billing type. */
export function newThreadModel(
  picked: ModelSelection,
  defaults: ReturnType<typeof newThreadDefaults>,
): ModelSelection {
  if (picked.modelId !== undefined) return picked;
  return { provider: defaults.provider, modelId: defaults.modelId, billing: defaults.billing };
}

/** The input the New thread screen starts a thread with. */
export function newThreadStartInput(choice: {
  readonly rootWorkspaceId: string;
  readonly environment: NewThreadEnvironment;
  readonly prompt: string;
  readonly attachments: readonly ComposerAttachment[];
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly billing?: BillingType | undefined;
  readonly thinkingLevel: string | undefined;
  /** Remembered defaults, edits and picker flags, already merged. */
  readonly flags: ExtensionFlagValues;
  /** True when the Lifecycle / Freeform choice is shown and Freeform is chosen. */
  readonly freeform: boolean;
}): StartThreadInput {
  const { flags } = choice;
  return {
    rootWorkspaceId: choice.rootWorkspaceId,
    environment: choice.environment,
    prompt: choice.prompt,
    attachments: choice.attachments,
    provider: choice.provider,
    modelId: choice.modelId,
    ...(choice.billing ? { billing: choice.billing } : {}),
    thinkingLevel: choice.thinkingLevel,
    ...(Object.keys(flags).length > 0 ? { extensionFlags: flags } : {}),
    ...(choice.freeform ? { freeform: true } : {}),
  };
}

/** Marks the New thread pickers the user touched, the effort with its value; a default setting is not a pick. */
export function pickerFlags(picked: {
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
}): ExtensionFlagValues {
  return {
    ...(picked.modelId !== undefined ? { [MODEL_PICKED_FLAG]: true } : {}),
    ...(picked.thinkingLevel !== undefined ? { [EFFORT_PICKED_FLAG]: picked.thinkingLevel } : {}),
  };
}
