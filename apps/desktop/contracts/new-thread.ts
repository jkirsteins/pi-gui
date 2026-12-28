import type { BillingType } from "@pi-gui/session-driver/billing";
import type { ExtensionFlagValues } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { ComposerAttachment, NewThreadEnvironment, StartThreadInput } from "./desktop-state";
import { EFFORT_PICKED_FLAG, MODEL_PICKED_FLAG, TASK_KIND_FLAG } from "./extension-flags";

export type TaskKind = "spec" | "plan";

/** The Spec / Plan choice is for worktree threads of OpenSpec projects while the lifecycle is on. */
export function showsTaskKindChoice({
  environment,
  usesOpenSpec,
  runtime,
}: {
  readonly environment: NewThreadEnvironment;
  readonly usesOpenSpec: boolean;
  readonly runtime: RuntimeSnapshot | undefined;
}): boolean {
  if (environment !== "worktree" || !usesOpenSpec) return false;
  return (runtime?.extensions ?? []).some(
    (extension) =>
      extension.enabled && extension.flagDetails.some((flag) => flag.name === TASK_KIND_FLAG),
  );
}

/** The workspace's default model when it is enabled, and its default thinking level. */
export function newThreadDefaults(runtime: RuntimeSnapshot | undefined): {
  readonly provider?: string;
  readonly modelId?: string;
  readonly thinkingLevel?: string;
} {
  const settings = runtime?.settings;
  const defaultEnabled = (runtime?.models ?? []).some(
    (model) =>
      model.available &&
      model.scope !== "off" &&
      model.providerId === settings?.defaultProvider &&
      model.modelId === settings?.defaultModelId,
  );
  return {
    ...(defaultEnabled && settings?.defaultProvider ? { provider: settings.defaultProvider } : {}),
    ...(defaultEnabled && settings?.defaultModelId ? { modelId: settings.defaultModelId } : {}),
    ...(settings?.defaultThinkingLevel ? { thinkingLevel: settings.defaultThinkingLevel } : {}),
  };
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
  /** True when the Spec / Plan choice is shown and Plan is chosen. */
  readonly plan: boolean;
}): StartThreadInput {
  const flags = choice.plan ? { ...choice.flags, [TASK_KIND_FLAG]: "plan" } : choice.flags;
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
