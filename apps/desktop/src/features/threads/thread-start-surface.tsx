import type { DesktopAppState } from "../../../contracts/desktop-state";
import { summarizeFailure } from "../../../contracts/failure-summary";
import type { PiDesktopApi } from "../../../contracts/ipc";
import {
  formatStepDuration,
  THREAD_START_STEP_LABELS,
  threadStartPrompts,
  threadStartTitle,
} from "../../../contracts/thread-start";
import { threadStartKey } from "../../app/actions/action-keys";
import {
  logUnexpectedActionError,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";

export function ThreadStartSurface({
  snapshot,
  api,
  runStateAction,
}: {
  readonly snapshot: DesktopAppState;
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
}) {
  const start = snapshot.threadStarts.find((entry) => entry.id === snapshot.selectedStartId);
  if (!start) return null;
  return (
    <section className="thread-start" data-testid="thread-start" data-state={start.status}>
      <h2 className="thread-start__title">{threadStartTitle(start)}</h2>
      {threadStartPrompts(start).map((prompt) => (
        <div className="thread-start__prompt" key={start.id}>
          {prompt}
        </div>
      ))}
      <ol className="thread-start__steps">
        {start.steps.map((step) => (
          <li
            key={step.id}
            className="thread-start__step"
            data-testid="thread-start-step"
            data-step={step.id}
            data-state={step.state}
          >
            {step.state === "running" ? (
              <span className="session-row__status session-row__status--running" />
            ) : null}
            <span className="thread-start__step-label">{THREAD_START_STEP_LABELS[step.id]}</span>
            {step.durationMs !== undefined ? (
              <span className="thread-start__step-time" data-testid="thread-start-step-time">
                {formatStepDuration(step.durationMs)}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {start.status === "failed" ? (
        <div className="thread-start__failure">
          <div className="thread-start__error" role="alert">
            <div className="thread-start__error-summary" data-testid="thread-start-error-summary">
              {summarizeFailure(start.error ?? "")}
            </div>
            <pre className="thread-start__error-raw" data-testid="thread-start-error-raw">
              {start.error}
            </pre>
          </div>
          <button
            className="thread-start__dismiss"
            type="button"
            onClick={() => {
              runStateAction({
                key: threadStartKey(start.id),
                label: "Dismissing...",
                run: () => api.dismissThreadStart(start.id),
              }).catch(logUnexpectedActionError);
            }}
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </section>
  );
}
