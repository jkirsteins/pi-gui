import type { WorkspaceRecord } from "../../contracts/desktop-state";

/** What the main pane shows when no thread is open: a folder's prompt to start one, or the first-run welcome. */
export function EmptyCanvas({
  workspace,
  onNewThread,
}: {
  readonly workspace: WorkspaceRecord | undefined;
  readonly onNewThread: (workspaceId: string) => void;
}) {
  return (
    <section className="canvas canvas--empty">
      <div className="empty-panel">
        <div className="session-header__eyebrow">Workspace</div>
        {workspace ? (
          <>
            <h1>{workspace.name}</h1>
            <p>Create a thread for this folder, then jump between sessions from the sidebar.</p>
            <div className="empty-panel__actions">
              <button
                className="button button--primary"
                type="button"
                onClick={() => onNewThread(workspace.rootWorkspaceId ?? workspace.id)}
              >
                New thread
              </button>
            </div>
          </>
        ) : (
          <>
            <h1>Open a folder to start</h1>
            <p>
              Add project folders, group sessions under them, and jump between threads from the
              sidebar.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
