import type {
  DesktopAppState,
  SessionExtensionDialogRecord,
  SessionExtensionUiStateRecord,
} from "../../../contracts/desktop-state";
import {
  blockingDependencies,
  type WorkflowNodeView,
  type WorkflowView,
} from "../../../contracts/workflows";
import { isWorkflowQuestion } from "../../../contracts/workflow-cards";
import { DESIGN_APPROVAL_TITLE_PREFIX } from "../../../../../plugins/lifecycle/src/approval-title";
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

export function nodeStatusLabel(
  node: WorkflowNodeView,
  workflow: WorkflowView,
  ui: UiBySession,
): string {
  if (node.status === "merged") return "Done";
  if (node.status === "failed") return "Failed";
  if (node.status === "running")
    return node.lead && leadUi(ui, node.lead).some((dialog) => !isWorkflowQuestion(dialog))
      ? "Needs you"
      : "Running";
  const blockers = blockingDependencies(node, workflow.nodes);
  const ended = blockers.filter(
    (id) => workflow.nodes.find((entry) => entry.taskId === id)?.status === "failed",
  );
  if (ended.length > 0) return `Blocked: ${ended.join(", ")} ended without a merge`;
  return blockers.length > 0 ? `Waiting on ${blockers.join(", ")}` : "Waiting";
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
  onOpenLead,
  onApproveDesigns,
}: {
  readonly workflow: WorkflowView;
  readonly sessionExtensionUiBySession: UiBySession;
  readonly onOpenLead: (lead: LeadRef) => void;
  readonly onApproveDesigns: (approvals: readonly DesignApproval[]) => void;
}) {
  const approvals = designApprovals(workflow, sessionExtensionUiBySession);
  return (
    <section className="workflow-board" data-testid="workflow-board">
      <h2 className="workflow-board__title">Workflow: {workflow.parentTask}</h2>
      <ul className="workflow-board__rows">
        {workflow.nodes.map((node) => (
          <li key={node.taskId}>
            <button
              type="button"
              className="workflow-board__row"
              data-testid="workflow-row"
              data-task-id={node.taskId}
              disabled={!node.lead}
              onClick={() => node.lead && onOpenLead(node.lead)}
            >
              <span className="workflow-board__id">{node.taskId}</span>
              <span className="workflow-board__name">{node.title}</span>
              <span className="workflow-board__status">
                {nodeStatusLabel(node, workflow, sessionExtensionUiBySession)}
              </span>
            </button>
            {node.error ? <p className="workflow-board__error">{node.error}</p> : null}
          </li>
        ))}
      </ul>
      {approvals.length > 0 ? (
        <div className="workflow-board__designs" data-testid="workflow-designs">
          <h3>Designs ready for approval</h3>
          {approvals.map((approval) => (
            <div key={approval.requestId} className="workflow-board__design">
              <strong>{approval.title.slice(DESIGN_APPROVAL_TITLE_PREFIX.length)}</strong>
              <MessageMarkdown text={approval.message} />
            </div>
          ))}
          <button
            type="button"
            className="button button--primary"
            onClick={() => onApproveDesigns(approvals)}
          >
            Approve {approvals.length} {approvals.length === 1 ? "design" : "designs"}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** The board of the selected thread, when that thread is a workflow thread. */
export function WorkflowPane({
  snapshot,
  onOpen,
}: {
  readonly snapshot: DesktopAppState;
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
      workflow={workflow}
      sessionExtensionUiBySession={snapshot.sessionExtensionUiBySession}
      onOpenLead={onOpen}
      onApproveDesigns={(approvals) => {
        for (const { lead, requestId } of approvals) {
          window
            .piApp!.respondToHostUiRequest(lead.workspaceId, lead.sessionId, {
              requestId,
              confirmed: true,
            })
            .catch((error: unknown) =>
              console.error("[renderer] approving a design failed", error),
            );
        }
      }}
    />
  );
}
