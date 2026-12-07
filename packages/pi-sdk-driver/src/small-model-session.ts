import { join } from "node:path";
import {
  SessionManager,
  SettingsManager,
  createExtensionRuntime,
  createAgentSession,
  ModelRuntime,
  type CreateAgentSessionOptions,
  type ResourceLoader,
} from "@earendil-works/pi-coding-agent";
import type { SessionModelSelection, WorkspaceRef } from "@pi-gui/session-driver";
import { messageText as sessionMessageText } from "./session-supervisor-utils.js";

export interface SmallModelPromptOptions {
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly model?: SessionModelSelection;
  readonly thinkingLevel?: string;
  readonly signal?: AbortSignal;
  /** Names the feature in the log line written when no model is usable. */
  readonly skippedLabel: string;
}

const FALLBACK_MODELS: readonly SessionModelSelection[] = [
  { provider: "anthropic", modelId: "claude-haiku-5-5" },
  { provider: "openai", modelId: "gpt-5.4-mini" },
  { provider: "google", modelId: "gemini-flash-latest" },
  { provider: "github-copilot", modelId: "claude-haiku-5.5" },
];

type SmallModel = NonNullable<ReturnType<ModelRuntime["getModel"]>>;

/**
 * Runs one prompt on a tool-less, in-memory agent session with the selected model or the first
 * fallback model that has credentials. Resolves to the assistant's text, or null when no model is
 * usable or the run was aborted.
 */
export async function runSmallModelPrompt(
  workspace: WorkspaceRef,
  options: SmallModelPromptOptions,
  deps: { readonly agentDir: string },
): Promise<string | null> {
  if (options.signal?.aborted) {
    return null;
  }

  const settingsManager = SettingsManager.inMemory({
    compaction: { enabled: false },
    retry: { enabled: false },
  });
  const resourceLoader = createResourceLoader(options.systemPrompt);
  const modelRuntime = await ModelRuntime.create({
    authPath: join(deps.agentDir, "auth.json"),
    modelsPath: join(deps.agentDir, "models.json"),
    refreshOnCreate: false,
  });
  await modelRuntime.refresh({ allowNetwork: false });

  const titleModel = await resolveSmallModel(modelRuntime, options.model);
  if (!titleModel) {
    const selected = options.model ? `${options.model.provider}/${options.model.modelId}` : "none";
    console.warn(`${options.skippedLabel} skipped: no usable title model (selected: ${selected}).`);
    return null;
  }

  const createOptions: CreateAgentSessionOptions = {
    cwd: workspace.path,
    agentDir: deps.agentDir,
    modelRuntime,
    resourceLoader,
    settingsManager,
    sessionManager: SessionManager.inMemory(),
    tools: [],
    model: titleModel.model,
  };
  const thinkingLevel = titleModel.isFallback ? "off" : options.thinkingLevel;
  if (thinkingLevel) {
    createOptions.thinkingLevel = thinkingLevel as NonNullable<
      CreateAgentSessionOptions["thinkingLevel"]
    >;
  }

  const { session } = await createAgentSession(createOptions);
  const handleAbort = () => {
    void session.abort().catch(() => undefined);
  };
  options.signal?.addEventListener("abort", handleAbort, { once: true });
  try {
    if (options.signal?.aborted) {
      return null;
    }

    await session.prompt(options.userPrompt, { source: "interactive" });
    return extractLastAssistantText(session);
  } finally {
    options.signal?.removeEventListener("abort", handleAbort);
    session.dispose();
  }
}

async function resolveSmallModel(
  modelRuntime: ModelRuntime,
  selected: SessionModelSelection | undefined,
): Promise<{ readonly model: SmallModel; readonly isFallback: boolean } | undefined> {
  const candidates = [
    ...(selected ? [{ selection: selected, isFallback: false }] : []),
    ...FALLBACK_MODELS.map((selection) => ({ selection, isFallback: true })),
  ];
  for (const { selection, isFallback } of candidates) {
    const model = modelRuntime.getModel(selection.provider, selection.modelId);
    if (!model) {
      continue;
    }
    if (await modelRuntime.checkAuth(model.provider)) {
      return { model, isFallback };
    }
  }
  return undefined;
}

function createResourceLoader(systemPrompt: string): ResourceLoader {
  return {
    getExtensions: () => ({ extensions: [], errors: [], runtime: createExtensionRuntime() }),
    getSkills: () => ({ skills: [], diagnostics: [] }),
    getPrompts: () => ({ prompts: [], diagnostics: [] }),
    getThemes: () => ({ themes: [], diagnostics: [] }),
    getAgentsFiles: () => ({ agentsFiles: [] }),
    getSystemPrompt: () => systemPrompt,
    getSystemPromptSource: () => undefined,
    getAppendSystemPrompt: () => [],
    getAppendSystemPromptSources: () => [],
    extendResources: () => {},
    reload: async () => {},
  };
}

function extractLastAssistantText(session: { messages: readonly unknown[] }): string {
  for (let index = session.messages.length - 1; index >= 0; index -= 1) {
    const message = session.messages[index];
    if (
      typeof message !== "object" ||
      message === null ||
      (message as { role?: unknown }).role !== "assistant"
    ) {
      continue;
    }
    return sessionMessageText(message as Parameters<typeof sessionMessageText>[0]);
  }
  return "";
}
