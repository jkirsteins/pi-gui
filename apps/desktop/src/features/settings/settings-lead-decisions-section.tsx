import {
  resolveDecisions,
  type LeadDecisionType,
  type LeadDecisionValue,
  type LeadDecisionSettings,
} from "../../../contracts/lead-decisions";
import { useTranslation } from "../../i18n";
import { SettingsSegmented } from "./settings-controls";
import { SettingsGroup } from "./settings-utils";

interface SettingsLeadDecisionsSectionProps {
  /** The selected project's id. */
  readonly workspaceId: string;
  readonly settings: LeadDecisionSettings;
  readonly onSetDefault: (type: LeadDecisionType, value: LeadDecisionValue) => void;
}

/** One row per decision type with the project's default: Ask me or Lead decides. */
export function SettingsLeadDecisionsSection({
  workspaceId,
  settings,
  onSetDefault,
}: SettingsLeadDecisionsSectionProps) {
  const { t } = useTranslation();
  const rows = resolveDecisions(settings, { rootWorkspaceId: workspaceId });
  const options = [
    { value: "ask" as const, label: t("leadDecisions.ask") },
    { value: "lead" as const, label: t("leadDecisions.lead") },
  ];
  return (
    <SettingsGroup>
      {rows.map((row) => (
        <div
          className="settings-row"
          data-testid={`lead-decision-row-${row.type}`}
          data-value={row.value}
          key={row.type}
        >
          <div className="settings-row__label">
            <div className="settings-row__title">{row.label}</div>
            <div className="settings-row__description">{row.description}</div>
          </div>
          <div className="settings-row__control">
            <SettingsSegmented
              label={row.label}
              options={options}
              value={row.value}
              onChange={(value) => onSetDefault(row.type, value)}
            />
          </div>
        </div>
      ))}
    </SettingsGroup>
  );
}
