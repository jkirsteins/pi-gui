import { createContext, useContext } from "react";
import type { AppView } from "../../../contracts/desktop-state";
import { threadStartTitle, type ThreadStartRecord } from "../../../contracts/thread-start";

export interface ThreadStartActions {
  readonly activeView: AppView;
  readonly selectedStartId: string;
  readonly select: (startId: string) => void;
}

export const ThreadStartActionsContext = createContext<ThreadStartActions | undefined>(undefined);

export function ThreadStartRow({ start }: { readonly start: ThreadStartRecord }) {
  const actions = useContext(ThreadStartActionsContext);
  const selected = actions?.activeView === "thread-start" && actions.selectedStartId === start.id;
  const classes = ["session-row", "run-row", selected ? "session-row--active" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={classes}
      data-testid="thread-start-row"
      data-state={start.status}
      onClick={() => actions?.select(start.id)}
    >
      <button
        className="session-row__select"
        type="button"
        aria-label={`${threadStartTitle(start)} (${start.status === "running" ? "starting" : "failed"})`}
        onClick={(event) => {
          event.stopPropagation();
          actions?.select(start.id);
        }}
      >
        <span className="session-row__leading">
          <span className={`run-row__mark run-row__mark--${start.status}`}>
            {start.status === "running" ? (
              <span className="session-row__status session-row__status--running" />
            ) : (
              <span className="run-row__dot" />
            )}
          </span>
        </span>
        <span className="session-row__body">
          <span className="session-row__title-line">
            <span className="session-row__title">{threadStartTitle(start)}</span>
          </span>
        </span>
      </button>
    </div>
  );
}
