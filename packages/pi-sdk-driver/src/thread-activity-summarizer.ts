import type { ProviderApiKeyLookup } from "./billing-credentials.js";
import { completeWithFallbackModel } from "./small-model-session.js";

const SYSTEM_PROMPT =
  "You summarize what a coding agent is doing right now. Answer with one short sentence of at most 12 words, in the present tense, without quotes or a trailing period. Answer with the sentence only.";

/** One request to the first small fallback model with credentials; never the thread's own model. */
export async function summarizeThreadActivity(
  input: { readonly title: string; readonly excerpt: string },
  deps: { readonly agentDir: string; readonly providerApiKey?: ProviderApiKeyLookup },
): Promise<string | null> {
  const completion = await completeWithFallbackModel(
    {
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: [
        "<thread_title>",
        input.title,
        "</thread_title>",
        "",
        "<recent_output>",
        input.excerpt,
        "</recent_output>",
      ].join("\n"),
      skippedLabel: "Thread activity summary",
    },
    deps,
  );
  return completion.status === "completed" ? completion.text : null;
}
