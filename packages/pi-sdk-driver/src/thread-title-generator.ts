import type { ProviderApiKeyLookup } from "./billing-credentials.js";
import type { SessionModelSelection, WorkspaceRef } from "@pi-gui/session-driver";
import { runSmallModelPrompt } from "./small-model-session.js";
import { THREAD_TITLE_INSTRUCTION, THREAD_TITLE_SYSTEM_PROMPT } from "./thread-title-prompt.js";

export interface GenerateThreadTitleOptions {
  readonly prompt: string;
  readonly model?: SessionModelSelection;
  readonly thinkingLevel?: string;
  readonly signal?: AbortSignal;
}

interface ThreadTitleGeneratorDeps {
  readonly agentDir: string;
  readonly providerApiKey?: ProviderApiKeyLookup;
}

const MAX_THREAD_TITLE_LENGTH = 36;

export async function generateThreadTitle(
  workspace: WorkspaceRef,
  options: GenerateThreadTitleOptions,
  deps: ThreadTitleGeneratorDeps,
): Promise<string | null> {
  const prompt = options.prompt.trim();
  if (!prompt) {
    return null;
  }

  const text = await runSmallModelPrompt(
    workspace,
    {
      systemPrompt: THREAD_TITLE_SYSTEM_PROMPT,
      userPrompt: buildTitlePrompt(prompt),
      skippedLabel: "Thread title generation",
      ...(options.model ? { model: options.model } : {}),
      ...(options.thinkingLevel ? { thinkingLevel: options.thinkingLevel } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    },
    deps,
  );
  return text === null ? null : normalizeThreadTitle(text);
}

function buildTitlePrompt(prompt: string): string {
  return [THREAD_TITLE_INSTRUCTION, "", "<user_message>", prompt, "</user_message>"].join("\n");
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
