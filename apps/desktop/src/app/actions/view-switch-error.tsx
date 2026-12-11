import { ACTIVE_VIEW_KEY } from "./action-keys";
import { ActionErrorAlert } from "./action-feedback";
import { useActionStatuses } from "./use-desktop-actions";

const VIEW_SWITCH_KEYS = [ACTIVE_VIEW_KEY];

export function ViewSwitchErrorAlert() {
  const statuses = useActionStatuses(VIEW_SWITCH_KEYS);
  if (statuses.length === 0) {
    return null;
  }
  return (
    <div className="view-switch-error">
      <ActionErrorAlert statuses={statuses} />
    </div>
  );
}
