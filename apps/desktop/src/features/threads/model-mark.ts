export type ModelMark = "claude" | "openai" | "generic";

const MARK_BY_PROVIDER: Record<string, ModelMark> = {
  anthropic: "claude",
  "claude-bridge": "claude",
  openai: "openai",
  "openai-codex": "openai",
};

export function modelMark(provider: string | undefined): ModelMark {
  return provider !== undefined && Object.hasOwn(MARK_BY_PROVIDER, provider)
    ? MARK_BY_PROVIDER[provider]!
    : "generic";
}

export const MODEL_MARK_LABEL: Record<ModelMark, string> = {
  claude: "Claude model",
  openai: "OpenAI model",
  generic: "Model",
};
