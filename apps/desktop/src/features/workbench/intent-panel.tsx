import { INTENT_EMPTY, INTENT_NOT_CONFIRMED } from "../../../contracts/thread-intent";
import { MessageMarkdown } from "../conversation/message-markdown";
import type { ThreadIntentResult } from "./use-thread-intent";

export function IntentPanel({ result }: { readonly result: ThreadIntentResult }) {
  if (result.status === "loading") {
    return <section className="intent-panel" data-testid="intent-panel" />;
  }
  if (result.status === "failed") {
    return (
      <section className="intent-panel" data-testid="intent-panel">
        <p className="intent-panel__note" role="status">
          Couldn't read the intent.
        </p>
      </section>
    );
  }
  const { intent } = result;
  return (
    <section className="intent-panel" data-testid="intent-panel" data-intent-kind={intent.kind}>
      {intent.kind === "empty" ? (
        <p className="intent-panel__note" data-testid="intent-empty">
          {INTENT_EMPTY}
        </p>
      ) : (
        <>
          {intent.kind === "unconfirmed" ? (
            <p className="intent-panel__note" data-testid="intent-note">
              {INTENT_NOT_CONFIRMED}
            </p>
          ) : null}
          <MessageMarkdown text={intent.text} />
        </>
      )}
    </section>
  );
}
