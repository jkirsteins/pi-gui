import type { BillingType } from "@pi-gui/session-driver/billing";
import type { ModelSettingsSnapshot } from "@pi-gui/session-driver/runtime-types";

/** The billing type saved next to the default model it was picked with. */
export interface DefaultModelBilling {
  readonly provider: string;
  readonly modelId: string;
  readonly billing: BillingType;
}

/** By settings owner: "app" for shared settings, else the owner's workspace id. */
export type DefaultModelBillingRecords = Readonly<Record<string, DefaultModelBilling>>;

export const SHARED_DEFAULT_KEY = "app";

/** The saved billing type, only while the default is still the model it was saved with. */
export function savedDefaultBilling(
  records: DefaultModelBillingRecords,
  ownerKey: string,
  settings: Pick<ModelSettingsSnapshot, "defaultProvider" | "defaultModelId">,
): BillingType | undefined {
  const saved = records[ownerKey] ?? records[SHARED_DEFAULT_KEY];
  return saved &&
    saved.provider === settings.defaultProvider &&
    saved.modelId === settings.defaultModelId
    ? saved.billing
    : undefined;
}

export function withDefaultBilling(
  records: DefaultModelBillingRecords,
  ownerKey: string,
  value: DefaultModelBilling | undefined,
): DefaultModelBillingRecords {
  const others = Object.fromEntries(Object.entries(records).filter(([key]) => key !== ownerKey));
  return value ? { ...others, [ownerKey]: value } : others;
}
