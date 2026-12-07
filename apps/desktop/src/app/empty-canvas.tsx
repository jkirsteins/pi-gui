/** What the main pane shows before any folder is open. */
export function EmptyCanvas() {
  return (
    <section className="canvas canvas--empty">
      <div className="empty-panel">
        <div className="session-header__eyebrow">Workspace</div>
        <h1>Open a folder to start</h1>
        <p>
          Add project folders, group sessions under them, and jump between threads from the sidebar.
        </p>
      </div>
    </section>
  );
}
