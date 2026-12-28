import { useMemo, type ReactNode } from "react";
import type { SettingsModelRow } from "../../../contracts/model-options";
import type {
  RuntimeSettingsSnapshot,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import { useTranslation, type MessageKey, type Translate } from "../../i18n";
import { providerAuthKey } from "../../app/actions/action-keys";
import type { ActionStatus } from "../../app/actions/action-tracker";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";

export const THINKING_LEVELS: NonNullable<RuntimeSettingsSnapshot["defaultThinkingLevel"]>[] = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

const THINKING_LABEL_KEYS: Readonly<
  Record<NonNullable<RuntimeSettingsSnapshot["defaultThinkingLevel"]>, MessageKey>
> = {
  off: "settings.thinking.off",
  minimal: "settings.thinking.minimal",
  low: "settings.thinking.low",
  medium: "settings.thinking.medium",
  high: "settings.thinking.high",
  xhigh: "settings.thinking.xhigh",
  max: "settings.thinking.max",
};

export function labelForThinking(
  level: NonNullable<RuntimeSettingsSnapshot["defaultThinkingLevel"]>,
  t: Translate,
): string {
  return t(THINKING_LABEL_KEYS[level]);
}

export function filterProviders(
  providers: readonly RuntimeSnapshot["providers"][number][],
  query: string,
): readonly RuntimeSnapshot["providers"][number][] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return providers;
  }
  return providers.filter((provider) =>
    [provider.id, provider.name, provider.authType].some((value) =>
      value.toLowerCase().includes(normalized),
    ),
  );
}

export function filterModels(
  rows: readonly SettingsModelRow[],
  query: string,
): readonly SettingsModelRow[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return rows;
  }
  return rows.filter(({ record, title, description = "" }) =>
    [record.providerId, record.providerName, record.modelId, record.label, title, description].some(
      (value) => value.toLowerCase().includes(normalized),
    ),
  );
}

/* ── Layout components ────────────────────────────────── */

export function SettingsGroup({
  title,
  description,
  plain = false,
  children,
}: {
  readonly title?: string;
  readonly description?: string;
  /** Lay children out without the rounded card, for tiles and other custom content. */
  readonly plain?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="settings-section">
      {title ? <h3 className="settings-section__title">{title}</h3> : null}
      {description ? <p className="settings-section__description">{description}</p> : null}
      {plain ? children : <div className="settings-group">{children}</div>}
    </div>
  );
}

export function SettingsRow({
  title,
  description,
  actionStatuses = [],
  children,
}: {
  readonly title: string;
  readonly description?: string;
  readonly actionStatuses?: readonly ActionStatus[];
  readonly children?: ReactNode;
}) {
  return (
    <>
      <div className="settings-row" aria-busy={isActionBusy(actionStatuses) || undefined}>
        <div className="settings-row__label">
          <div className="settings-row__title">{title}</div>
          {description ? <div className="settings-row__description">{description}</div> : null}
        </div>
        {children ? (
          <div className="settings-row__control">
            <ActionPendingIndicator statuses={actionStatuses} />
            {children}
          </div>
        ) : null}
      </div>
      <ActionErrorAlert statuses={actionStatuses} />
    </>
  );
}

