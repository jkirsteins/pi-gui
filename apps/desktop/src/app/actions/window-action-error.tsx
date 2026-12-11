import { ACTIVE_VIEW_KEY, SIDEBAR_COLLAPSED_KEY } from "./action-keys";
import { ActionErrorAlert } from "./action-feedback";
import { useActionStatuses } from "./use-desktop-actions";

const WINDOW_ACTION_KEYS = [ACTIVE_VIEW_KEY, SIDEBAR_COLLAPSED_KEY];

export function WindowActionErrorAlert() {
  const statuses = useActionStatuses(WINDOW_ACTION_KEYS);
  if (statuses.length === 0) {
    return null;
  }
  return (
    <div className="window-action-error" data-testid="window-action-errors">
      <ActionErrorAlert statuses={statuses} />
    </div>
  );
}
