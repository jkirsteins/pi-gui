export const TARGETS = [
  {
    part: "plan",
    provider: "anthropic",
    model: "claude-haiku-4-5",
    keyEnv: null,
    expected: "plan",
  },
  { part: "plan", provider: "openai-codex", model: "gpt-6-luna", keyEnv: null, expected: "plan" },
  {
    part: "api_key",
    provider: "anthropic",
    model: "claude-haiku-4-5",
    keyEnv: "ANTHROPIC_API_KEY",
    expected: "api_key",
  },
  {
    part: "api_key",
    provider: "openai",
    model: "gpt-5-mini",
    keyEnv: "OPENAI_API_KEY",
    expected: "api_key",
  },
];

function normalize(rawHeaders) {
  return new Map(
    Object.entries(rawHeaders ?? {}).map(([k, v]) => [k.toLowerCase(), String(v).trim()]),
  );
}

function classifyAnthropic(status, h) {
  const names = [...h.keys()];
  const U = "anthropic-ratelimit-unified-";
  const unified = names.some((n) => n.startsWith(U));
  if (
    !unified &&
    names.some((n) => /^anthropic-ratelimit-(requests|tokens|input-tokens|output-tokens)-/.test(n))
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

function classifyOpenAI(status, h) {
  const names = [...h.keys()];
  const codex = names.some((n) => n.startsWith("x-codex-"));
  if (
    !codex &&
    names.some((n) => /^x-ratelimit-(limit|remaining|reset)-(requests|tokens)/.test(n))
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
    (w) =>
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
  const active = ["primary", "secondary"].some((w) => {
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

export function classifyBilling(provider, status, headers) {
  const h = normalize(headers);
  return provider === "anthropic" ? classifyAnthropic(status, h) : classifyOpenAI(status, h);
}

export function pickSignalHeaders(headers) {
  const out = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    const n = name.toLowerCase();
    if (n === "x-codex-turn-state") continue;
    if (
      n.startsWith("anthropic-ratelimit-") ||
      n.startsWith("x-codex-") ||
      n.startsWith("x-ratelimit-") ||
      n === "retry-after"
    ) {
      out[n] = value;
    }
  }
  return Object.fromEntries(Object.entries(out).sort());
}

export async function runProof({ env, send, hasPlanSignIn, log }) {
  let failed = false;
  for (const target of TARGETS) {
    const { part, provider, model, keyEnv, expected } = target;
    const apiKey = keyEnv ? env[keyEnv] : undefined;
    if (keyEnv && !apiKey) {
      log(`skipped: ${provider} API key part, ${keyEnv} is not set`);
      continue;
    }
    const report = { provider, model, part, expected };
    if (part === "plan" && !(await hasPlanSignIn(provider))) {
      report.billing = "refused";
      report.why = `no stored plan sign-in for ${provider}`;
      failed = true;
      log(JSON.stringify(report, null, 2));
      continue;
    }
    try {
      const res = await send({ provider, model, ...(apiKey ? { apiKey } : {}) });
      const verdict = classifyBilling(provider, res.status, res.headers);
      const errored = res.stopReason === "error";
      Object.assign(report, {
        billing: errored ? "refused" : verdict.billing,
        why: errored ? `stopReason=error; ${verdict.why}` : verdict.why,
        status: res.status,
        stopReason: res.stopReason,
        headers: pickSignalHeaders(res.headers),
      });
    } catch (error) {
      Object.assign(report, {
        billing: "refused",
        why: "request threw",
        error: typeof error?.code === "string" ? error.code : "Error",
      });
    }
    if (report.billing !== expected) failed = true;
    log(JSON.stringify(report, null, 2));
  }
  return failed ? 1 : 0;
}
