import type { ActionStatus } from "./action-tracker";
import { dismissAction } from "./use-desktop-actions";

export function isActionBusy(statuses: readonly ActionStatus[]): boolean {
  return statuses.some((status) => status.phase === "pending");
}

export function ActionPendingIndicator({
  statuses,
  showLabel = false,
}: {
  readonly statuses: readonly ActionStatus[];
  readonly showLabel?: boolean;
}) {
  return (
    <>
      {statuses.map((status) =>
        status.phase === "pending" && status.indicatorVisible ? (
          <span
            key={status.key}
            className={
              showLabel ? "action-indicator action-indicator--labelled" : "action-indicator"
            }
            role="status"
            aria-label={status.label}
            title={status.label}
          >
            <span className="action-indicator__spinner" aria-hidden="true" />
            {showLabel ? (
              <span className="action-indicator__label" aria-hidden="true">
                {status.label}
              </span>
            ) : null}
          </span>
        ) : null,
      )}
    </>
  );
}

export function ActionErrorAlert({
  statuses,
  className,
}: {
  readonly statuses: readonly ActionStatus[];
  readonly className?: string;
}) {
  return (
    <>
      {statuses.map((status) =>
        status.phase === "failed" ? (
          <div key={status.key} className={`action-error ${className ?? ""}`.trim()} role="alert">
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
        ) : null,
      )}
    </>
  );
}
