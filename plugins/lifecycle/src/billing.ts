/**
 * Says why a role's model cannot be set. The plugin does not import the driver packages, so the
 * two sentences are copies of `missingCredentialMessage`; a test keeps them the same.
 */

type Billing = "plan" | "extra_usage" | "api";

const API_KEY_NAMES: Record<string, string> = { anthropic: "Anthropic", openai: "OpenAI" };
const PLAN_NAMES: Record<string, string> = {
  anthropic: "Claude Pro/Max",
  "openai-codex": "ChatGPT Plus/Pro",
};

/** The billing type the thread stored last. */
export function storedBilling(entries: readonly unknown[]): Billing | undefined {
  let found: Billing | undefined;
  for (const entry of entries) {
    const { type, customType, data } = entry as {
      type?: string;
      customType?: string;
      data?: { billing?: unknown };
    };
    if (type !== "custom" || customType !== "pi-gui-billing") continue;
    const billing = data?.billing;
    if (billing === "plan" || billing === "extra_usage" || billing === "api") found = billing;
  }
  return found;
}

export function missingSignIn(provider: string, billing: Billing | undefined): string {
  if (billing === "api") {
    if (provider === "openai-codex") {
      return "This thread bills to an API key, and openai-codex models cannot bill to an API key.";
    }
    return `This thread bills to an API key, but no ${API_KEY_NAMES[provider]} API key is set. Add one under Settings > Providers.`;
  }
  if (billing) {
    return `This thread bills to your ${PLAN_NAMES[provider]} plan, but you are not signed in to it. Sign in under Settings > Providers.`;
  }
  return "The model has no sign-in. Add one under Settings > Providers.";
}
