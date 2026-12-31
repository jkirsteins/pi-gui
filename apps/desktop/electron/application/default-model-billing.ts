import type { BillingType } from "@pi-gui/session-driver/billing";
import type { ModelSettingsSnapshot } from "@pi-gui/session-driver/runtime-types";

/** The billing type saved next to the default model it was picked with. */
export interface DefaultModelBilling {
  readonly provider: string;
  readonly modelId: string;
  readonly billing: BillingType;
}

/** By settings owner ("app" for shared settings, else the owner's workspace id) and model. */
export type DefaultModelBillingRecords = Readonly<Record<string, DefaultModelBilling>>;

export const SHARED_DEFAULT_KEY = "app";

const recordKey = (ownerKey: string, model: { provider?: string; modelId?: string }) =>
  [ownerKey, model.provider, model.modelId].join("\n");

/** The billing type last saved with the model that is the default now. */
export function savedDefaultBilling(
  records: DefaultModelBillingRecords,
  ownerKey: string,
  settings: Pick<ModelSettingsSnapshot, "defaultProvider" | "defaultModelId">,
): BillingType | undefined {
  const model = { provider: settings.defaultProvider, modelId: settings.defaultModelId };
  return (records[recordKey(ownerKey, model)] ?? records[recordKey(SHARED_DEFAULT_KEY, model)])
    ?.billing;
}

export function withDefaultBilling(
  records: DefaultModelBillingRecords,
  ownerKey: string,
  model: { readonly provider: string; readonly modelId: string },
  billing: BillingType | undefined,
): DefaultModelBillingRecords {
  const changed = recordKey(ownerKey, model);
  const others = Object.fromEntries(Object.entries(records).filter(([key]) => key !== changed));
  const { provider, modelId } = model;
  return billing ? { ...others, [changed]: { provider, modelId, billing } } : others;
}
