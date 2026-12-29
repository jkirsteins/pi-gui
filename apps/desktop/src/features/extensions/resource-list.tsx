import { useState, type ReactNode } from "react";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import { useShownValue } from "../../app/actions/pending-values";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";
import { SettingsSwitch } from "../settings/settings-controls";

export interface ResourceListItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly enabled: boolean;
  /** The key of the switch's action: its feedback shows on this row. */
  readonly toggleKey: string;
  /** Undefined when pi cannot change this item, such as a built-in extension. */
  readonly onToggle?: (enabled: boolean) => void;
}

export interface ResourceListGroup {
  readonly label: string;
  readonly items: readonly ResourceListItem[];
}

const COLLAPSED_ROW_COUNT = 6;

/** Cursor-style groups of Codex-style rows: icon tile, name, one-line description, switch. */
export function ResourceList({
  groups,
  icon,
  expanded,
  testId,
  onOpen,
}: {
  readonly groups: readonly ResourceListGroup[];
  readonly icon: ReactNode;
  /** Show every row, as while searching. */
  readonly expanded: boolean;
  readonly testId: string;
  readonly onOpen: (id: string) => void;
}) {
  return (
    <div className="resource-list" data-testid={testId}>
      {groups.map((group) => (
        <ResourceGroup
          expanded={expanded}
          group={group}
          icon={icon}
          key={group.label}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

function ResourceGroup({
  group,
  icon,
  expanded,
  onOpen,
}: {
  readonly group: ResourceListGroup;
  readonly icon: ReactNode;
  readonly expanded: boolean;
  readonly onOpen: (id: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = expanded || showAll ? group.items : group.items.slice(0, COLLAPSED_ROW_COUNT);
  const hiddenCount = group.items.length - visible.length;

  return (
    <section className="settings-section">
      <h3 className="settings-section__title">
        {group.label} <span className="resource-list__count">{group.items.length}</span>
      </h3>
      <div className="settings-group">
        {visible.map((item) => (
          <ResourceRow icon={icon} item={item} key={item.id} onOpen={onOpen} />
        ))}
      </div>
      {hiddenCount > 0 ? (
        <button className="resource-list__more" type="button" onClick={() => setShowAll(true)}>
          Show {hiddenCount} more
        </button>
      ) : null}
    </section>
  );
}

function ResourceRow({
  item,
  icon,
  onOpen,
}: {
  readonly item: ResourceListItem;
  readonly icon: ReactNode;
  readonly onOpen: (id: string) => void;
}) {
  const statuses = useActionStatuses([item.toggleKey]);
  const enabled = useShownValue(item.toggleKey, item.enabled);
  const busy = isActionBusy(statuses);
  return (
    <>
      <div className="resource-row" aria-busy={busy || undefined}>
        <button
          className="resource-row__main"
          data-resource-id={item.id}
          type="button"
          onClick={() => onOpen(item.id)}
        >
          <span className="resource-row__icon" aria-hidden="true">
            {icon}
          </span>
          <span className="resource-row__text">
            <span className="resource-row__title">{item.title}</span>
            <span className="resource-row__description">{item.description}</span>
          </span>
        </button>
        <ActionPendingIndicator statuses={statuses} />
        <SettingsSwitch
          checked={enabled}
          disabled={!item.onToggle}
          label={`Enable ${item.title}`}
          onChange={(enabled) => item.onToggle?.(enabled)}
        />
      </div>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}

export function ResourceEmptyState({
  title,
  body,
}: {
  readonly title: string;
  readonly body: string;
}) {
  return (
    <div className="settings-group resource-empty">
      <div className="resource-empty__title">{title}</div>
      <p className="resource-empty__body">{body}</p>
    </div>
  );
}
