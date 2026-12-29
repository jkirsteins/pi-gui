import type { Ref } from "react";
import { useTranslation } from "../../i18n";
import { SidebarToggleIcon } from "../../ui/icons";

interface SidebarToggleButtonProps {
  readonly collapsed: boolean;
  readonly shortcutLabel: string;
  readonly startupProblems: boolean;
  readonly onToggle: () => void;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function SidebarToggleButton({
  collapsed,
  shortcutLabel,
  startupProblems,
  onToggle,
  ref,
}: SidebarToggleButtonProps) {
  const { t } = useTranslation();
  return (
    <div className="shortcut-tooltip-wrap sidebar-toggle">
      <button
        aria-label={startupProblems ? t("startupProblems.toggleLabel") : "Toggle sidebar"}
        aria-pressed={!collapsed}
        className="icon-button sidebar-toggle__button"
        data-testid="sidebar-toggle"
        ref={ref}
        type="button"
        onClick={onToggle}
      >
        <SidebarToggleIcon />
        {startupProblems ? (
          <span className="sidebar-toggle__dot" data-testid="sidebar-toggle-startup-dot" />
        ) : null}
      </button>
      <span className="shortcut-tooltip sidebar-toggle__tooltip" role="tooltip">
        <span>Toggle sidebar</span>
        <kbd>{shortcutLabel}</kbd>
      </span>
    </div>
  );
}
