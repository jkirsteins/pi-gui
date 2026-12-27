export type BillingClass = "plan" | "extra_usage" | "api_key" | "refused" | "unknown";

export interface BillingVerdict {
  readonly billing: BillingClass;
  readonly why: string;
}

export const BILLED_PROVIDERS: ReadonlySet<string> = new Set([
  "anthropic",
  "openai",
  "openai-codex",
]);

function normalize(rawHeaders: Readonly<Record<string, string>> | undefined): Map<string, string> {
  return new Map(
    Object.entries(rawHeaders ?? {}).map(([k, v]) => [k.toLowerCase(), String(v).trim()]),
  );
}

function classifyAnthropic(status: number, h: Map<string, string>): BillingVerdict {
  const names = [...h.keys()];
  const U = "anthropic-ratelimit-unified-";
  const unified = names.some((n: string) => n.startsWith(U));
  if (
    !unified &&
    names.some((n: string) =>
      /^anthropic-ratelimit-(requests|tokens|input-tokens|output-tokens)-/.test(n),
    )
  ) {
    return {
      billing: "api_key",
      why: "per-key anthropic-ratelimit-requests/tokens-* headers, no unified-* headers",
    };
  }
  if (!unified)
    return {
      billing: status >= 400 ? "refused" : "unknown",
      why: `HTTP ${status}, no anthropic-ratelimit-* headers`,
    };
  const st = h.get(`${U}status`)?.toLowerCase();
  const claim = h.get(`${U}representative-claim`)?.toLowerCase();
  const overage = h.get(`${U}overage-status`)?.toLowerCase();
  const why = `status=${st}, claim=${claim}, overage-status=${overage}`;
  if (claim?.startsWith("overage")) return { billing: "extra_usage", why };
  if (st === "rejected" && (overage === "allowed" || overage === "allowed_warning"))
    return { billing: "extra_usage", why };
  if (status === 429 || st === "rejected")
    return { billing: "refused", why: `HTTP ${status}, ${why}` };
  if (
    status < 400 &&
    (st === "allowed" || st === "allowed_warning") &&
    /^(five_hour|seven_day)/.test(claim ?? "")
  ) {
    return { billing: "plan", why };
  }
  if (status < 400) return { billing: "unknown", why: `no plan evidence: ${why}` };
  return { billing: "refused", why: `HTTP ${status}, ${why}` };
}

function classifyOpenAI(status: number, h: Map<string, string>): BillingVerdict {
  const names = [...h.keys()];
  const codex = names.some((n: string) => n.startsWith("x-codex-"));
  if (
    !codex &&
    names.some((n: string) => /^x-ratelimit-(limit|remaining|reset)-(requests|tokens)/.test(n))
  ) {
    return {
      billing: "api_key",
      why: "api.openai.com x-ratelimit-* headers, no x-codex-* headers",
    };
  }
  if (!codex)
    return {
      billing: status >= 400 ? "refused" : "unknown",
      why: `HTTP ${status}, no x-codex-* or x-ratelimit-* headers`,
    };
  if (status === 429)
    return {
      billing: "refused",
      why: `HTTP 429, reached-type=${h.get("x-codex-rate-limit-reached-type")}`,
    };
  const exhausted = ["primary", "secondary"].filter(
    (w: string) =>
      Number(h.get(`x-codex-${w}-window-minutes`)) > 0 &&
      Number(h.get(`x-codex-${w}-used-percent`)) >= 100,
  );
  const credits =
    h.get("x-codex-credits-has-credits")?.toLowerCase() === "true" ||
    h.get("x-codex-credits-unlimited")?.toLowerCase() === "true";
  if (exhausted.length && credits) {
    return {
      billing: "extra_usage",
      why: `window(s) ${exhausted.join(",")} at >=100% and credits available`,
    };
  }
  const planType = h.get("x-codex-plan-type") ?? "";
  const active = ["primary", "secondary"].some((w: string) => {
    const raw = h.get(`x-codex-${w}-used-percent`);
    const used = Number(raw);
    return (
      Number(h.get(`x-codex-${w}-window-minutes`)) > 0 &&
      raw !== undefined &&
      raw !== "" &&
      Number.isFinite(used) &&
      used < 100
    );
  });
  if (status < 400 && planType !== "" && active) {
    return {
      billing: "plan",
      why: `plan-type=${planType}, primary-used=${h.get("x-codex-primary-used-percent")}%`,
    };
  }
  if (status < 400)
    return { billing: "unknown", why: `no plan evidence: plan-type=${planType || "none"}` };
  return { billing: "refused", why: `HTTP ${status}` };
}

export function classifyBilling(
  provider: string,
  status: number,
  headers: Readonly<Record<string, string>> | undefined,
): BillingVerdict {
  const h = normalize(headers);
  return provider === "anthropic" ? classifyAnthropic(status, h) : classifyOpenAI(status, h);
}
