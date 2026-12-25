import { useEffect, useRef, useState } from "react";
import type { PhoneAccessState, PhonePairingCode } from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";
import type { MessageKey } from "../../i18n/catalog";
import {
  PHONE_PAIRING_KEY,
  PHONE_REVOKE_KEY,
  SETTINGS_PHONE_ACCESS_KEY,
  SETTINGS_REMOTE_RELAY_URL_KEY,
} from "../../app/actions/action-keys";
import { isActionBusy } from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type ActionOutcome,
  type ValueActionOutcome,
} from "../../app/actions/use-desktop-actions";
import { APP_STORE_LINK, openAppStoreLink } from "./app-store-link";
import { PhonePairingCode as PairingPanel } from "./phone-pairing-code";
import { SettingsSwitch } from "./settings-controls";
import { SettingsGroup, SettingsRow } from "./settings-utils";

const PHONE_ACCESS_STATUS_KEYS = {
  off: "settings.general.phoneAccess.status.off",
  connecting: "settings.general.phoneAccess.status.connecting",
  connected: "settings.general.phoneAccess.status.connected",
  reconnecting: "settings.general.phoneAccess.status.reconnecting",
  outdated: "settings.general.phoneAccess.status.outdated",
  unreachable: "settings.general.phoneAccess.status.unreachable",
  unreadable: "settings.general.phoneAccess.status.unreadable",
  stopped: "settings.general.phoneAccess.status.stopped",
} as const satisfies Record<PhoneAccessState["status"], MessageKey>;

const PHONE_BLOCK_STATUSES: readonly PhoneAccessState["status"][] = [
  "connecting",
  "connected",
  "reconnecting",
  "unreachable",
  "outdated",
];

export interface SettingsPhoneSectionProps {
  readonly phoneAccess: PhoneAccessState;
  readonly onSetPhoneAccessEnabled: (enabled: boolean) => void;
  readonly onSetRemoteRelayUrl: (url: string) => Promise<ActionOutcome>;
  readonly onCreatePhonePairing: () => Promise<ValueActionOutcome<PhonePairingCode>>;
  readonly onCancelPhonePairing: (id: string) => void;
  readonly onRevokePhone: (key: string) => void;
}

export function SettingsPhoneSection({
  phoneAccess,
  onSetPhoneAccessEnabled,
  onSetRemoteRelayUrl,
  onCreatePhonePairing,
  onCancelPhonePairing,
  onRevokePhone,
}: SettingsPhoneSectionProps) {
  const { t } = useTranslation();
  const phoneAccessStatuses = useActionStatuses([SETTINGS_PHONE_ACCESS_KEY]);
  const relayStatuses = useActionStatuses([SETTINGS_REMOTE_RELAY_URL_KEY]);
  const relayBusy = isActionBusy(relayStatuses);
  const [relayDraft, setRelayDraft] = useState(phoneAccess.relayUrl);

  useEffect(() => {
    setRelayDraft(phoneAccess.relayUrl);
  }, [phoneAccess.relayUrl]);

  return (
    <SettingsGroup title={t("settings.general.groupPhone")}>
      <SettingsRow
        title={t("settings.general.phoneAccess.title")}
        description={t("settings.general.phoneAccess.status", {
          status: t(PHONE_ACCESS_STATUS_KEYS[phoneAccess.status]),
        })}
        actionStatuses={phoneAccessStatuses}
      >
        <SettingsSwitch
          checked={phoneAccess.enabled}
          disabled={isActionBusy(phoneAccessStatuses)}
          label={t("settings.general.phoneAccess.label")}
          onChange={onSetPhoneAccessEnabled}
        />
      </SettingsRow>
      <SettingsRow
        title={t("settings.general.phoneAccess.relayUrl.title")}
        description={t("settings.general.phoneAccess.relayUrl.description")}
        actionStatuses={relayStatuses}
      >
        <input
          aria-label={t("settings.general.phoneAccess.relayUrl.label")}
          className="settings-text-input"
          spellCheck={false}
          disabled={relayBusy}
          type="text"
          value={relayDraft}
          onChange={(event) => setRelayDraft(event.target.value)}
        />
        <button
          className="button button--secondary"
          disabled={relayBusy}
          type="button"
          onClick={() => {
            onSetRemoteRelayUrl(relayDraft).catch(logUnexpectedActionError);
          }}
        >
          {t("settings.general.phoneAccess.relayUrl.save")}
        </button>
      </SettingsRow>
      <div className="settings-row">
        <div className="settings-row__label">
          <a
            className="settings-row__link"
            href={APP_STORE_LINK.url}
            data-url={APP_STORE_LINK.url}
            onClick={(event) => {
              event.preventDefault();
              openAppStoreLink((url) => window.piApp?.openExternal(url) ?? Promise.resolve());
            }}
          >
            {t("settings.general.phoneAccess.appStore.link", { name: APP_STORE_LINK.name })}
          </a>
        </div>
      </div>
      {PHONE_BLOCK_STATUSES.includes(phoneAccess.status) ? (
        <PhoneBlock
          phoneAccess={phoneAccess}
          onCreatePhonePairing={onCreatePhonePairing}
          onCancelPhonePairing={onCancelPhonePairing}
          onRevokePhone={onRevokePhone}
        />
      ) : null}
    </SettingsGroup>
  );
}

