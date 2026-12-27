import assert from "node:assert/strict";
import test from "node:test";
import { classifyBilling, runProof } from "./plan-billing.mjs";

const upper = (h) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toUpperCase(), v]));
const U = "anthropic-ratelimit-unified-";
const unified = (status, claim, overage) => ({
  [`${U}status`]: status,
  [`${U}representative-claim`]: claim,
  [`${U}overage-status`]: overage,
});

const A_PLAN = {
  ...unified("allowed", "seven_day", "rejected"),
  "anthropic-organization-id": "secret-org",
  "anthropic-ratelimit-unified-7d-utilization": "0.23",
};
const A_EXTRA = unified("allowed", "overage", "allowed");
const A_KEY = {
  "anthropic-ratelimit-requests-limit": "50",
  "anthropic-ratelimit-tokens-remaining": "1000",
  "anthropic-organization-id": "secret-org",
};

const codexWindow = (used, credits = "True") => ({
  "x-codex-plan-type": "prolite",
  "x-codex-primary-window-minutes": "10080",
  "x-codex-primary-used-percent": String(used),
  "x-codex-secondary-window-minutes": "0",
  "x-codex-secondary-used-percent": "0",
  "x-codex-credits-has-credits": credits,
  "x-codex-credits-unlimited": "False",
});
const withoutPlanType = ({ "x-codex-plan-type": _omit, ...rest }) => rest;
const O_PLAN = {
  ...codexWindow(7),
  "x-codex-turn-state": "secret-turn-state",
  "x-oai-request-id": "secret-request-id",
  "set-cookie": "secret-cookie",
};
const O_KEY = { "x-ratelimit-limit-requests": "500", "x-ratelimit-remaining-tokens": "1" };

test("anthropic responses get the right billing type", () => {
  const cases = [
    [200, A_PLAN, "plan"],
    [200, A_EXTRA, "extra_usage"],
    [200, unified("rejected", "five_hour", "allowed_warning"), "extra_usage"],
    [429, unified("rejected", "five_hour", "rejected"), "refused"],
    [200, A_KEY, "api_key"],
    [200, {}, "unknown"],
    [401, {}, "refused"],
    [200, { [`${U}7d-utilization`]: "0.23" }, "unknown"],
    [200, { [`${U}status`]: "allowed" }, "unknown"],
    [200, unified("allowed", "unknown_window", "rejected"), "unknown"],
  ];
  for (const [status, headers, billing] of cases) {
    assert.equal(classifyBilling("anthropic", status, headers).billing, billing);
  }
  assert.equal(classifyBilling("anthropic", 200, upper(A_PLAN)).billing, "plan");
});

test("openai responses get the right billing type", () => {
  const cases = [
    ["openai-codex", 200, O_PLAN, "plan"],
    ["openai-codex", 200, codexWindow(100), "extra_usage"],
    ["openai-codex", 429, codexWindow(100, "False"), "refused"],
    ["openai", 200, O_KEY, "api_key"],
    ["openai-codex", 200, {}, "unknown"],
    ["openai", 401, {}, "refused"],
    [
      "openai-codex",
      200,
      {
        ...codexWindow(7),
        "x-codex-secondary-window-minutes": "300",
        "x-codex-secondary-used-percent": "100",
      },
      "extra_usage",
    ],
    ["openai-codex", 200, { "x-codex-turn-state": "secret-turn-state" }, "unknown"],
    ["openai-codex", 200, withoutPlanType(codexWindow(7)), "unknown"],
    ["openai-codex", 200, codexWindow(100, "False"), "unknown"],
  ];
  for (const [provider, status, headers, billing] of cases) {
    assert.equal(classifyBilling(provider, status, headers).billing, billing);
  }
  assert.equal(classifyBilling("openai-codex", 200, upper(O_PLAN)).billing, "plan");
});

const ok = (headers, extra = {}) => ({ status: 200, headers, stopReason: "stop", ...extra });
const SECRETS = [
  "secret-turn-state",
  "secret-org",
  "secret-request-id",
  "secret-cookie",
  "fake-key-in-message",
  "req_fake_id",
];

function fakeSend(byTarget) {
  const calls = [];
  const send = async (req) => {
    calls.push(req);
    const key = `${req.provider}${req.apiKey ? ":key" : ""}`;
    const value = byTarget[key];
    if (value instanceof Error) throw value;
    return value;
  };
  return { send, calls };
}

