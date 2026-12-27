import type { ResponseBilling, SessionUsageSnapshot } from "@pi-gui/session-driver";

const BILLED_TO: Readonly<Record<ResponseBilling, string>> = {
  plan: "Plan",
  extra_usage: "Extra usage",
  api_key: "API key",
  unknown: "Unknown until the next reply",
};

const FIXED_COST: Readonly<Record<Exclude<ResponseBilling, "api_key">, string>> = {
  plan: "Included in plan",
  extra_usage: "Extra usage",
  unknown: "Unknown",
};

export function billedToText(billing: ResponseBilling): string {
  return BILLED_TO[billing];
}

export function costText(usage: SessionUsageSnapshot): string {
  const dollars = `$${usage.totals.cost.toFixed(2)}`;
  if (usage.billing === undefined) return usage.subscription ? "Subscription" : dollars;
  return usage.billing === "api_key" ? dollars : FIXED_COST[usage.billing];
}
