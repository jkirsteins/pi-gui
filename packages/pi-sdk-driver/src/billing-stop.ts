import { BILLING_LABELS, MAKER_NAMES, type BillingType } from "@pi-gui/session-driver/billing";
import { BILLED_PROVIDERS, classifyBilling, type BillingClass } from "./response-billing.js";

const REPORTED: Partial<Record<BillingClass, BillingType>> = {
  plan: "plan",
  extra_usage: "extra_usage",
  api_key: "api",
};

const ALLOWED: Readonly<Record<BillingType, readonly BillingType[]>> = {
  plan: ["plan"],
  extra_usage: ["plan", "extra_usage"],
  api: ["api"],
};

// The word "billing" keeps pi's retry rules from retrying these texts.
const TAIL = "Nothing more is sent until you send again or pick another model or billing type.";

/** A refused request with proof that the plan is used up, not only a short rate limit. */
function planLimitReached(
  provider: string,
  status: number,
  headers: ReadonlyMap<string, string>,
): boolean {
  if (provider === "anthropic") {
    const overage = headers.get("anthropic-ratelimit-unified-overage-status")?.toLowerCase();
    return (
      headers.get("anthropic-ratelimit-unified-status")?.toLowerCase() === "rejected" &&
      overage !== "allowed" &&
      overage !== "allowed_warning"
    );
  }
  if (provider !== "openai-codex" || status !== 429) return false;
  const used = ["primary", "secondary"].some(
    (window) => Number(headers.get(`x-codex-${window}-used-percent`)) >= 100,
  );
  const credits = ["has-credits", "unlimited"].some(
    (name) => headers.get(`x-codex-credits-${name}`)?.toLowerCase() === "true",
  );
  return used && !credits;
}

/** The text a run stops with, or undefined when the response lets it go on. */
export function billingStopMessage(
  provider: string,
  billing: BillingType,
  status: number,
  headers: Readonly<Record<string, string>>,
): string | undefined {
  const maker = MAKER_NAMES[provider];
  if (!BILLED_PROVIDERS.has(provider) || !maker) return undefined;
  const normalized = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), String(value).trim()]),
  );
  if (billing !== "api" && planLimitReached(provider, status, normalized)) {
    return `This run stopped: your ${maker} plan limit is reached, and extra usage is not available. ${TAIL}`;
  }
  // A refused request is not billed.
  if (status >= 400) return undefined;
  const reported = REPORTED[classifyBilling(provider, status, headers).billing];
  if (!reported || ALLOWED[billing].includes(reported)) return undefined;
  return `This run stopped: this thread bills to ${BILLING_LABELS[billing]}, but the ${maker} reply was billed to ${BILLING_LABELS[reported]}. ${TAIL}`;
}
