import { useEffect, useState } from "react";
import type {
  DesktopAppState,
  SessionExtensionDialogRecord,
  TaskProgressView,
  SessionExtensionUiStateRecord,
} from "../../../contracts/desktop-state";
import {
  blockingDependencies,
  type WorkflowNodeView,
  type WorkflowView,
} from "../../../contracts/workflows";
import {
  directBlockers,
  relatedTasks,
  sharedBlockers,
  workflowSteps,
  milestoneName,
} from "../../../contracts/workflow-order";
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
import {
  workflowCounts,
  workflowNodeKind,
  type WorkflowNodeKind,
} from "../../../contracts/workflow-progress";
import { TaskProgressLoop } from "../threads/task-progress-loop";
import { MessageMarkdown } from "../conversation/message-markdown";

interface LeadRef {
  readonly workspaceId: string;
  readonly sessionId: string;
}

export interface DesignApproval {
  readonly lead: LeadRef;
  readonly requestId: string;
  readonly title: string;
  readonly message: string;
}

type UiBySession = Readonly<Record<string, SessionExtensionUiStateRecord>>;

const leadUi = (ui: UiBySession, lead: LeadRef) =>
  ui[`${lead.workspaceId}:${lead.sessionId}`]?.pendingDialogs ?? [];

interface NodeState {
  readonly kind: WorkflowNodeKind;
  readonly label: string;
  readonly detail?: string;
  readonly loop?: string;
}

export function nodeState(
  node: WorkflowNodeView,
  workflow: WorkflowView,
  ui: UiBySession,
  hidden: readonly string[],
  progress?: TaskProgressView,
): NodeState {
  const kind = workflowNodeKind(node, workflow, ui);
  if (kind === "done") return { kind, label: "Done" };
  if (kind === "failed") return { kind, label: "Failed" };
  if (kind === "needs-you")
    return { kind, label: "Needs you", ...(progress?.loop ? { loop: progress.loop } : {}) };
  if (kind === "running")
    return progress
      ? {
          kind,
          label: progress.stageShort,
          detail: progress.line,
          ...(progress.loop ? { loop: progress.loop } : {}),
        }
      : { kind, label: "Running" };
  if (kind === "queued") return { kind, label: "Ready - queued" };
  const ended = blockingDependencies(node, workflow.nodes).filter(
    (id) => workflow.nodes.find((entry) => entry.taskId === id)?.status === "failed",
  );
  if (ended.length > 0)
    return { kind: "waiting", label: `Blocked: ${ended.join(", ")} ended without a merge` };
  const blockers = directBlockers(node, workflow.nodes).filter((id) => !hidden.includes(id));
  return {
    kind: "waiting",
    label: blockers.length > 0 ? `Waiting on ${blockers.join(", ")}` : "Waiting",
  };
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

/** Every open "Approve design" confirm card of the workflow's running leads. */
export function designApprovals(workflow: WorkflowView, ui: UiBySession): DesignApproval[] {
  return workflow.nodes.flatMap((node) =>
    node.status !== "running" || !node.lead
      ? []
      : leadUi(ui, node.lead)
          .filter(
            (dialog): dialog is Extract<SessionExtensionDialogRecord, { kind: "confirm" }> =>
              dialog.kind === "confirm" && dialog.title.startsWith(DESIGN_APPROVAL_TITLE_PREFIX),
          )
          .map((dialog) => ({
            lead: node.lead!,
            requestId: dialog.requestId,
            title: dialog.title,
            message: dialog.message,
          })),
  );
}

function WorkflowBoard({
  workflow,
  sessionExtensionUiBySession,
  progressByLead,
  onOpenLead,
  onApproveDesigns,
}: {
  readonly workflow: WorkflowView;
  readonly sessionExtensionUiBySession: UiBySession;
  readonly progressByLead: Readonly<Record<string, TaskProgressView>>;
  readonly onOpenLead: (lead: LeadRef) => void;
  readonly onApproveDesigns: (approvals: readonly DesignApproval[]) => void;
}) {
  const approvals = designApprovals(workflow, sessionExtensionUiBySession);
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
  const steps = workflowSteps(nodes);
  const isExpanded = (step: readonly WorkflowNodeView[], number: number) =>
    toggled.get(number) ?? !step.every((node) => node.status === "merged");
  const doneCount = (step: readonly WorkflowNodeView[]) =>
    step.filter((node) => node.status === "merged").length;
  const hasFold = (step: readonly WorkflowNodeView[]) =>
    doneCount(step) > 0 && doneCount(step) < step.length;
  const visibleNodes = (step: readonly WorkflowNodeView[], number: number) =>
    !isExpanded(step, number)
      ? []
      : hasFold(step) && !unfolded.get(number)
        ? step.filter((node) => node.status !== "merged")
        : step;
  const shownTasks = new Set(
    steps.flatMap((step, index) => visibleNodes(step, index + 1).map((node) => node.taskId)),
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
  const kindOf = (node: WorkflowNodeView) =>
    nodeState(node, workflow, sessionExtensionUiBySession, []).kind;
  const { merged, running, needsYou, failed } = workflowCounts(
    workflow,
    sessionExtensionUiBySession,
  );
  const slots = nodes.filter((node) => node.status === "running").length;
  const attention = ["failed", "needs-you"].flatMap((kind) =>
    [...nodes]
      .filter((node) => kindOf(node) === kind)
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((node) => ({ node, kind })),
  );
  return (
    <section
      className="workflow-board"
      data-testid="workflow-board"
      data-highlighting={related ? "true" : undefined}
    >
      <h2 className="workflow-board__title">Workflow: {workflow.parentTask}</h2>
      <div className="workflow-board__summary" data-testid="workflow-summary">
        <span>
          <strong>
            {merged} of {nodes.length}
          </strong>{" "}
          done
        </span>
        <ProgressBar label="Workflow progress" now={merged} max={nodes.length} />
        {needsYou > 0 ? <span>{needsYou} needs you</span> : null}
        {running > 0 ? <span>{running} running</span> : null}
        {failed > 0 ? <span>{failed} failed</span> : null}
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
          const number = index + 1;
          const done = doneCount(step);
          const complete = done === step.length;
          const expanded = isExpanded(step, number);
          const shared = sharedBlockers(step, nodes);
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
                <strong>{milestoneName(workflow.milestones, index)}</strong>
                {shared.length > 0 ? (
                  <span className="workflow-board__hint">after {shared.join(", ")}</span>
                ) : null}
                <span className="workflow-board__step-progress">
                  {done} of {step.length} done
                </span>
                <ProgressBar label={`Step ${number} progress`} now={done} max={step.length} />
              </button>
              {expanded ? (
                <ul className="workflow-board__rows">
                  {hasFold(step) ? (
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
                  {visibleNodes(step, number).map((node) => {
                    const state = nodeState(
                      node,
                      workflow,
                      sessionExtensionUiBySession,
                      shared,
                      node.lead
                        ? progressByLead[`${node.lead.workspaceId}:${node.lead.sessionId}`]
                        : undefined,
                    );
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