function PhoneBlock({
  phoneAccess,
  onCreatePhonePairing,
  onCancelPhonePairing,
  onRevokePhone,
}: Pick<
  SettingsPhoneSectionProps,
  "phoneAccess" | "onCreatePhonePairing" | "onCancelPhonePairing" | "onRevokePhone"
>) {
  const { t } = useTranslation();
  const [code, setCode] = useState<PhonePairingCode | undefined>();
  const pairingStatuses = useActionStatuses([PHONE_PAIRING_KEY]);
  const revokeStatuses = useActionStatuses([PHONE_REVOKE_KEY]);
  const { phone, awaiting } = phoneAccess;

  useEffect(() => {
    if (awaiting) setCode(undefined);
  }, [awaiting]);

  const cancelRef = useRef(onCancelPhonePairing);
  cancelRef.current = onCancelPhonePairing;
  const codeId = code?.id;
  useEffect(() => {
    if (!codeId) return;
    return () => cancelRef.current(codeId);
  }, [codeId]);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return (
    <>
      <SettingsRow
        title={
          phone
            ? (phone.name ?? t("settings.general.phoneAccess.phone.unnamed"))
            : t("settings.general.phoneAccess.phone.none")
        }
        description={
          phone
            ? [
                t("settings.general.phoneAccess.phone.paired", {
                  date: new Date(phone.pairedAt).toLocaleDateString(),
                }),
                phone.connected
                  ? t("settings.general.phoneAccess.phone.connected")
                  : t("settings.general.phoneAccess.phone.lastSeen", {
                      time: new Date(phone.lastSeen).toLocaleString(),
                    }),
              ].join(" - ")
            : undefined
        }
        actionStatuses={revokeStatuses}
      >
        {phone ? (
          <button
            className="button button--secondary"
            disabled={isActionBusy(revokeStatuses)}
            type="button"
            onClick={() => onRevokePhone(phone.key)}
          >
            {t("settings.general.phoneAccess.phone.revoke")}
          </button>
        ) : null}
      </SettingsRow>
      <SettingsRow
        title={t("settings.general.phoneAccess.pair.title")}
        actionStatuses={pairingStatuses}
      >
        <button
          className="button button--secondary"
          disabled={Boolean(awaiting) || isActionBusy(pairingStatuses)}
          type="button"
          onClick={() => {
            onCreatePhonePairing()
              .then((outcome) => {
                if (outcome.kind !== "succeeded") return;
                if (mounted.current) setCode(outcome.value);
                else cancelRef.current(outcome.value.id);
              })
              .catch(logUnexpectedActionError);
          }}
        >
          {t("settings.general.phoneAccess.pair.button")}
        </button>
      </SettingsRow>
      {code ? (
        <PairingPanel
          payload={code.payload}
          expiresAt={code.expiresAt}
          onClose={() => setCode(undefined)}
        />
      ) : null}
    </>
  );
}
