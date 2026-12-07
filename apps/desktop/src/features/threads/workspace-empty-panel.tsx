import type { WorkspaceRecord } from "../../../contracts/desktop-state";
import { WorkspaceProjectIcon } from "./workspace-project-icon";

/** The page of a selected project that has no thread open. */
export function WorkspaceEmptyPanel({
  workspace,
  onNewThread,
}: {
  readonly workspace: WorkspaceRecord;
  readonly onNewThread: () => void;
}) {
  return (
    <section className="canvas canvas--empty">
      <div className="empty-panel">
        <div className="session-header__eyebrow">Workspace</div>
        {workspace.iconUrl ? (
          <WorkspaceProjectIcon className="empty-panel__project-icon" url={workspace.iconUrl} />
        ) : null}
        <h1>{workspace.name}</h1>
        <p>Create a thread for this folder, then jump between sessions from the sidebar.</p>
        <div className="empty-panel__actions">
          <button className="button button--primary" type="button" onClick={onNewThread}>
            New thread
          </button>
        </div>
      </div>
    </section>
  );
}
