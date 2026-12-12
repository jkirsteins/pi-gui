import type { DesktopNotificationPermissionStatus } from "../../../contracts/ipc";
import type { NotificationPreferences } from "../../../contracts/desktop-state";
import { useTranslation, type Translate } from "../../i18n";
import {
  NOTIFICATION_PERMISSION_REQUEST_KEY,
  NOTIFICATION_SETTINGS_OPEN_KEY,
  notificationPreferenceKey,
} from "../../app/actions/action-keys";
import { isActionBusy } from "../../app/actions/action-feedback";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";
import { SettingsSwitch } from "./settings-controls";
import { SettingsGroup, SettingsRow } from "./settings-utils";

interface SettingsNotificationsSectionProps {
  readonly notificationPreferences: NotificationPreferences;
  readonly notificationPermissionStatus: DesktopNotificationPermissionStatus;
  readonly onSetNotificationPreferences: (preferences: Partial<NotificationPreferences>) => void;
  readonly onRequestNotificationPermission: () => void;
  readonly onOpenSystemNotificationSettings: () => void;
}

export function SettingsNotificationsSection({
  notificationPreferences,
  notificationPermissionStatus,
  onSetNotificationPreferences,
  onRequestNotificationPermission,
  onOpenSystemNotificationSettings,
}: SettingsNotificationsSectionProps) {
  const { t } = useTranslation();
  const permissionStatuses = useActionStatuses([
    NOTIFICATION_PERMISSION_REQUEST_KEY,
    NOTIFICATION_SETTINGS_OPEN_KEY,
  ]);
  const failuresStatuses = useActionStatuses([notificationPreferenceKey("backgroundFailure")]);
  const attentionStatuses = useActionStatuses([notificationPreferenceKey("attentionNeeded")]);
  const permissionBusy = isActionBusy(permissionStatuses);
  const statusLabel = labelForPermissionStatus(t, notificationPermissionStatus);
  const statusDescription = descriptionForPermissionStatus(t, notificationPermissionStatus);
  const showAskMacOs = notificationPermissionStatus === "default";
  const showOpenSystemSettings = notificationPermissionStatus === "denied";
  const showRecoveryActions = showAskMacOs || showOpenSystemSettings;

  return (
    <>
      <SettingsGroup
        title={t("settings.notifications.groupSystem")}
        description={t("settings.notifications.groupSystem.description")}
      >
        <SettingsRow
          title={t("settings.notifications.access.title")}
          description={statusDescription}
        >
          <span className="settings-row__value">{statusLabel}</span>
        </SettingsRow>
        {showRecoveryActions ? (
          <SettingsRow
            title={t("settings.notifications.turnOn.title")}
            description={
              showAskMacOs
                ? t("settings.notifications.turnOn.descriptionAsk")
                : t("settings.notifications.turnOn.descriptionOpen")
            }
            actionStatuses={permissionStatuses}
          >
            <div className="settings-row__actions">
              {showAskMacOs ? (
                <button
                  className="button button--secondary"
                  disabled={permissionBusy}
                  type="button"
                  onClick={onRequestNotificationPermission}
                >
                  {t("settings.notifications.turnOn.ask")}
                </button>
              ) : null}
              {showOpenSystemSettings ? (
                <button
                  className="button button--secondary"
                  disabled={permissionBusy}
                  type="button"
                  onClick={onOpenSystemNotificationSettings}
                >
                  {t("settings.notifications.turnOn.openSettings")}
                </button>
              ) : null}
            </div>
          </SettingsRow>
        ) : null}
      </SettingsGroup>

      <SettingsGroup
        title={t("settings.notifications.groupInApp")}
        description={t("settings.notifications.groupInApp.description")}
      >
        <SettingsRow
          title={t("settings.notifications.failures.title")}
          description={t("settings.notifications.failures.description")}
          actionStatuses={failuresStatuses}
        >
          <SettingsSwitch
            checked={notificationPreferences.backgroundFailure}
            disabled={isActionBusy(failuresStatuses)}
            label={t("settings.notifications.failures.title")}
            onChange={(checked) => onSetNotificationPreferences({ backgroundFailure: checked })}
          />
        </SettingsRow>
        <SettingsRow
          title={t("settings.notifications.attention.title")}
          description={t("settings.notifications.attention.description")}
          actionStatuses={attentionStatuses}
        >
          <SettingsSwitch
            checked={notificationPreferences.attentionNeeded}
            disabled={isActionBusy(attentionStatuses)}
            label={t("settings.notifications.attention.title")}
            onChange={(checked) => onSetNotificationPreferences({ attentionNeeded: checked })}
          />
        </SettingsRow>
      </SettingsGroup>
    </>
  );
}

function labelForPermissionStatus(
  t: Translate,
  status: DesktopNotificationPermissionStatus,
): string {
  switch (status) {
    case "granted":
      return t("settings.notifications.access.enabled");
    case "denied":
      return t("settings.notifications.access.turnedOff");
    case "default":
      return t("settings.notifications.access.notEnabled");
    case "unsupported":
      return t("settings.notifications.access.unavailable");
    default:
      return t("settings.notifications.access.checking");
  }
}

function descriptionForPermissionStatus(
  t: Translate,
  status: DesktopNotificationPermissionStatus,
): string {
  switch (status) {
    case "granted":
      return t("settings.notifications.access.descriptionGranted");
    case "denied":
      return t("settings.notifications.access.descriptionDenied");
    case "default":
      return t("settings.notifications.access.descriptionDefault");
    case "unsupported":
      return t("settings.notifications.access.descriptionUnsupported");
    default:
      return t("settings.notifications.access.descriptionChecking");
  }
}
