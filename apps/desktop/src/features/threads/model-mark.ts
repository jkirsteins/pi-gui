export type ModelMark = "claude" | "openai";

const MARK_BY_PROVIDER: Record<string, ModelMark> = {
  anthropic: "claude",
  "claude-bridge": "claude",
  openai: "openai",
  "openai-codex": "openai",
};

export function modelMark(provider: string | undefined): ModelMark | undefined {
  return provider === undefined ? undefined : MARK_BY_PROVIDER[provider];
}

export const MODEL_MARK_LABEL: Record<ModelMark, string> = {
  claude: "Claude model",
  openai: "OpenAI model",
};
