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
import { THREAD_TITLE_INSTRUCTION, THREAD_TITLE_SYSTEM_PROMPT } from "./thread-title-prompt.js";

export interface GenerateThreadTitleOptions {
  readonly prompt: string;
  readonly model?: SessionModelSelection;
  readonly thinkingLevel?: string;
  readonly signal?: AbortSignal;
}

interface ThreadTitleGeneratorDeps {
  readonly agentDir: string;
}

const MAX_THREAD_TITLE_LENGTH = 36;
const TITLE_FALLBACK_MODELS: readonly SessionModelSelection[] = [
  { provider: "anthropic", modelId: "claude-haiku-5-5" },
  { provider: "openai", modelId: "gpt-5.4-mini" },
  { provider: "google", modelId: "gemini-flash-latest" },
  { provider: "github-copilot", modelId: "claude-haiku-5.5" },
];

type TitleModel = NonNullable<ReturnType<ModelRuntime["getModel"]>>;

export async function generateThreadTitle(
  workspace: WorkspaceRef,
  options: GenerateThreadTitleOptions,
  deps: ThreadTitleGeneratorDeps,
): Promise<string | null> {
  const prompt = options.prompt.trim();
  if (!prompt || options.signal?.aborted) {
    return null;
  }

  const settingsManager = SettingsManager.inMemory({
    compaction: { enabled: false },
    retry: { enabled: false },
  });
  const resourceLoader = createThreadTitleResourceLoader();
  const modelRuntime = await ModelRuntime.create({
    authPath: join(deps.agentDir, "auth.json"),
    modelsPath: join(deps.agentDir, "models.json"),
    refreshOnCreate: false,
  });
  await modelRuntime.refresh({ allowNetwork: false });

  const titleModel = await resolveTitleModel(modelRuntime, options.model);
  if (!titleModel) {
    const selected = options.model ? `${options.model.provider}/${options.model.modelId}` : "none";
    console.warn(`Thread title generation skipped: no usable title model (selected: ${selected}).`);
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

    await session.prompt(buildTitlePrompt(prompt), { source: "interactive" });
    return normalizeThreadTitle(extractLastAssistantText(session));
  } finally {
    options.signal?.removeEventListener("abort", handleAbort);
    session.dispose();
  }
}

async function resolveTitleModel(
  modelRuntime: ModelRuntime,
  selected: SessionModelSelection | undefined,
): Promise<{ readonly model: TitleModel; readonly isFallback: boolean } | undefined> {
  const candidates = [
    ...(selected ? [{ selection: selected, isFallback: false }] : []),
    ...TITLE_FALLBACK_MODELS.map((selection) => ({ selection, isFallback: true })),
  ];
  for (const { selection, isFallback } of candidates) {
    const model = modelRuntime.getModel(selection.provider, selection.modelId);
    if (!model) {
      continue;
    }
    const auth = await modelRuntime.getAuth(model.provider);
    if (auth?.auth.apiKey) {
      return { model, isFallback };
    }
  }
  return undefined;
}

function createThreadTitleResourceLoader(): ResourceLoader {
  return {
    getExtensions: () => ({ extensions: [], errors: [], runtime: createExtensionRuntime() }),
    getSkills: () => ({ skills: [], diagnostics: [] }),
    getPrompts: () => ({ prompts: [], diagnostics: [] }),
    getThemes: () => ({ themes: [], diagnostics: [] }),
    getAgentsFiles: () => ({ agentsFiles: [] }),
    getSystemPrompt: () => THREAD_TITLE_SYSTEM_PROMPT,
    getSystemPromptSource: () => undefined,
    getAppendSystemPrompt: () => [],
    getAppendSystemPromptSources: () => [],
    extendResources: () => {},
    reload: async () => {},
  };
}

function buildTitlePrompt(prompt: string): string {
  return [THREAD_TITLE_INSTRUCTION, "", "<user_message>", prompt, "</user_message>"].join("\n");
}

function extractLastAssistantText(session: { messages: readonly unknown[] }): string {
  for (let index = session.messages.length - 1; index >= 0; index -= 1) {
    const message = session.messages[index];
    if (!isRecord(message) || message.role !== "assistant") {
      continue;
    }
    return sessionMessageText(message);
  }
  return "";
}

function normalizeThreadTitle(title: string): string | null {
  let normalized = title.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return null;
  }

  normalized = normalized.replace(/^title\s*:\s*/i, "").trim();
  normalized = stripWrappingQuotes(normalized);
  normalized = normalized.replace(/[.?!,:;]+$/g, "").trim();
  if (!normalized) {
    return null;
  }

  if (normalized.length > MAX_THREAD_TITLE_LENGTH) {
    normalized = `${normalized.slice(0, MAX_THREAD_TITLE_LENGTH - 3).trimEnd()}...`;
  }

  return normalized || null;
}

function stripWrappingQuotes(value: string): string {
  let current = value.trim();
  while (current.length >= 2) {
    const first = current[0];
    const last = current[current.length - 1];
    if (
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === "`" && last === "`")
    ) {
      current = current.slice(1, -1).trim();
      continue;
    }
    break;
  }
  return current;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
