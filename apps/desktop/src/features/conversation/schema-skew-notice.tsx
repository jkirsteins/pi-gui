/** Warns that the thread's session file came from a newer pi. */
export function SchemaSkewNotice({ onDismiss }: { readonly onDismiss: () => void }) {
  return (
    <div className="schema-skew-notice" role="status" data-testid="schema-skew-notice">
      <span className="schema-skew-notice__text">
        This session was written by a newer version of pi — some content may not display. Update the
        app (or open it with the pi CLI) to see everything.
      </span>
      <button
        type="button"
        className="schema-skew-notice__dismiss"
        aria-label="Dismiss notice"
        onClick={onDismiss}
      >
        Dismiss
      </button>
    </div>
  );
}
