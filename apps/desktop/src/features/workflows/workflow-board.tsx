import { useEffect, useState } from "react";
import type { DesktopAppState, TaskProgressView } from "../../../contracts/desktop-state";
import type { LeadDecisionSettings } from "../../../contracts/lead-decisions";
import type { WorkflowView } from "../../../contracts/workflows";
import { relatedTasks } from "../../../contracts/workflow-order";
import {
  workflowBoard,
  type BoardModelStep,
  type DesignApproval,
} from "../../../contracts/workflow-board";
import { DESIGN_APPROVAL_TITLE_PREFIX } from "../../../../../plugins/lifecycle/src/approval-title";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { DESIGN_APPROVAL_ORIGIN, hostUiResponseKey } from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  useActiveActionKeys,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import type { WorkflowNodeKind } from "../../../contracts/workflow-progress";
import { TaskProgressLoop } from "../threads/task-progress-loop";
import { MessageMarkdown } from "../conversation/message-markdown";

interface LeadRef {
  readonly workspaceId: string;
  readonly sessionId: string;
}

function StatusIcon({ kind }: { readonly kind: WorkflowNodeKind | "check" }) {
  const common = {
    className: "workflow-board__icon",
    "data-testid": "workflow-status-icon",
    "data-icon": kind,
    "aria-hidden": true,
    viewBox: "0 0 16 16",
  } as const;
  switch (kind) {
    case "done":
    case "check":
      return (
        <svg {...common} data-testid={kind === "check" ? undefined : common["data-testid"]}>
          <circle cx="8" cy="8" r="7" fill="var(--success)" />
          <path
            d="M4.8 8.2l2.2 2.2 4.2-4.6"
            fill="none"
            stroke="var(--main)"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "running":
      return (
        <svg {...common} className="workflow-board__icon workflow-board__icon--spin">
          <circle
            cx="8"
            cy="8"
            r="6.2"
            fill="none"
            stroke="color-mix(in srgb, var(--success) 25%, transparent)"
            strokeWidth="2"
          />
          <path
            d="M8 1.8a6.2 6.2 0 0 1 6.2 6.2"
            fill="none"
            stroke="var(--success)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "needs-you":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="7" fill="color-mix(in srgb, var(--warning) 25%, transparent)" />
          <circle cx="8" cy="8" r="3.6" fill="var(--warning-ink)" />
        </svg>
      );
    case "failed":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="7" fill="var(--error)" />
          <path
            d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2"
            stroke="var(--main)"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
    case "queued":
      return (
        <svg {...common}>
          <circle
            cx="8"
            cy="8"
            r="6.2"
            fill="none"
            stroke="var(--muted-strong)"
            strokeWidth="1.5"
            strokeDasharray="2.4 2.4"
          />
        </svg>
      );
    case "skipped":
      return (
        <svg {...common}>
          <circle
            cx="8"
            cy="8"
            r="6.2"
            fill="none"
            stroke="var(--muted-strong)"
            strokeWidth="1.5"
          />
          <path d="M5 8h6" stroke="var(--muted-strong)" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle
            cx="8"
            cy="8"
            r="6.2"
            fill="none"
            stroke="var(--muted-subtle)"
            strokeWidth="1.5"
          />
        </svg>
      );
  }
}

function ProgressBar({
  label,
  now,
  max,
}: {
  readonly label: string;
  readonly now: number;
  readonly max: number;
}) {
  return (
    <div
      className="workflow-board__progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuenow={now}
      aria-valuemax={max}
    >
      <span style={{ width: `${max > 0 ? (now / max) * 100 : 0}%` }} />
    </div>
  );
}

function WorkflowBoard({
  workflow,
  sessionExtensionUiBySession,
  progressByLead,
  leadDecisions,
  onOpenLead,
  onApproveDesigns,
}: {
  readonly workflow: WorkflowView;
  readonly sessionExtensionUiBySession: UiBySession;
  readonly progressByLead: Readonly<Record<string, TaskProgressView>>;
  readonly leadDecisions: LeadDecisionSettings | undefined;
  readonly onOpenLead: (lead: LeadRef) => void;
  readonly onApproveDesigns: (approvals: readonly DesignApproval[]) => void;
}) {
  const board = workflowBoard(workflow, sessionExtensionUiBySession, leadDecisions, progressByLead);
  const { approvals } = board;
  const approvalKey = (a: DesignApproval) =>
    hostUiResponseKey(a.lead.workspaceId, a.lead.sessionId, a.requestId);
  // The cards leave `approvals` while their answers are pending; the tracker still holds those
  // answers, so the panel also watches this workflow's leads' approval keys that carry the origin.
  const listedKeys = new Set(approvals.map(approvalKey));
  const leadPrefixes = workflow.nodes.flatMap((node) =>
    node.lead ? [hostUiResponseKey(node.lead.workspaceId, node.lead.sessionId, "")] : [],
  );
  const activeKeys = useActiveActionKeys();
  const watchedKeys = [
    ...new Set([
      ...listedKeys,
      ...[...activeKeys].filter((key) => leadPrefixes.some((prefix) => key.startsWith(prefix))),
    ]),
  ];
  const approvalStatuses = useActionStatuses(watchedKeys).filter(
    (status) =>
      status.phase !== "idle" &&
      (listedKeys.has(status.key) || status.origin === DESIGN_APPROVAL_ORIGIN),
  );
  const approving = isActionBusy(approvalStatuses);
  const [toggled, setToggled] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [unfolded, setUnfolded] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [hoveredTask, setHoveredTask] = useState<string | null>(null);
  const [focusedTask, setFocusedTask] = useState<string | null>(null);
  const { nodes } = workflow;
  const { steps } = board;
  const isExpanded = (step: BoardModelStep) => toggled.get(step.number) ?? !step.complete;
  const visibleRows = (step: BoardModelStep) =>
    !isExpanded(step)
      ? []
      : step.hasFold && !unfolded.get(step.number)
        ? step.rows.filter(({ node }) => node.status !== "merged")
        : step.rows;
  const shownTasks = new Set(
    steps.flatMap((step) => visibleRows(step).map(({ node }) => node.taskId)),
  );
  // A row that unmounts (its step collapsed) gets no blur or mouse leave.
  const activeTask =
    [hoveredTask, focusedTask].find((id) => id !== null && shownTasks.has(id)) ?? null;
  useEffect(() => {
    if (hoveredTask !== null && !shownTasks.has(hoveredTask)) setHoveredTask(null);
    if (focusedTask !== null && !shownTasks.has(focusedTask)) setFocusedTask(null);
  });
  const related = activeTask ? relatedTasks(activeTask, nodes) : null;
  const relationOf = (taskId: string) =>
    !related
      ? undefined
      : taskId === activeTask
        ? "self"
        : related.upstream.has(taskId)
          ? "upstream"
          : related.downstream.has(taskId)
            ? "downstream"
            : "other";
  const { merged, running, needsYou, failed, skipped } = board.counts;
  const { slots, attention } = board;
  return (
    <section
      className="workflow-board"
      data-testid="workflow-board"
      data-highlighting={related ? "true" : undefined}
    >
      <h2 className="workflow-board__title">{board.title}</h2>
      <div className="workflow-board__summary" data-testid="workflow-summary">
        <span>
          <strong>
            {merged} of {nodes.length}
          </strong>{" "}
          done
        </span>
        <ProgressBar label="Workflow progress" now={merged} max={nodes.length} />
        {(
          [
            [needsYou, "needs you"],
            [running, "running"],
            [failed, "failed"],
            [skipped, "skipped"],
          ] as const
        ).map(([count, label]) =>
          count > 0 ? (
            <span key={label}>
              {count} {label}
            </span>
          ) : null,
        )}
        <span className="workflow-board__slots">
          {slots} of {workflow.concurrency} slots in use
        </span>
      </div>
      {attention.length > 0 ? (
        <div className="workflow-board__attention" data-testid="workflow-attention">
          {attention.map(({ node, kind }) => (
            <button
              key={node.taskId}
              type="button"
              className="workflow-board__attention-item"
              data-testid="workflow-attention-item"
              data-task-id={node.taskId}
              data-status={kind}
              disabled={!node.lead}
              onClick={() => node.lead && onOpenLead(node.lead)}
            >
              <StatusIcon kind={kind as WorkflowNodeKind} />
              <span>
                <strong>
                  {node.taskId} {kind === "failed" ? "failed" : "needs you"}
                </strong>{" "}
                - {node.title}
              </span>
            </button>
          ))}
        </div>
      ) : null}
      <ol className="workflow-board__steps">
        {steps.map((step, index) => {
          const { number, done, complete, shared } = step;
          const expanded = isExpanded(step);
          return (
            <li
              key={number}
              className="workflow-board__step"
              data-testid="workflow-step"
              data-step={number}
              data-complete={complete}
            >
              <span className="workflow-board__marker" data-testid="workflow-step-marker">
                {complete ? <StatusIcon kind="check" /> : number}
              </span>
              {index < steps.length - 1 ? (
                <span
                  className="workflow-board__line"
                  data-testid="workflow-step-line"
                  data-complete={complete}
                  aria-hidden="true"
                />
              ) : null}
              <button
                type="button"
                className="workflow-board__step-toggle"
                data-testid="workflow-step-toggle"
                aria-expanded={expanded}
                onClick={() => setToggled(new Map(toggled).set(number, !expanded))}
              >
                <strong>{step.name}</strong>
                {shared.length > 0 ? (
                  <span className="workflow-board__hint">after {shared.join(", ")}</span>
                ) : null}
                <span className="workflow-board__step-progress">
                  {done} of {step.rows.length} done
                </span>
                <ProgressBar label={`Step ${number} progress`} now={done} max={step.rows.length} />
              </button>
              {expanded ? (
                <ul className="workflow-board__rows">
                  {step.hasFold ? (
                    <li>
                      <button
                        type="button"
                        className="workflow-board__done-fold"
                        data-testid="workflow-done-fold"
                        aria-expanded={unfolded.get(number) === true}
                        onClick={() =>
                          setUnfolded(new Map(unfolded).set(number, !unfolded.get(number)))
                        }
                      >
                        {done} done
                      </button>
                    </li>
                  ) : null}
                  {visibleRows(step).map(({ node, state }) => {
                    return (
                      <li key={node.taskId}>
                        <button
                          type="button"
                          className="workflow-board__row"
                          data-testid="workflow-row"
                          data-task-id={node.taskId}
                          data-status={state.kind}
                          data-relation={relationOf(node.taskId)}
                          aria-disabled={!node.lead}
                          onClick={() => node.lead && onOpenLead(node.lead)}
                          onMouseEnter={() => setHoveredTask(node.taskId)}
                          onMouseLeave={() => setHoveredTask(null)}
                          onFocus={() => setFocusedTask(node.taskId)}
                          onBlur={() => setFocusedTask(null)}
                        >
                          <StatusIcon kind={state.kind} />
                          <span className="workflow-board__id">{node.taskId}</span>
                          <span className="workflow-board__name">{node.title}</span>
                          {state.loop ? (
                            <TaskProgressLoop text={state.loop} testId="workflow-loop" />
                          ) : null}
                          <span
                            className={
                              state.detail
                                ? "workflow-board__status workflow-board__status--progress"
                                : "workflow-board__status"
                            }
                            data-testid="workflow-status"
                            title={state.detail}
                          >
                            {state.label}
                          </span>
                        </button>
                        {node.error ? <p className="workflow-board__error">{node.error}</p> : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ol>
      {approvals.length > 0 || approvalStatuses.length > 0 ? (
        <div className="workflow-board__designs" data-testid="workflow-designs">
          <h3>Designs ready for approval</h3>
          {approvals.map((approval) => (
            <div key={approval.requestId} className="workflow-board__design">
              <strong>{approval.title.slice(DESIGN_APPROVAL_TITLE_PREFIX.length)}</strong>
              <MessageMarkdown text={approval.message} />
            </div>
          ))}
          {approvals.length > 0 ? (
            <button
              type="button"
              className="button button--primary"
              disabled={approving}
              aria-busy={approving || undefined}
              onClick={() => onApproveDesigns(approvals)}
            >
              Approve {approvals.length} {approvals.length === 1 ? "design" : "designs"}
            </button>
          ) : null}
          <ActionPendingIndicator statuses={approvalStatuses} />
          <ActionErrorAlert statuses={approvalStatuses} />
        </div>
      ) : null}
    </section>
  );
}

/** The board of the selected thread, when that thread is a workflow thread. */
export function WorkflowPane({
  snapshot,
  api,
  runStateAction,
  onOpen,
}: {
  readonly snapshot: DesktopAppState;
  readonly api: PiDesktopApi | undefined;
  readonly runStateAction: RunStateAction;
  readonly onOpen: (lead: LeadRef) => void;
}) {
  const workflow = snapshot.workflows.find(
    (entry) =>
      entry.workspaceId === snapshot.selectedWorkspaceId &&
      entry.sessionId === snapshot.selectedSessionId,
  );
  if (!workflow) return null;
  return (
    <WorkflowBoard
      key={workflow.id}
      workflow={workflow}
      sessionExtensionUiBySession={snapshot.sessionExtensionUiBySession}
      progressByLead={Object.fromEntries(
        snapshot.workspaces.flatMap((workspace) =>
          workspace.sessions.flatMap((session) =>
            session.taskProgress ? [[`${workspace.id}:${session.id}`, session.taskProgress]] : [],
          ),
        ),
      )}
      leadDecisions={snapshot.leadDecisions}
      onOpenLead={onOpen}
      onApproveDesigns={(approvals) => {
        if (!api) return;
        for (const { lead, requestId } of approvals) {
          void runStateAction({
            key: hostUiResponseKey(lead.workspaceId, lead.sessionId, requestId),
            label: "Approving...",
            origin: DESIGN_APPROVAL_ORIGIN,
            run: () =>
              api.respondToHostUiRequest(lead.workspaceId, lead.sessionId, {
                requestId,
                confirmed: true,
              }),
          }).catch(logUnexpectedActionError);
        }
      }}
    />
  );
}