export function ProviderRow({
  provider,
  onLoginProvider,
  onLogoutProvider,
  onConfigureApiKey,
}: {
  readonly provider: RuntimeSnapshot["providers"][number];
  readonly onLoginProvider: (providerId: string) => void;
  readonly onLogoutProvider: (providerId: string) => void;
  readonly onConfigureApiKey: (provider: RuntimeSnapshot["providers"][number]) => void;
}) {
  const { t } = useTranslation();
  const actionStatuses = useActionStatuses(
    useMemo(() => [providerAuthKey(provider.id)], [provider.id]),
  );
  const busy = isActionBusy(actionStatuses);
  const actions = resolveProviderActions(
    provider,
    t,
    onLoginProvider,
    onLogoutProvider,
    onConfigureApiKey,
  );
  return (
    <>
      <div className="settings-row" aria-busy={busy || undefined}>
        <div className="settings-row__label">
          <div className="settings-row__title">{provider.name}</div>
          <div className="settings-row__description">{describeProviderStatus(provider, t)}</div>
        </div>
        {actions.length > 0 ? (
          <div className="settings-row__actions">
            <ActionPendingIndicator statuses={actionStatuses} />
            {actions.map((action) => (
              <button
                key={action.label}
                className="button button--secondary"
                disabled={action.disabled || busy}
                type="button"
                onClick={action.onClick}
              >
                {action.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <ActionErrorAlert statuses={actionStatuses} />
    </>
  );
}

type Flag = "true" | "false";
const flag = (value: boolean): Flag => String(value) as Flag;

/** A saved API key shows its last 4 characters, after the sign-in state when there is one. */
function describeProviderStatus(
  provider: RuntimeSnapshot["providers"][number],
  t: Translate,
): string {
  const ending = t("settings.provider.status.apiKeyEnding", {
    last4: String(provider.apiKeyLast4),
  });
  const lead = {
    true: `${t("settings.provider.status.oauth")} · `,
    false: "",
  }[flag(provider.authSource === "oauth")];
  return {
    true: `${lead}${ending}`,
    false: describeProviderConnection(provider, t),
  }[flag(provider.apiKeyLast4 !== undefined)];
}

function describeProviderConnection(
  provider: RuntimeSnapshot["providers"][number],
  t: Translate,
): string {
  switch (provider.authSource) {
    case "oauth":
      return t("settings.provider.status.oauth");
    case "auth_file":
      return t("settings.provider.status.authFile");
    case "env":
      return t("settings.provider.status.env");
    case "external":
      return provider.hasAuth
        ? t("settings.provider.status.externalConnected")
        : t("settings.provider.status.configureExternally");
    default:
      if (provider.oauthSupported) {
        return provider.apiKeySetupSupported
          ? t("settings.provider.status.oauthOrApiKey")
          : t("settings.provider.status.oauthOnly");
      }
      if (provider.apiKeySetupSupported) {
        return t("settings.provider.status.apiKey");
      }
      return provider.authType === "api_key"
        ? t("settings.provider.status.apiKey")
        : t("settings.provider.status.builtIn");
  }
}

interface ProviderAction {
  readonly disabled: boolean;
  readonly label: string;
  readonly onClick?: () => void;
}

/** A provider with both sign-in and API keys (OpenAI, OpenRouter, xAI) offers both until connected. */
function resolveProviderActions(
  provider: RuntimeSnapshot["providers"][number],
  t: Translate,
  onLoginProvider: (providerId: string) => void,
  onLogoutProvider: (providerId: string) => void,
  onConfigureApiKey: (provider: RuntimeSnapshot["providers"][number]) => void,
): readonly ProviderAction[] {
  if (provider.authSource === "oauth") {
    const keyLabel = {
      true: t("settings.provider.action.manage"),
      false: t("settings.provider.action.setApiKey"),
    }[flag(provider.apiKeyLast4 !== undefined)];
    return [
      {
        disabled: false,
        label: t("settings.provider.action.logout"),
        onClick: () => onLogoutProvider(provider.id),
      },
      ...[provider]
        .filter((entry) => entry.apiKeySetupSupported)
        .map((entry) => ({
          disabled: false,
          label: keyLabel,
          onClick: () => onConfigureApiKey(entry),
        })),
    ];
  }

  const actions: ProviderAction[] = [];
  if (provider.oauthSupported && provider.authSource === "none") {
    actions.push({
      disabled: false,
      label: t("settings.provider.action.login"),
      onClick: () => onLoginProvider(provider.id),
    });
  }
  if (
    provider.apiKeySetupSupported &&
    (provider.authSource === "none" || provider.authSource === "auth_file")
  ) {
    actions.push({
      disabled: false,
      label:
        provider.authSource === "auth_file"
          ? t("settings.provider.action.manage")
          : t("settings.provider.action.setApiKey"),
      onClick: () => onConfigureApiKey(provider),
    });
  }
  if (actions.length > 0 || provider.authSource === "env" || provider.authSource === "external") {
    return actions;
  }

  return [{ disabled: true, label: t("settings.provider.status.configureExternally") }];
}
