import { classifyBilling } from "../packages/pi-sdk-driver/src/response-billing.ts";

export { classifyBilling };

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
