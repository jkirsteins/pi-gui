import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type {
  DesktopAppState,
  SessionRecord,
  WorkspaceRecord,
  WorktreeRecord,
} from "../../../contracts/desktop-state";
import type { TranscriptMessage } from "../../../contracts/timeline-types";
import type { TaskChangesResult } from "../../../contracts/review";
import type { PiDesktopApi } from "../../../contracts/ipc";
import type { PullRequestState } from "../../../contracts/pull-requests";
import { TaskSummaryIcon } from "../../ui/icons";
import type { useWorkbench } from "../workbench/use-workbench";
import { deriveTaskSummary, taskFilesLabel, type TaskSummaryInput } from "./task-summary-model";

interface TaskSummaryCardProps extends TaskSummaryInput {
  readonly api: PiDesktopApi;
  readonly workbench: Pick<ReturnType<typeof useWorkbench>, "setChanges" | "openTool">;
}

interface TaskSummaryProps {
  readonly snapshot: DesktopAppState;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedWorktree: WorktreeRecord | undefined;
  readonly session: SessionRecord | undefined;
  readonly transcript: readonly TranscriptMessage[];
  readonly api: PiDesktopApi;
  readonly workbench: TaskSummaryCardProps["workbench"];
}

const CARD_WIDTH = 300;

const PR_STATE_LABEL: Record<PullRequestState, string> = {
  open: "Open",
  draft: "Draft",
  merged: "Merged",
  closed: "Closed",
};

function Row({
  name,
  label,
  children,
}: {
  name: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="task-summary__row" data-row={name}>
      <span className="task-summary__label">{label}</span>
      <span className="task-summary__value">{children}</span>
    </div>
  );
}

/** The topbar button and card of the selected thread. */
export function TaskSummary({
  snapshot,
  selectedWorkspace,
  selectedWorktree,
  session,
  ...rest
}: TaskSummaryProps) {
  if (snapshot.activeView !== "threads" || !selectedWorkspace || !session) return null;
  return (
    <TaskSummaryCard
      {...rest}
      selectedWorkspace={selectedWorkspace}
      selectedWorktree={selectedWorktree}
      session={session}
      workspaces={snapshot.workspaces}
      childThreadLinks={snapshot.childThreadLinks}
      usage={snapshot.sessionUsageBySession[`${selectedWorkspace.id}:${session.id}`]}
    />
  );
}

