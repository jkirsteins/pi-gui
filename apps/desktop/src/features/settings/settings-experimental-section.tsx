import { useTranslation } from "../../i18n";
import { useSpecLayout, writeSpecLayout } from "../extensions/spec-layout-preference";
import { SettingsSegmented } from "./settings-controls";
import { SettingsGroup, SettingsRow } from "./settings-utils";

export function SettingsExperimentalSection() {
  const { t } = useTranslation();
  const layout = useSpecLayout();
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
    </SettingsGroup>
  );
}
