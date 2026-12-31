export type BillingType = "plan" | "extra_usage" | "api";

export const BILLING_LABELS: Readonly<Record<BillingType, string>> = {
  plan: "Plan",
  extra_usage: "Extra usage",
  api: "API key",
};

export const MAKER_NAMES: Readonly<Record<string, string>> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  "openai-codex": "OpenAI",
};

export const PLAN_NAMES: Readonly<Record<string, string>> = {
  anthropic: "Claude Pro/Max",
  "claude-bridge": "Claude Pro/Max",
  "openai-codex": "ChatGPT Plus/Pro",
};

export const API_KEY_NAMES: Readonly<Record<string, string>> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
};

/** Why a thread cannot send: its billing type has no credential. */
export function missingCredentialMessage(provider: string, billing: BillingType): string {
  if (billing === "api") {
    return `This thread bills to an API key, but no ${API_KEY_NAMES[provider]} API key is set. Add one under Settings > Providers.`;
  }
  if (provider === "openai") {
    return 'This thread uses "Sign in with ChatGPT", and this app cannot confirm how that is billed. Pick a model again to choose the billing.';
  }
  return `This thread bills to your ${PLAN_NAMES[provider]} plan, but you are not signed in to it. Sign in under Settings > Providers.`;
}
