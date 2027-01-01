import {
  BILLING_LABELS,
  missingCredentialMessage,
  type BillingType,
} from "@pi-gui/session-driver/billing";
import type {
  RuntimeModelRecord,
  RuntimeProviderRecord,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";

/** A model the New thread picker offers. */
export interface PickerModel {
  readonly providerId: string;
  readonly modelId: string;
  readonly label: string;
  readonly billing?: BillingType;
}

export interface ThinkingOption {
  readonly value: string;
  readonly label: string;
  readonly description: string;
}

export const THINKING_OPTIONS: readonly ThinkingOption[] = [
  {
    value: "low",
    label: "Low",
    description: "Fast responses with lighter reasoning",
  },
  {
    value: "medium",
    label: "Medium",
    description: "Balances speed and reasoning depth for everyday tasks",
  },
  {
    value: "high",
    label: "High",
    description: "Greater reasoning depth for complex problems",
  },
  {
    value: "xhigh",
    label: "Extra High",
    description: "Extra high reasoning depth for complex problems",
  },
  {
    value: "max",
    label: "Max",
    description: "Maximum reasoning depth for supported models",
  },
];

export function providerRank(provider: RuntimeProviderRecord): number {
  if (provider.hasAuth) {
    return 0;
  }
  if (provider.id === "openai" || provider.id === "openai-codex" || provider.id === "anthropic") {
    return 1;
  }
  if (provider.oauthSupported) {
    return 2;
  }
  return 3;
}

function providerRankForId(
  providers: readonly RuntimeProviderRecord[],
  providerId: string,
): number {
  const provider = providers.find((entry) => entry.id === providerId);
  return provider ? providerRank(provider) : 99;
}

export interface ModelSelection {
  readonly provider?: string | undefined;
  readonly modelId?: string | undefined;
  readonly billing?: BillingType | undefined;
  /** A lifecycle role thread: only lines with this billing type are offered. */
  readonly lockedBilling?: BillingType | undefined;
}

/** One line of the model pickers: a model and, for Anthropic and OpenAI, how it is billed. */
export interface ModelPickerChoice {
  readonly providerId: string;
  readonly modelId: string;
  /** Set for Anthropic and OpenAI models only. */
  readonly billing?: BillingType;
  /** "Anthropic - Plan"; the provider id for other providers. */
  readonly group: string;
  /** "Opus 5.5"; for other providers, the provider name and the model label. */
  readonly name: string;
  /** "Anthropic - Opus 5.5 - Plan"; equal to name for other providers. */
  readonly label: string;
}

/** One model row of Settings > Models. */
export interface SettingsModelRow {
  readonly record: RuntimeModelRecord;
  readonly title: string;
  /** The title, with the billing types for Anthropic and OpenAI models. */
  readonly name: string;
  /** The line under the title: the billing types, or the provider and model id. */
  readonly detail: string;
  readonly enabled: boolean;
  /** Another entry than its own enables it, so removing its own cannot turn it off. */
  readonly matched: boolean;
  /** The entries of pi's enabledModels that turning the row off removes. */
  readonly patterns: readonly string[];
}

const BRIDGE = "claude-bridge";

const MAKERS: Readonly<Record<string, string>> = {
  anthropic: "Anthropic",
  [BRIDGE]: "Anthropic",
  openai: "OpenAI",
  "openai-codex": "OpenAI",
};

/** Extra usage signs in with the plan, so it is ready when the plan is. */
const readinessKey = (billing: BillingType) => (billing === "api" ? "api" : "plan");

function billingReady(runtime: RuntimeSnapshot, providerId: string, billing: BillingType): boolean {
  const ready = runtime.providers.find((entry) => entry.id === providerId)?.billing;
  return ready?.[readinessKey(billing)] === true;
}

/** The model's name without the maker's prefix and the bridge's context suffix. */
function shortModelName(label: string): string {
  return label.replace(/^Claude /, "").replace(/ 1M$/, "");
}

const enabled = (model: RuntimeModelRecord) => model.scope !== "off";

/** The bridge's record of an `anthropic` model, while a plan sign-in hides the bridge. */
function hiddenBridgeRecord(
  runtime: RuntimeSnapshot,
  model: RuntimeModelRecord,
): RuntimeModelRecord | undefined {
  if (model.providerId !== "anthropic" || !billingReady(runtime, "anthropic", "plan")) {
    return undefined;
  }
  return runtime.models.find(
    (entry) => entry.providerId === BRIDGE && entry.modelId === model.modelId,
  );
}

function planSource(runtime: RuntimeSnapshot, maker: "Anthropic" | "OpenAI"): string | undefined {
  const sources = maker === "Anthropic" ? ["anthropic", BRIDGE] : ["openai-codex"];
  return sources.find((providerId) => billingReady(runtime, providerId, "plan"));
}

/** The available, enabled records of one provider; an `anthropic` one also counts the hidden bridge's entry. */
function sourceRecords(
  runtime: RuntimeSnapshot,
  providerId: string,
): readonly RuntimeModelRecord[] {
  return runtime.models.filter(
    (model) =>
      model.providerId === providerId &&
      model.available &&
      (enabled(model) || [hiddenBridgeRecord(runtime, model)].some((b) => b && enabled(b))),
  );
}

function billedChoice(model: RuntimeModelRecord, billing: BillingType): ModelPickerChoice {
  const maker = MAKERS[model.providerId]!;
  const name = shortModelName(model.label);
  return {
    providerId: model.providerId,
    modelId: model.modelId,
    billing,
    group: `${maker} - ${BILLING_LABELS[billing]}`,
    name,
    label: `${maker} - ${name} - ${BILLING_LABELS[billing]}`,
  };
}

function billedChoices(runtime: RuntimeSnapshot, current?: ModelSelection): ModelPickerChoice[] {
  return (["Anthropic", "OpenAI"] as const).flatMap((maker) => {
    const plan = planSource(runtime, maker);
    const lines = new Map(
      (plan ? sourceRecords(runtime, plan) : []).map((model) => [model.modelId, model]),
    );
    // A thread that runs on the bridge keeps its line there.
    if (
      maker === "Anthropic" &&
      current?.provider === BRIDGE &&
      billingReady(runtime, BRIDGE, "plan")
    ) {
      const own = sourceRecords(runtime, BRIDGE).find((model) => model.modelId === current.modelId);
      if (own) lines.set(own.modelId, own);
    }
    // The bridge cannot bill extra usage.
    const extraProvider = maker === "Anthropic" ? "anthropic" : "openai-codex";
    const extra = billingReady(runtime, extraProvider, "extra_usage")
      ? sourceRecords(runtime, extraProvider)
      : [];
    const apiProvider = maker === "Anthropic" ? "anthropic" : "openai";
    const api = billingReady(runtime, apiProvider, "api")
      ? sourceRecords(runtime, apiProvider).filter(enabled)
      : [];
    const sorted = (choices: ModelPickerChoice[]) =>
      choices.sort((left, right) => left.name.localeCompare(right.name));
    return [
      ...sorted([...lines.values()].map((model) => billedChoice(model, "plan"))),
      ...sorted(extra.map((model) => billedChoice(model, "extra_usage"))),
      ...sorted(api.map((model) => billedChoice(model, "api"))),
    ];
  });
}

function otherName(model: RuntimeModelRecord): string {
  return `${model.providerName} \u00b7 ${model.label}`;
}

/** Every model the pickers offer: the Anthropic and OpenAI groups first, then other providers. */
export function modelChoices(
  runtime: RuntimeSnapshot | undefined,
  current?: ModelSelection,
): readonly ModelPickerChoice[] {
  if (!runtime) {
    return [];
  }

  const others = runtime.models
    .filter((model) => !MAKERS[model.providerId] && model.available && enabled(model))
    .sort((left, right) => {
      const providerCompare =
        providerRankForId(runtime.providers, left.providerId) -
        providerRankForId(runtime.providers, right.providerId);
      if (providerCompare !== 0) {
        return providerCompare;
      }
      return `${left.providerName} ${left.label}`.localeCompare(
        `${right.providerName} ${right.label}`,
      );
    })
    .map((model) => ({
      providerId: model.providerId,
      modelId: model.modelId,
      group: model.providerId,
      name: otherName(model),
      label: otherName(model),
    }));
  const all = [...billedChoices(runtime, current), ...others];
  const locked = current?.lockedBilling;
  return locked ? all.filter((choice) => "billing" in choice && choice.billing === locked) : all;
}

/** The billing type a thread on this provider gets when nobody picks one. */
export function defaultBillingOf(
  runtime: RuntimeSnapshot | undefined,
  providerId: string,
): BillingType | undefined {
  if (!MAKERS[providerId]) return undefined;
  if (runtime && billingReady(runtime, providerId, "plan")) return "plan";
  return providerId === "anthropic" || providerId === "openai" ? "api" : "plan";
}

/** The offered models once each, with the billing type a pick without one gives. */
export function pickerModels(
  runtime: RuntimeSnapshot | undefined,
  current?: ModelSelection,
): readonly PickerModel[] {
  const byModel = new Map<string, ModelPickerChoice>();
  const choices = modelChoices(runtime, current);
  for (const choice of choices) {
    const key = `${choice.providerId}:${choice.modelId}`;
    const keepsBilling =
      current?.provider === choice.providerId &&
      choices.some(
        (other) => other.providerId === choice.providerId && other.billing === current.billing,
      );
    const wanted =
      keepsBilling && current.billing
        ? current.billing
        : defaultBillingOf(runtime, choice.providerId);
    if (!byModel.has(key) || choice.billing === wanted) byModel.set(key, choice);
  }
  return [...byModel.values()].map(({ providerId, modelId, label, billing }) => ({
    providerId,
    modelId,
    label,
    ...(billing ? { billing } : {}),
  }));
}

/** The default model list: a line per model and billing type, and the line of the saved default. */
export function defaultModelLines(runtime: RuntimeSnapshot | undefined, saved: ModelSelection) {
  const lines = modelChoices(runtime, saved).map((choice) => ({
    ...choice,
    value: [choice.providerId, choice.modelId, choice.billing].filter(Boolean).join(":"),
  }));
  const ofModel = lines.filter(
    (line) => line.providerId === saved.provider && line.modelId === saved.modelId,
  );
  // A saved billing type that is not offered selects nothing; without one the default rule applies.
  const shown = saved.billing
    ? ofModel.find((line) => line.billing === saved.billing)
    : (ofModel.find((line) => line.billing === defaultBillingOf(runtime, line.providerId)) ??
      ofModel[0]);
  return { lines, value: shown?.value };
}

/** Names a selection, also one the pickers do not offer. */
export function modelLabel(
  runtime: RuntimeSnapshot | undefined,
  selection: { provider: string; modelId: string; billing?: BillingType },
): string {
  const { provider, modelId } = selection;
  const maker = MAKERS[provider];
  if (!maker) return `${provider}:${modelId}`;
  const record = runtime?.models.find(
    (model) => model.providerId === provider && model.modelId === modelId,
  );
  const name = record ? shortModelName(record.label) : modelId;
  const billing = selection.billing ?? defaultBillingOf(runtime, provider);
  // "Sign in with ChatGPT" on openai is not a proven plan, so no plan is claimed for it.
  if (!billing || (provider === "openai" && billing !== "api")) return `${maker} - ${name}`;
  return `${maker} - ${name} - ${BILLING_LABELS[billing]}`;
}

/** The notice text when the selection's billing type has no credential. */
export function missingBilling(
  runtime: RuntimeSnapshot,
  selection: ModelSelection,
): string | undefined {
  const { provider } = selection;
  if (!provider) return undefined;
  const billing = selection.billing ?? (provider === BRIDGE ? "plan" : undefined);
  const record = runtime.providers.find((entry) => entry.id === provider);
  if (!billing || !record?.billing || record.billing[readinessKey(billing)]) return undefined;
  return missingCredentialMessage(provider, billing);
}

/** The saved enabled patterns, and the patterns of the available models that are on. */
export function enabledModelLists(runtime: RuntimeSnapshot | undefined): {
  readonly patterns: readonly string[];
  readonly enabled: readonly string[];
} {
  const available = (runtime?.models ?? []).filter((model) => model.available);
  const pattern = (model: RuntimeModelRecord) => `${model.providerId}/${model.modelId}`;
  const saved = runtime?.settings.enabledModelPatterns ?? [];
  // No saved patterns means pi enables every available model.
  return {
    patterns: saved.length === 0 ? available.map(pattern) : saved,
    enabled: available.filter(enabled).map(pattern),
  };
}

/** The runtime with each available model on or off as `patterns` say, for a pick not yet answered. */
export function withEnabledModels(
  runtime: RuntimeSnapshot | undefined,
  patterns: readonly string[],
): RuntimeSnapshot | undefined {
  if (!runtime) return undefined;
  const on = new Set(patterns);
  return {
    ...runtime,
    models: runtime.models.map((model) => {
      if (!model.available) return model;
      const listed = on.has(`${model.providerId}/${model.modelId}`);
      if (listed === enabled(model)) return model;
      return { ...model, scope: listed ? "listed" : "off" };
    }),
  };
}

/** Settings > Models: a row per record the pickers can use. */
export function settingsModelRows(runtime: RuntimeSnapshot | undefined): {
  readonly connected: readonly SettingsModelRow[];
  readonly unconnected: readonly SettingsModelRow[];
} {
  if (!runtime) return { connected: [], unconnected: [] };
  const sources = new Set<string>();
  const plans = new Set<string>();
  for (const maker of ["Anthropic", "OpenAI"] as const) {
    const plan = planSource(runtime, maker);
    if (plan) plans.add(plan);
    const apiProvider = maker === "Anthropic" ? "anthropic" : "openai";
    for (const providerId of [plan, apiProvider]) {
      if (providerId && (providerId === plan || billingReady(runtime, providerId, "api"))) {
        sources.add(providerId);
      }
    }
  }
  const row = (model: RuntimeModelRecord, connected: boolean): SettingsModelRow => {
    const bridge = connected ? hiddenBridgeRecord(runtime, model) : undefined;
    const maker = MAKERS[model.providerId];
    const types = [
      ...(plans.has(model.providerId) ? [BILLING_LABELS.plan] : []),
      ...(billingReady(runtime, model.providerId, "api") ? [BILLING_LABELS.api] : []),
    ];
    const records = bridge ? [model, bridge] : [model];
    const title = maker ? shortModelName(model.label) : model.label;
    const listed = connected
      ? `${maker} - ${types.join(", ")}`
      : model.providerId === "openai-codex"
        ? `${maker} - ${BILLING_LABELS.plan}`
        : maker;
    return {
      record: model,
      title,
      name: maker ? `${title} (${listed})` : title,
      detail: maker ? listed! : `${model.providerName} \u00b7 ${model.providerId}/${model.modelId}`,
      enabled: records.some(enabled),
      matched: records.some((entry) => entry.scope === "matched"),
      patterns: records.map((entry) => `${entry.providerId}/${entry.modelId}`),
    };
  };
  return {
    connected: runtime.models
      .filter(
        (model) => model.available && (!MAKERS[model.providerId] || sources.has(model.providerId)),
      )
      .map((model) => row(model, true)),
    unconnected: runtime.models
      .filter((model) => !model.available && model.providerId !== BRIDGE)
      .map((model) => row(model, false)),
  };
}

/** The model lines as the composer's `/model` menu and buttons take them. */
export function modelOptionLines(runtime: RuntimeSnapshot | undefined, current?: ModelSelection) {
  return modelChoices(runtime, current).map((choice) => ({
    value: choice.billing ? `${choice.modelId}:${choice.billing}` : choice.modelId,
    label: choice.label,
    description: choice.billing ? "" : choice.modelId,
    providerId: choice.providerId,
    modelId: choice.modelId,
    group: choice.group,
    billing: choice.billing,
  }));
}

/** What a picked option writes after its command: the model id of a model line. */
export function slashArgument(option: {
  readonly value: string;
  readonly modelId?: string;
}): string {
  return option.modelId ?? option.value;
}

/** The billing type a selection shows: the stored one, else the one the first send will store. */
export function shownBilling(
  runtime: RuntimeSnapshot | undefined,
  selection: ModelSelection,
): BillingType | undefined {
  if (!selection.provider) return selection.billing;
  return selection.billing ?? defaultBillingOf(runtime, selection.provider);
}

export function isSelectedLine(
  line: {
    readonly providerId: string;
    readonly modelId: string;
    readonly billing?: BillingType | undefined;
  },
  selection: ModelSelection,
): boolean {
  return (
    line.providerId === selection.provider &&
    line.modelId === selection.modelId &&
    line.billing === selection.billing
  );
}

export function offersSelection(runtime: RuntimeSnapshot, selection: ModelSelection): boolean {
  return modelChoices(runtime, selection).some(
    (choice) => choice.providerId === selection.provider && choice.modelId === selection.modelId,
  );
}

/** Providers with a credential that works; an Anthropic or OpenAI one needs a ready billing type. */
export function connectedProviderCount(runtime: RuntimeSnapshot): number {
  return runtime.providers.filter((provider) =>
    provider.billing ? provider.billing.plan || provider.billing.api : provider.hasAuth,
  ).length;
}
