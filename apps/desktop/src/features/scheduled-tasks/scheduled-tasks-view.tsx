import { useMemo, useState } from "react";
import type { ScheduledTaskFilter, ScheduledTaskRecord } from "../../../contracts/desktop-state";
import {
  filterScheduledTasks,
  formatScheduledTaskRowMeta,
} from "../../../contracts/scheduled-tasks";
import type { PiDesktopApi } from "../../../contracts/ipc";
import {
  scheduledTaskDeleteKey,
  scheduledTaskStatusKey,
  SCHEDULED_TASK_INTERVIEW_KEY,
} from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  usePendingKeys,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import { earlyPatch } from "../../app/actions/state-patches";
import type { ScheduledEditorState } from "./scheduled-task-editor";

interface ScheduledTasksViewProps {
  readonly tasks: readonly ScheduledTaskRecord[];
  readonly lastError?: string;
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
  readonly onCreateWithPi: () => void;
  readonly onOpenEditor: (editor: ScheduledEditorState) => void;
}

const FILTERS: readonly { readonly id: ScheduledTaskFilter; readonly label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
  { id: "completed", label: "Completed" },
];

export function ScheduledTasksView({
  tasks,
  lastError,
  api,
  runStateAction,
  onCreateWithPi,
  onOpenEditor,
}: ScheduledTasksViewProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ScheduledTaskFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [menuTaskId, setMenuTaskId] = useState<string | undefined>();
  const interviewStatuses = useActionStatuses([SCHEDULED_TASK_INTERVIEW_KEY]);
  const interviewBusy = isActionBusy(interviewStatuses);
  const visible = useMemo(() => filterScheduledTasks(tasks, filter, query), [tasks, filter, query]);

  return (
    <section className="canvas scheduled-tasks-view" data-testid="scheduled-tasks-view">
      <header className="view-header">
        <div>
          <h1 className="view-header__title">Scheduled tasks</h1>
          <p className="view-header__body">
            Ask pi to schedule tasks, set reminders, or monitor for updates.
          </p>
        </div>
        <div className="view-header__actions">
          <div className="scheduled-create">
            <button
              className="button button--primary"
              data-testid="scheduled-task-create"
              type="button"
              aria-haspopup="menu"
              aria-expanded={createOpen}
              aria-busy={interviewBusy || undefined}
              onClick={() => setCreateOpen((open) => !open)}
            >
              Create
            </button>
            <ActionPendingIndicator statuses={interviewStatuses} />
            {createOpen ? (
              <div className="workspace-menu scheduled-create__menu" role="menu">
                <button
                  className="workspace-menu__item"
                  data-testid="scheduled-task-create-with-pi"
                  disabled={interviewBusy}
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    onCreateWithPi();
                  }}
                >
                  Create with pi
                </button>
                <button
                  className="workspace-menu__item"
                  data-testid="scheduled-task-setup-manually"
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    onOpenEditor({ mode: "create" });
                  }}
                >
                  Set up manually
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>
      <ActionErrorAlert statuses={interviewStatuses} />

      <div className="scheduled-toolbar">
        <input
          aria-label="Search scheduled tasks"
          className="skills-search"
          data-testid="scheduled-task-search"
          placeholder="Search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="scheduled-tabs" role="tablist">
          {FILTERS.map((entry) => (
            <button
              className={`scheduled-tabs__item${filter === entry.id ? " scheduled-tabs__item--active" : ""}`}
              data-testid={`scheduled-task-filter-${entry.id}`}
              key={entry.id}
              role="tab"
              type="button"
              aria-selected={filter === entry.id}
              onClick={() => setFilter(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      {lastError ? <p className="error-banner">{lastError}</p> : null}

      {visible.length === 0 ? (
        <div className="empty-panel" data-testid="scheduled-tasks-empty">
          <h2>{filter === "active" ? "No active scheduled tasks" : "No scheduled tasks"}</h2>
          <p>
            {filter === "active"
              ? "Scheduled tasks run on this device while the app is open. They do not run in the cloud or after you quit."
              : "Create a task manually or ask pi to set one up."}
          </p>
        </div>
      ) : (
        <div className="scheduled-task-list">
          {visible.map((task) => (
            <ScheduledTaskRow
              key={task.id}
              task={task}
              api={api}
              runStateAction={runStateAction}
              menuOpen={menuTaskId === task.id}
              onToggleMenu={() =>
                setMenuTaskId((current) => (current === task.id ? undefined : task.id))
              }
              onCloseMenu={() => setMenuTaskId(undefined)}
              onOpenEditor={onOpenEditor}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function ScheduledTaskRow({
  task,
  api,
  runStateAction,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onOpenEditor,
}: {
  readonly task: ScheduledTaskRecord;
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
  readonly menuOpen: boolean;
  readonly onToggleMenu: () => void;
  readonly onCloseMenu: () => void;
  readonly onOpenEditor: (editor: ScheduledEditorState) => void;
}) {
  const statusKey = scheduledTaskStatusKey(task.id);
  const deleteKey = scheduledTaskDeleteKey(task.id);
  const statuses = useActionStatuses([statusKey, deleteKey]);
  const pending = usePendingKeys([statusKey, deleteKey]);
  const setStatus = (status: "active" | "paused", label: string) => {
    onCloseMenu();
    void runStateAction({
      key: statusKey,
      label,
      quiet: true,
      optimistic: earlyPatch({
        kind: status === "active" ? "resumeTask" : "pauseTask",
        task: task.id,
      }),
      run: () => api.updateScheduledTask(task.id, { status }),
    }).catch(logUnexpectedActionError);
  };
  return (
    <>
      <article
        className="scheduled-task-row"
        data-testid="scheduled-task-row"
        data-task-id={task.id}
        aria-busy={isActionBusy(statuses) || undefined}
      >
        <button
          className="scheduled-task-row__body"
          type="button"
          onClick={() => onOpenEditor({ mode: "edit", taskId: task.id })}
        >
          <strong className="scheduled-task-row__title">{task.title}</strong>
          <span className="scheduled-task-row__meta">{formatScheduledTaskRowMeta(task)}</span>
        </button>
        <span className="scheduled-task-row__menu-wrap">
          <ActionPendingIndicator statuses={statuses} />
          <button
            className="icon-button"
            type="button"
            aria-label={`Actions for ${task.title}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(event) => {
              event.stopPropagation();
              onToggleMenu();
            }}
          >
            …
          </button>
          {menuOpen ? (
            <div className="workspace-menu scheduled-task-row__menu" role="menu">
              {task.status === "paused" ? (
                <button
                  className="workspace-menu__item"
                  type="button"
                  disabled={pending.has(statusKey)}
                  onClick={() => setStatus("active", "Resuming...")}
                >
                  Resume
                </button>
              ) : task.status !== "completed" ? (
                <button
                  className="workspace-menu__item"
                  type="button"
                  disabled={pending.has(statusKey)}
                  onClick={() => setStatus("paused", "Pausing...")}
                >
                  Pause
                </button>
              ) : null}
              <button
                className="workspace-menu__item"
                type="button"
                onClick={() => {
                  onCloseMenu();
                  onOpenEditor({ mode: "edit", taskId: task.id });
                }}
              >
                Edit
              </button>
              <button
                className="workspace-menu__item workspace-menu__item--danger"
                type="button"
                disabled={pending.has(deleteKey)}
                onClick={() => {
                  onCloseMenu();
                  void runStateAction({
                    key: deleteKey,
                    label: "Deleting...",
                    quiet: true,
                    optimistic: earlyPatch({ kind: "deleteTask", task: task.id }),
                    run: () => api.deleteScheduledTask(task.id),
                  }).catch(logUnexpectedActionError);
                }}
              >
                Delete
              </button>
            </div>
          ) : null}
        </span>
      </article>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}
