import type { Api, Model } from "@earendil-works/pi-ai";
import type { AgentSession, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type {
  LimitBilling,
  ProviderLimitState,
  ResponseBilling,
  SessionPlanLimit,
  SessionPlanLimits,
  SessionPromptCache,
  SessionTokenCounts,
  SessionRef,
  SessionUsageSnapshot,
  Timestamp,
  WorkspaceRef,
} from "@pi-gui/session-driver";
import { BILLED_PROVIDERS, classifyBilling, type BillingVerdict } from "./response-billing.js";

/**
 * Reads context, cache and usage from pi at a turn boundary. pi owns every
 * number here; this only reshapes it for the desktop contract.
 */
export function readSessionUsage(
  session: AgentSession,
  planLimits: SessionPlanLimits | undefined,
  responseBilling:
    | {
        readonly sessionId: string;
        readonly provider: string;
        readonly billing: ResponseBilling;
      }
    | undefined,
): SessionUsageSnapshot | undefined {
  const model = session.model;
  if (!model) return undefined;

  const stats = session.getSessionStats();
  const contextUsage = stats.contextUsage;
  const compaction = session.settingsManager.getCompactionSettings(model);
  const branch = session.sessionManager.getBranch();

  return {
    ...(contextUsage
      ? {
          context: {
            tokens: contextUsage.tokens,
            contextWindow: contextUsage.contextWindow,
            ...(compaction.enabled && contextUsage.contextWindow > compaction.reserveTokens
              ? { compactAtTokens: contextUsage.contextWindow - compaction.reserveTokens }
              : {}),
          },
        }
      : {}),
    ...withLastTurn(latestAssistantUsage(branch)),
    cache: promptCache(session, model, branch),
    totals: {
      input: stats.tokens.input,
      output: stats.tokens.output,
      cacheRead: stats.tokens.cacheRead,
      cacheWrite: stats.tokens.cacheWrite,
      cost: stats.cost,
    },
    // Kimi Coding is subscription-backed despite API-key auth; pi's footer special-cases it too.
    subscription:
      model.provider === "kimi-coding" || session.modelRuntime.isUsingSubscription(model.provider),
    ...(planLimits && planLimits.provider === model.provider ? { planLimits } : {}),
    ...(BILLED_PROVIDERS.has(model.provider)
      ? {
          billing:
            responseBilling?.sessionId === session.sessionManager.getSessionId() &&
            responseBilling.provider === model.provider
              ? responseBilling.billing
              : "unknown",
        }
      : {}),
  };
}

type BranchEntry = ReturnType<AgentSession["sessionManager"]["getBranch"]>[number];
type SessionModel = NonNullable<AgentSession["model"]>;

interface AssistantUsage {
  readonly counts: SessionTokenCounts;
  readonly provider: string;
  readonly model: string;
  /** When the request started, which is when the provider last touched its cache entry. */
  readonly requestedAtMs: number;
}

function withLastTurn(usage: AssistantUsage | undefined): { lastTurn?: SessionTokenCounts } {
  return usage ? { lastTurn: usage.counts } : {};
}

function latestAssistantUsage(branch: readonly BranchEntry[]): AssistantUsage | undefined {
  for (let index = branch.length - 1; index >= 0; index -= 1) {
    const entry = branch[index];
    if (entry?.type !== "message" || entry.message.role !== "assistant") continue;
    const message = entry.message;
    if (message.stopReason === "aborted" || message.stopReason === "error") continue;
    const { input, output, cacheRead, cacheWrite } = message.usage;
    if (input + output + cacheRead + cacheWrite === 0) continue;
    return {
      counts: { input, output, cacheRead, cacheWrite },
      provider: message.provider,
      model: message.model,
      requestedAtMs: message.timestamp,
    };
  }
  return undefined;
}

function promptCache(
  session: AgentSession,
  model: SessionModel,
  branch: readonly BranchEntry[],
): SessionPromptCache {
  const warming = session.cacheWarmingStatus;
  const nextRefreshAt =
    warming?.state === "scheduled" && warming.nextWarmAt !== undefined
      ? new Date(warming.nextWarmAt).toISOString()
      : undefined;
  const ttlMs = promptCacheTtlMs(model);
  const touchedAtMs = latestCacheTouchMs(model, branch);
  return {
    ...(ttlMs !== undefined ? { lifetimeSeconds: ttlMs / 1000 } : {}),
    ...(ttlMs !== undefined && touchedAtMs !== undefined
      ? { expiresAt: new Date(touchedAtMs + ttlMs).toISOString() }
      : {}),
    ...(nextRefreshAt ? { nextRefreshAt } : {}),
  };
}

/**
 * Mirrors pi's `getPromptCacheTtlMs`, which pi does not export. AgentSession
 * never sets `cacheRetention`, so the tier comes from `PI_CACHE_RETENTION`.
 */
function promptCacheTtlMs(model: SessionModel): number | undefined {
  const retention = process.env.PI_CACHE_RETENTION === "long" ? "long" : "short";
  const seconds = model.promptCache?.[retention];
  return seconds === undefined ? undefined : seconds * 1000;
}

/**
 * Latest request that touched the current model's cache entry: its last reply,
 * or a cache-warming refresh after it. Another model's requests do not count.
 */
function latestCacheTouchMs(
  model: SessionModel,
  branch: readonly BranchEntry[],
): number | undefined {
  const reply = latestAssistantUsage(branch);
  if (!reply || reply.provider !== model.provider || reply.model !== model.id) return undefined;
  let latest = reply.requestedAtMs;
  for (const entry of branch) {
    if (entry.type !== "usage" || entry.kind !== "cache_warm") continue;
    if (entry.provider !== model.provider) continue;
    const at = Date.parse(entry.timestamp);
    if (Number.isFinite(at) && at > latest) latest = at;
  }
  return latest;
}

/**
 * Captures plan-limit headers from provider responses. pi fires
 * `after_provider_response` only on HTTP transports, and pi-gui sessions use SSE
 * (`compat/pi-sse-transport.ts`), so Codex reports them too.
 */
export function createPlanLimitsExtension(options: {
  readonly workspace: WorkspaceRef;
  readonly readings: Map<string, SessionPlanLimits[]>;
  readonly onPlanLimits: (limits: SessionPlanLimits) => void;
  readonly onProviderLimit: (
    sessionRef: SessionRef,
    provider: string,
    report: ProviderLimitReport | undefined,
  ) => void;
  readonly onResponseBilling: (
    sessionRef: SessionRef,
    provider: string,
    billing: ResponseBilling,
  ) => void;
  readonly now?: () => number;
}): ExtensionFactory {
  return (pi) => {
    pi.on("after_provider_response", (event, context) => {
      const provider = context.model?.provider;
      if (!provider) return;
      const classified = classifyProviderResponse(
        event.status,
        event.headers,
        (options.now ?? Date.now)(),
      );
      const verdict = BILLED_PROVIDERS.has(provider)
        ? classifyBilling(provider, event.status, event.headers)
        : undefined;
      // pi types the context model as Model<any>.
      const model = context.model as Model<Api> | undefined;
      const billing = limitBilling(
        provider,
        verdict,
        model ? context.modelRegistry.isUsingOAuth(model) : false,
      );
      const limits = parsePlanLimitHeaders(event.headers);
      const accountLimits = parsePlanLimitHeaders(event.headers, undefined, false);
      options.onProviderLimit(
        {
          workspaceId: options.workspace.workspaceId,
          sessionId: context.sessionManager.getSessionId(),
        },
        provider,
        classified
          ? {
              provider,
              model: context.model?.id ?? "",
              modelName: context.model?.name || context.model?.id || "",
              ...(billing ? { billing } : {}),
              ...classified,
              ...(accountLimits.length > 0 ? { limits: accountLimits } : {}),
            }
          : undefined,
      );
      if (verdict) {
        if (verdict.billing !== "refused") {
          options.onResponseBilling(
            {
              workspaceId: options.workspace.workspaceId,
              sessionId: context.sessionManager.getSessionId(),
            },
            provider,
            verdict.billing,
          );
        }
      }
      if (limits.length === 0) return;
      const reportedAt = new Date((options.now ?? Date.now)()).toISOString();
      const { history, latest } = recordPlanReading(options.readings.get(provider) ?? [], {
        provider,
        limits,
        reportedAt,
      });
      options.readings.set(provider, history);
      options.onPlanLimits(latest);
    });
  };
}

export interface ProviderResponseClass {
  readonly state: ProviderLimitState;
  readonly resetsAt?: Timestamp;
}

export interface ProviderLimitReport extends ProviderResponseClass {
  readonly provider: string;
  readonly model: string;
  readonly modelName: string;
  readonly billing?: LimitBilling;
  readonly limits?: readonly SessionPlanLimit[];
}

/** The response decides the billing type; when it does not say, the sign-in does. */
export function limitBilling(
  provider: string,
  verdict: BillingVerdict | undefined,
  planSignIn: boolean,
): LimitBilling | undefined {
  if (provider === "claude-bridge") return "plan";
  if (!verdict) return undefined;
  if (verdict.billing === "plan" || verdict.billing === "extra_usage") return "plan";
  if (verdict.billing === "api_key") return "apiKey";
  return planSignIn ? "plan" : "apiKey";
}

/** Same extra-usage rules as the lifecycle plugin's `readUsage`; the plugin stays independent of the driver. */
export function classifyProviderResponse(
  status: number,
  rawHeaders: Readonly<Record<string, string>> | undefined,
  nowMs: number,
): ProviderResponseClass | undefined {
  const headers = new Map<string, string>();
  for (const [name, value] of Object.entries(rawHeaders ?? {})) {
    headers.set(name.toLowerCase(), String(value).trim().toLowerCase());
  }
  const prefix = "anthropic-ratelimit-unified-";
  const unified = [...headers.keys()].some((name) => name.startsWith(prefix));
  const unifiedStatus = headers.get(`${prefix}status`);
  const overage = headers.get(`${prefix}overage-status`);
  const overageAllowed = overage === "allowed" || overage === "allowed_warning";

  if (status === 429 || (unifiedStatus === "rejected" && !overageAllowed)) {
    const reset = Number(headers.get(`${prefix}reset`));
    const retryAfter = Number(headers.get("retry-after"));
    const resetMs =
      headers.get(`${prefix}reset`) && Number.isFinite(reset) && reset > 0
        ? reset * 1000
        : headers.get("retry-after") && Number.isFinite(retryAfter) && retryAfter >= 0
          ? nowMs + retryAfter * 1000
          : undefined;
    const resetsAt = resetMs === undefined ? undefined : isoTime(resetMs);
    return { state: "refused", ...(resetsAt ? { resetsAt } : {}) };
  }
  if (headers.get(`${prefix}representative-claim`)?.startsWith("overage")) {
    return { state: "extraUsage" };
  }
  if (unifiedStatus === "rejected" && overageAllowed) return { state: "extraUsage" };
  if (unified) return { state: "plan" };
  if (status < 400) return { state: "served" };
  return undefined;
}

export function parsePlanLimitHeaders(
  rawHeaders: Readonly<Record<string, string>>,
  nowMs = Date.now(),
  modelWeekAsWeekly = true,
): SessionPlanLimit[] {
  const headers = new Map(
    Object.entries(rawHeaders).map(([name, value]) => [name.toLowerCase(), value]),
  );
  const number = (name: string): number | undefined => {
    const raw = headers.get(name);
    if (raw === undefined || raw.trim() === "") return undefined;
    const value = Number(raw);
    return Number.isFinite(value) ? value : undefined;
  };
  const epochSeconds = (name: string): string | undefined => {
    const value = number(name);
    return value !== undefined && value > 0 ? isoTime(value * 1000) : undefined;
  };

  const limits: SessionPlanLimit[] = [];

  // ChatGPT subscription (Codex): verified against a live response on 2026-09-24.
  for (const slot of ["primary", "secondary"] as const) {
    const windowMinutes = number(`x-codex-${slot}-window-minutes`);
    const usedPercent = number(`x-codex-${slot}-used-percent`);
    if (!windowMinutes || usedPercent === undefined) continue;
    const resetAfter = number(`x-codex-${slot}-reset-after-seconds`);
    const resetsAt =
      epochSeconds(`x-codex-${slot}-reset-at`) ??
      (resetAfter ? isoTime(nowMs + resetAfter * 1000) : undefined);
    limits.push({ windowMinutes, usedPercent, ...(resetsAt ? { resetsAt } : {}) });
  }

  // Claude subscription unified limits: utilization is a 0-1 fraction.
  // Captured responses: plugins/lifecycle/test/usage.test.ts.
  for (const [slot, windowMinutes] of [
    ["5h", 5 * 60],
    ["7d", 7 * 24 * 60],
  ] as const) {
    const utilization = number(`anthropic-ratelimit-unified-${slot}-utilization`);
    if (utilization === undefined) continue;
    const resetsAt = epochSeconds(`anthropic-ratelimit-unified-${slot}-reset`);
    limits.push({
      windowMinutes,
      usedPercent: utilization * 100,
      ...(resetsAt ? { resetsAt } : {}),
    });
  }

  const claimed =
    headers.get("anthropic-ratelimit-unified-status")?.trim() === "rejected"
      ? claimWindowMinutes(
          headers.get("anthropic-ratelimit-unified-representative-claim")?.trim(),
          modelWeekAsWeekly,
        )
      : undefined;
  if (claimed !== undefined) {
    const unifiedReset = epochSeconds("anthropic-ratelimit-unified-reset");
    const index = limits.findIndex((limit) => limit.windowMinutes === claimed);
    const existing = index >= 0 ? limits[index] : undefined;
    const resetsAt =
      unifiedReset ??
      epochSeconds(`anthropic-ratelimit-unified-${claimed === 300 ? "5h" : "7d"}-reset`);
    const reached: SessionPlanLimit = {
      windowMinutes: claimed,
      usedPercent: Math.max(existing?.usedPercent ?? 0, 100),
      ...(resetsAt ? { resetsAt } : {}),
    };
    if (index >= 0) limits[index] = reached;
    else if (claimed === 300) limits.unshift(reached);
    else limits.push(reached);
  }

  return limits;
}

function isoTime(ms: number): string | undefined {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function claimWindowMinutes(
  claim: string | undefined,
  modelWeekAsWeekly: boolean,
): number | undefined {
  if (claim === "five_hour") return 5 * 60;
  if (claim === "seven_day" || (modelWeekAsWeekly && claim?.startsWith("seven_day")))
    return 7 * 24 * 60;
  return undefined;
}

const READINGS_WINDOW_MS = 60 * 60_000;

/** Adds a reading to a provider's history and tags each limit with the oldest reading of the last hour. */
function recordPlanReading(
  history: readonly SessionPlanLimits[],
  reading: SessionPlanLimits,
): { history: SessionPlanLimits[]; latest: SessionPlanLimits } {
  const readingMs = Date.parse(reading.reportedAt);
  const kept = history.filter(
    (entry) => readingMs - Date.parse(entry.reportedAt) <= READINGS_WINDOW_MS,
  );
  const before = kept.filter((entry) => Date.parse(entry.reportedAt) < readingMs);
  const limits = reading.limits.map((limit) => {
    for (const entry of before) {
      const match = entry.limits.find(
        (candidate) => candidate.windowMinutes === limit.windowMinutes,
      );
      if (match) {
        return {
          ...limit,
          earlier: { usedPercent: match.usedPercent, reportedAt: entry.reportedAt },
        };
      }
    }
    return limit;
  });
  return { history: [...kept, reading], latest: { ...reading, limits } };
}
