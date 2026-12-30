import type { SidebarQuietMark, ThreadIndicator } from "../../../contracts/thread-groups";
import { quietMarkTitle } from "../../../contracts/quiet-mark-title";
import { MoonIcon } from "../../ui/icons";
import { ModelMarkBadge } from "../threads/model-mark-glyph";
import type { ModelMark } from "../threads/model-mark";
import type { TaskThreadEntry } from "../../../contracts/task-threads";

export interface TaskPillsProps {
  readonly threads: readonly TaskThreadEntry[];
  readonly selected: { readonly workspaceId: string; readonly sessionId: string };
  /** The status mark of each thread, by `workspaceId:sessionId`. */
  readonly indicators: ReadonlyMap<string, ThreadIndicator>;
  /** The CI or sleep mark of each thread that has one, by `workspaceId:sessionId`. */
  readonly quiet?: ReadonlyMap<string, SidebarQuietMark>;
  /** The vendor mark of each thread, by `workspaceId:sessionId`. */
  readonly marks: ReadonlyMap<string, ModelMark>;
  readonly onSelect: (target: { workspaceId: string; sessionId: string }) => void;
}

export function TaskPills({
  threads,
  selected,
  indicators,
  marks,
  quiet,
  onSelect,
}: TaskPillsProps) {
  return (
    <div role="tablist" aria-label="Task threads" className="task-pills">
      {threads.map((thread) => {
        const key = `${thread.workspaceId}:${thread.sessionId}`;
        const indicator = indicators.get(key) ?? "none";
        const quietMarkOf = quiet?.get(key);
        const mark = thread.role === "lead" ? undefined : marks.get(key);
        const isSelected =
          thread.workspaceId === selected.workspaceId && thread.sessionId === selected.sessionId;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-label={thread.label}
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
                aria-hidden={quietMarkOf || indicator === "stalled" ? undefined : "true"}
                title={
                  indicator === "stalled"
                    ? "Task stalled: no activity"
                    : quietMarkOf
                      ? quietMarkTitle(quietMarkOf)
                      : undefined
                }
              >
                {indicator === "sleeping" ? <MoonIcon /> : null}
              </span>
            )}
            <span className="task-pill__label">{thread.label}</span>
            {mark ? <ModelMarkBadge mark={mark} className="task-pill__model-mark" /> : null}
          </button>
        );
      })}
    </div>
  );
}
