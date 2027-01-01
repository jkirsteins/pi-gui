import type { SessionModelSelection } from "@pi-gui/session-driver";
import type { ProviderApiKeyLookup } from "./billing-credentials.js";
import { PROMPT_REFINE_INSTRUCTION, PROMPT_REFINE_SYSTEM_PROMPT } from "./prompt-refine-prompt.js";
import { completeWithFallbackModel } from "./small-model-session.js";

export interface PromptRefineQuestion {
  readonly question: string;
  readonly options: readonly string[];
}

export type PromptRefineResult =
  | {
      readonly ok: true;
      readonly prompt: string;
      readonly questions: readonly PromptRefineQuestion[];
    }
  | { readonly ok: false; readonly reason: "no-model" | "failed"; readonly missing?: string };

const MAX_QUESTIONS = 3;

/** Sends only the draft and the guidance to a cheap model, billed as `model` is. */
export async function refinePrompt(
  options: { readonly draft: string; readonly model?: SessionModelSelection },
  deps: { readonly agentDir: string; readonly providerApiKey?: ProviderApiKeyLookup },
): Promise<PromptRefineResult> {
  const completion = await completeWithFallbackModel(
    {
      systemPrompt: PROMPT_REFINE_SYSTEM_PROMPT,
      userPrompt: [
        PROMPT_REFINE_INSTRUCTION,
        "",
        "<user_message>",
        options.draft,
        "</user_message>",
      ].join("\n"),
      skippedLabel: "Prompt refine",
      pick: options.model,
    },
    deps,
  );
  if (completion.status === "no-model") {
    const { missing } = completion;
    return { ok: false, reason: "no-model", ...(missing ? { missing } : {}) };
  }
  if (completion.status === "failed") {
    return { ok: false, reason: "failed" };
  }
  return parseRefineAnswer(completion.text) ?? { ok: false, reason: "failed" };
}

function stripFence(text: string): string {
  const lines = text.trim().split("\n");
  if (!lines[0]?.startsWith("```")) {
    return lines.join("\n");
  }
  lines.shift();
  if (lines[lines.length - 1]?.trim() === "```") {
    lines.pop();
  }
  return lines.join("\n");
}

function parseRefineAnswer(text: string): PromptRefineResult | undefined {
  let value: unknown;
  try {
    value = JSON.parse(stripFence(text));
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const { prompt, questions } = value as { prompt?: unknown; questions?: unknown };
  if (typeof prompt !== "string" || !prompt.trim()) {
    return undefined;
  }
  const kept: PromptRefineQuestion[] = [];
  for (const entry of Array.isArray(questions) ? questions : []) {
    const { question, options } = (entry ?? {}) as { question?: unknown; options?: unknown };
    if (typeof question !== "string" || !question.trim()) continue;
    kept.push({
      question: question.trim(),
      options: Array.isArray(options)
        ? options.flatMap((option) =>
            typeof option === "string" && option.trim() ? [option.trim()] : [],
          )
        : [],
    });
  }
  return { ok: true, prompt: prompt.trim(), questions: kept.slice(0, MAX_QUESTIONS) };
}