async function proof(env, byTarget, signedIn = () => true) {
  const { send, calls } = fakeSend(byTarget);
  const lines = [];
  const code = await runProof({
    env,
    send,
    hasPlanSignIn: async (p) => signedIn(p),
    log: (l) => lines.push(l),
  });
  return { code, calls, lines };
}

test("a missing api key is skipped without failing", async () => {
  const { code, calls, lines } = await proof(
    { OPENAI_API_KEY: "" },
    { anthropic: ok(A_PLAN), "openai-codex": ok(O_PLAN) },
  );
  assert.equal(calls.length, 2);
  assert.deepEqual(
    calls.map((c) => [c.provider, c.apiKey]),
    [
      ["anthropic", undefined],
      ["openai-codex", undefined],
    ],
  );
  assert.ok(lines.some((l) => l.startsWith("skipped:") && l.includes("anthropic")));
  assert.ok(lines.some((l) => l.startsWith("skipped:") && l.includes("openai")));
  assert.equal(code, 0);
});

test("any billing other than the expected one fails the proof", async () => {
  const plans = { anthropic: ok(A_PLAN), "openai-codex": ok(O_PLAN) };
  const keys = { "anthropic:key": ok(A_KEY), "openai:key": ok(O_KEY) };
  const env = { ANTHROPIC_API_KEY: "ant-key", OPENAI_API_KEY: "oai-key" };
  const leaky = new Error("fake-key-in-message req_fake_id");
  const leakyError = ok(O_PLAN, {
    stopReason: "error",
    errorMessage: "fake-key-in-message req_fake_id",
  });
  // [env, responses, exit code, signedIn, refused provider/part, other plan provider]
  const cases = [
    [{}, { ...plans, anthropic: ok(A_EXTRA) }, 1],
    [{}, { ...plans, "openai-codex": ok(O_KEY) }, 1],
    [{}, { ...plans, anthropic: new Error("boom") }, 1, undefined, "anthropic", "openai-codex"],
    [
      {},
      { ...plans, "openai-codex": ok(O_PLAN, { stopReason: "error" }) },
      1,
      undefined,
      "openai-codex",
      "anthropic",
    ],
    [{}, { ...plans, anthropic: ok({}) }, 1],
    [env, { ...plans, ...keys }, 0],
    [env, { ...plans, ...keys, "openai:key": ok(O_PLAN) }, 1],
    [{}, { ...plans, anthropic: leaky }, 1, undefined, "anthropic", "openai-codex"],
    [{}, { ...plans, "openai-codex": leakyError }, 1, undefined, "openai-codex", "anthropic"],
    [
      { ANTHROPIC_API_KEY: "ant-key" },
      { ...plans, ...keys },
      1,
      (p) => p !== "anthropic",
      "anthropic",
      "openai-codex",
    ],
  ];
  for (const [index, [e, byTarget, expected, signedIn, failing, other]] of cases.entries()) {
    const { code, calls, lines } = await proof(e, byTarget, signedIn);
    assert.equal(code, expected, `case ${index + 1}`);
    const log = lines.join("\n");
    for (const s of SECRETS) assert.ok(!log.includes(s), `log leaked ${s}`);
    if (e === env) {
      assert.equal(calls.find((c) => c.provider === "anthropic" && c.apiKey)?.apiKey, "ant-key");
      assert.equal(calls.find((c) => c.provider === "openai" && c.apiKey)?.apiKey, "oai-key");
    }
    if (failing) {
      const reports = lines.filter((l) => !l.startsWith("skipped:")).map((l) => JSON.parse(l));
      const planReport = (provider) =>
        reports.find((r) => r.part === "plan" && r.provider === provider);
      assert.equal(planReport(failing)?.billing, "refused", `case ${index + 1} failing`);
      assert.equal(planReport(other)?.billing, "plan", `case ${index + 1} other`);
    }
    if (signedIn) {
      assert.ok(!calls.some((c) => c.provider === "anthropic" && !c.apiKey));
      assert.ok(calls.some((c) => c.provider === "openai-codex" && !c.apiKey));
      assert.ok(calls.some((c) => c.provider === "anthropic" && c.apiKey));
    }
  }
});
