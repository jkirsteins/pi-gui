import type { SessionRecord } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { threadPauseKey } from "../../app/actions/action-keys";
import { ActionErrorAlert, ActionPendingIndicator } from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import { useTranslation } from "../../i18n";

/**
 * The thread header's pause controls: Pause on a top-level thread whose tree runs, and the
 * Pausing or Paused chip on a thread of a pausing or paused tree. Only the top-level thread
 * offers Stop now and Resume; a child links to it.
 */
export function ThreadPauseChip({
  session,
  workspaceId,
  api,
  runStateAction,
  onSelectThread,
}: {
  readonly session: SessionRecord | undefined;
  readonly workspaceId: string | undefined;
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
  readonly onSelectThread: (target: { workspaceId: string; sessionId: string }) => void;
}) {
  const { t } = useTranslation();
  const key = threadPauseKey(workspaceId ?? "", session?.id ?? "");
  const statuses = useActionStatuses([key]);
  if (!session || !workspaceId) return null;
  const target = { workspaceId, sessionId: session.id };
  if (!session.pause) {
    if (!session.pauseAvailable) return null;
    return (
      <>
        <button
          className="thread-pause__button"
          data-testid="thread-pause-button"
          type="button"
          onClick={() => {
            runStateAction({
              key,
              label: t("threadPause.pause"),
              run: () => api.pauseThread(target),
            }).catch(logUnexpectedActionError);
          }}
        >
          {t("threadPause.pause")}
        </button>
        <ActionPendingIndicator statuses={statuses} />
        <ActionErrorAlert statuses={statuses} />
      </>
    );
  }

  const { state, root, cause } = session.pause;
  const disk = cause === "disk";
  const cleared = cause === "disk-cleared";
  return (
    <>
      <span
        className="meta-chip thread-pause"
        data-testid="thread-pause"
        data-state={state}
        {...(cause ? { "data-cause": cause } : {})}
      >
        {disk
          ? t("turnSlots.pausedDiskFull")
          : cleared
            ? t("threadPause.pausedDiskWasFull")
            : state === "pausing"
              ? t("threadPause.pausing")
              : t("threadPause.paused")}
        {root ? (
          <button
            className="thread-pause__button thread-pause__link"
            data-testid="thread-pause-root"
            type="button"
            onClick={() =>
              onSelectThread({ workspaceId: root.workspaceId, sessionId: root.sessionId })
            }
          >
            {root.title}
          </button>
        ) : state === "pausing" && !disk ? (
          <button
            className="thread-pause__button"
            data-testid="thread-stop-now"
            type="button"
            onClick={() => {
              runStateAction({
                key,
                label: t("threadPause.stopNow"),
                run: () => api.stopPausingThread(target),
              }).catch(logUnexpectedActionError);
            }}
          >
            {t("threadPause.stopNow")}
          </button>
        ) : (
          <button
            className="thread-pause__button"
            data-testid="thread-resume"
            type="button"
            onClick={() => {
              runStateAction({
                key,
                label: disk ? t("turnSlots.resumeAnyway") : t("threadPause.resume"),
                run: () => api.resumeThread(target),
              }).catch(logUnexpectedActionError);
            }}
          >
            {disk ? t("turnSlots.resumeAnyway") : t("threadPause.resume")}
          </button>
        )}
        <ActionPendingIndicator statuses={statuses} />
      </span>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}