function TaskSummaryCard(props: TaskSummaryCardProps) {
  const { api, workbench, selectedWorkspace, session } = props;
  const sessionKey = `${selectedWorkspace.id}:${session.id}`;
  const [open, setOpen] = useState(false);
  const [openFor, setOpenFor] = useState(sessionKey);
  if (openFor !== sessionKey) {
    setOpenFor(sessionKey);
    setOpen(false);
  }
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<CSSProperties>({ visibility: "hidden" });
  const summary = deriveTaskSummary(props);
  const isTask = Boolean(summary.task);
  const [changes, setChanges] = useState<TaskChangesResult | undefined>();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !cardRef.current?.contains(target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      rootRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const top = rect.bottom + 8;
      setPlacement({
        top,
        left: Math.max(8, Math.min(rect.right - CARD_WIDTH, window.innerWidth - CARD_WIDTH - 8)),
        maxHeight: window.innerHeight - top - 8,
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  useEffect(() => {
    if (!open || !isTask) return;
    let cancelled = false;
    setChanges(undefined);
    api
      .getTaskChanges({
        target: { workspaceId: selectedWorkspace.id, sessionId: session.id },
      })
      .then((result) => {
        if (!cancelled) setChanges(result);
      })
      .catch(() => {
        if (!cancelled)
          setChanges({ state: "failed", code: "request-failed", message: "Unavailable" });
      });
    return () => {
      cancelled = true;
    };
  }, [open, isTask, api, selectedWorkspace.id, session.id]);

  const task = summary.task;
  const pullRequests = task?.pullRequests;
  const prState =
    pullRequests === undefined ? "unknown" : pullRequests.length === 0 ? "none" : "listed";

  return (
    <div className="task-summary" ref={rootRef}>
      <div className="shortcut-tooltip-wrap topbar__tooltip-wrap">
        <button
          type="button"
          aria-label="Task summary"
          aria-haspopup="dialog"
          aria-expanded={open}
          data-testid="topbar-task-summary"
          className={`icon-button topbar__icon${open ? " icon-button--active" : ""}`}
          onClick={() => setOpen((value) => !value)}
        >
          <TaskSummaryIcon />
        </button>
        {open ? null : (
          <span className="shortcut-tooltip topbar__tooltip" role="tooltip">
            <span>Task summary</span>
          </span>
        )}
      </div>
      {open
        ? createPortal(
            <div
              ref={cardRef}
              className="task-summary__card"
              style={placement}
              role="dialog"
              aria-label="Task summary"
              data-testid="task-summary"
            >
              <section className="task-summary__section" data-section="environment">
                <h3 className="task-summary__heading">Environment</h3>
                <Row name="environment" label="Environment">
                  {summary.environment}
                </Row>
                {summary.repository ? (
                  <Row name="repository" label="Repository">
                    {summary.repository}
                  </Row>
                ) : null}
                {summary.branch ? (
                  <Row name="branch" label="Branch">
                    {summary.branch}
                  </Row>
                ) : null}
                {summary.worktree ? (
                  <Row name="worktree" label="Worktree">
                    {summary.worktree}
                  </Row>
                ) : null}
              </section>
              <section className="task-summary__section" data-section="chat">
                <h3 className="task-summary__heading">Chat</h3>
                <Row name="cost" label="Cost">
                  <span className={summary.cost === "Unknown" ? "task-summary__muted" : undefined}>
                    {summary.cost}
                  </span>
                </Row>
                <Row name="turns" label="Turns">
                  {summary.turns}
                </Row>
              </section>
              {task ? (
                <>
                  <section className="task-summary__section" data-section="work">
                    <h3 className="task-summary__heading">Work</h3>
                    {task.backlogTask ? (
                      <Row name="task" label="Task">
                        {task.backlogTask}
                      </Row>
                    ) : null}
                    {task.stage ? (
                      <Row name="stage" label="Stage">
                        {task.stage}
                      </Row>
                    ) : null}
                    <Row name="files" label="Files changed">
                      {changes === undefined ? (
                        <span className="task-summary__muted">Counting...</span>
                      ) : changes.state === "available" ? (
                        <>
                          <span>{taskFilesLabel(changes.files, changes.complete)}</span>{" "}
                          <span className="task-summary__added">+{changes.added}</span>{" "}
                          <span className="task-summary__removed">-{changes.removed}</span>{" "}
                          {changes.complete ? null : (
                            <>
                              <span className="task-summary__muted">
                                in the first {changes.files}
                              </span>{" "}
                            </>
                          )}
                          <span className="task-summary__muted">vs {changes.baseRef}</span>
                        </>
                      ) : (
                        <span className="task-summary__muted">Unavailable</span>
                      )}
                    </Row>
                    {changes?.state === "available" ? (
                      <button
                        type="button"
                        className="task-summary__action"
                        onClick={() => {
                          workbench.setChanges({
                            workspaceId: selectedWorkspace.id,
                            selectedPath: null,
                            scope: { kind: "branch", baseRef: changes.baseRef },
                          });
                          workbench.openTool({ kind: "changes" });
                          setOpen(false);
                        }}
                      >
                        Open Changes
                      </button>
                    ) : null}
                  </section>
                  <section
                    className="task-summary__section"
                    data-section="pull-requests"
                    data-state={prState}
                  >
                    <h3 className="task-summary__heading">Pull requests</h3>
                    {pullRequests === undefined ? (
                      <span className="task-summary__muted">Unknown</span>
                    ) : pullRequests.length === 0 ? (
                      <span>No pull request</span>
                    ) : (
                      pullRequests.map((pr) => (
                        <button
                          key={pr.url}
                          type="button"
                          className="task-summary__pr"
                          onClick={() => void api.openExternal(pr.url).catch(() => undefined)}
                        >
                          <span>
                            {pr.repository} #{pr.number}
                          </span>
                          <span className="task-summary__pr-state" data-pr-state={pr.state}>
                            {PR_STATE_LABEL[pr.state]}
                          </span>
                        </button>
                      ))
                    )}
                  </section>
                </>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
