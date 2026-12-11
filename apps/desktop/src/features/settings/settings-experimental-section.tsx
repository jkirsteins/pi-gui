import { useTranslation } from "../../i18n";
import { useBaseSyncChip, writeBaseSyncChip } from "../../app/base-sync-preference";
import { useSpecLayout, writeSpecLayout } from "../extensions/spec-layout-preference";
import { useFolderActivity, writeFolderActivity } from "../threads/folder-activity-preference";
import { useQuickAnswers, writeQuickAnswers } from "../threads/quick-answers-preference";
import { SettingsSegmented, SettingsSwitch } from "./settings-controls";
import { SettingsGroup, SettingsRow } from "./settings-utils";

export function SettingsExperimentalSection() {
  const { t } = useTranslation();
  const layout = useSpecLayout();
  const folderActivity = useFolderActivity();
  const quickAnswers = useQuickAnswers();
  const baseSync = useBaseSyncChip();
  return (
    <SettingsGroup>
      <SettingsRow
        title={t("settings.experimental.specLayout.title")}
        description={t("settings.experimental.specLayout.description")}
      >
        <SettingsSegmented
          label={t("settings.experimental.specLayout.label")}
          options={[
            { value: "folded", label: t("settings.experimental.specLayout.folded") },
            { value: "outline", label: t("settings.experimental.specLayout.outline") },
          ]}
          value={layout}
          onChange={writeSpecLayout}
        />
      </SettingsRow>
      <SettingsRow
        title={t("settings.experimental.folderActivity.title")}
        description={t("settings.experimental.folderActivity.description")}
      >
        <SettingsSwitch
          label={t("settings.experimental.folderActivity.label")}
          checked={folderActivity}
          onChange={writeFolderActivity}
        />
      </SettingsRow>
      <SettingsRow
        title={t("settings.experimental.quickAnswers.title")}
        description={t("settings.experimental.quickAnswers.description")}
      >
        <SettingsSwitch
          label={t("settings.experimental.quickAnswers.label")}
          checked={quickAnswers}
          onChange={writeQuickAnswers}
        />
      </SettingsRow>
      <SettingsRow
        title={t("settings.experimental.baseSync.title")}
        description={t("settings.experimental.baseSync.description")}
      >
        <SettingsSwitch
          label={t("settings.experimental.baseSync.label")}
          checked={baseSync}
          onChange={writeBaseSyncChip}
        />
      </SettingsRow>
    </SettingsGroup>
  );
}
