import type { ProviderApiKeyLookup } from "./billing-credentials.js";
import type { SessionModelSelection, WorkspaceRef } from "@pi-gui/session-driver";
import { runSmallModelPrompt } from "./small-model-session.js";
import {
  WORKSPACE_ICON_INSTRUCTION,
  WORKSPACE_ICON_SYSTEM_PROMPT,
} from "./workspace-icon-prompt.js";

export interface PickWorkspaceIconOptions {
  readonly projectName: string;
  readonly candidates: readonly string[];
  readonly model?: SessionModelSelection;
  readonly signal?: AbortSignal;
}

interface WorkspaceIconPickerDeps {
  readonly agentDir: string;
  readonly providerApiKey?: ProviderApiKeyLookup;
}

/** Sends only the project name and candidate paths; resolves to one of the candidates or null. */
export async function pickWorkspaceIcon(
  workspace: WorkspaceRef,
  options: PickWorkspaceIconOptions,
  deps: WorkspaceIconPickerDeps,
): Promise<string | null> {
  if (options.candidates.length === 0) {
    return null;
  }
  const text = await runSmallModelPrompt(
    workspace,
    {
      systemPrompt: WORKSPACE_ICON_SYSTEM_PROMPT,
      userPrompt: [
        WORKSPACE_ICON_INSTRUCTION,
        "",
        `<project_name>${options.projectName}</project_name>`,
        "<candidates>",
        ...options.candidates,
        "</candidates>",
      ].join("\n"),
      skippedLabel: "Workspace icon pick",
      ...(options.model ? { pick: options.model } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    },
    deps,
  );
  const answer = text?.trim();
  return answer && options.candidates.includes(answer) ? answer : null;
}
