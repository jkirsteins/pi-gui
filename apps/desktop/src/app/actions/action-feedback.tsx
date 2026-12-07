import type { ActionStatus } from "./action-tracker";
import { dismissAction } from "./use-desktop-actions";

export function ActionPendingIndicator({ status }: { readonly status: ActionStatus }) {
  if (status.phase !== "pending" || !status.indicatorVisible) {
    return null;
  }
  return (
    <span className="action-indicator" role="status" aria-label={status.label} title={status.label}>
      <span className="action-indicator__spinner" aria-hidden="true" />
    </span>
  );
}

export function ActionErrorAlert({
  status,
  className,
}: {
  readonly status: ActionStatus;
  readonly className?: string;
}) {
  if (status.phase !== "failed") {
    return null;
  }
  return (
    <div className={`action-error ${className ?? ""}`.trim()} role="alert">
      <span className="action-error__message">{status.error}</span>
      <button
        className="action-error__dismiss"
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          dismissAction(status.key);
        }}
      >
        Dismiss
      </button>
    </div>
  );
}
