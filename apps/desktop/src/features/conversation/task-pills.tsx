import type { ThreadIndicator } from "../../../contracts/thread-groups";
import type { TaskThread } from "../../../contracts/task-threads";

export interface TaskPillsProps {
  readonly threads: readonly TaskThread[];
  readonly selected: { readonly workspaceId: string; readonly sessionId: string };
  /** The status mark of each thread, by `workspaceId:sessionId`. */
  readonly indicators: ReadonlyMap<string, ThreadIndicator>;
  readonly onSelect: (target: { workspaceId: string; sessionId: string }) => void;
}

export function TaskPills({ threads, selected, indicators, onSelect }: TaskPillsProps) {
  return (
    <div role="tablist" aria-label="Task threads" className="task-pills">
      {threads.map((thread) => {
        const indicator = indicators.get(`${thread.workspaceId}:${thread.sessionId}`) ?? "none";
        const isSelected =
          thread.workspaceId === selected.workspaceId && thread.sessionId === selected.sessionId;
        return (
          <button
            key={`${thread.workspaceId}:${thread.sessionId}`}
            type="button"
            role="tab"
            aria-selected={isSelected}
            className="task-pill"
            data-session-id={thread.sessionId}
            data-indicator={indicator}
            title={thread.role === "helper" ? thread.label : undefined}
            onClick={() =>
              onSelect({ workspaceId: thread.workspaceId, sessionId: thread.sessionId })
            }
          >
            {indicator === "none" ? null : (
              <span
                className={`task-pill__status task-pill__status--${indicator}`}
                aria-hidden="true"
              />
            )}
            <span className="task-pill__label">{thread.label}</span>
          </button>
        );
      })}
    </div>
  );
}
