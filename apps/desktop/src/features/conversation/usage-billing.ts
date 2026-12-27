import type { ResponseBilling, SessionUsageSnapshot } from "@pi-gui/session-driver";

export function billedToText(billing: ResponseBilling): string {
  switch (billing) {
    case "plan":
      return "Plan";
    case "extra_usage":
      return "Extra usage";
    case "api_key":
      return "API key";
    case "unknown":
      return "Unknown until the next reply";
  }
}

export function costText(usage: SessionUsageSnapshot): string {
  const dollars = `$${usage.totals.cost.toFixed(2)}`;
  switch (usage.billing) {
    case "plan":
      return "Included in plan";
    case "extra_usage":
      return "Extra usage";
    case "api_key":
      return dollars;
    case "unknown":
      return "Unknown";
    case undefined:
      return usage.subscription ? "Subscription" : dollars;
  }
}
