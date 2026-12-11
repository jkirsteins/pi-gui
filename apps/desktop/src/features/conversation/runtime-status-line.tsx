import type { RuntimeStatus } from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";

/** Why a thread's work waits: its family's pi runtime is starting, restarting, busy or crash-looping. */
export function RuntimeStatusLine({
  ws,
  session,
  api,
}: {
  /** The workspace id of the thread shown. */
  readonly ws: string;
  readonly session: { readonly id: string; readonly runtimeStatus?: RuntimeStatus };
  readonly api:
    | { restartRuntime(target: { workspaceId: string; sessionId: string }): Promise<void> }
    | undefined;
}) {
  const { t } = useTranslation();
  const status = session.runtimeStatus;
  if (!status) {
    return null;
  }
  const text =
    status === "starting"
      ? t("runtime.starting")
      : status === "restarting"
        ? t("runtime.restarting")
        : status === "busy"
          ? t("runtime.busy")
          : status === "stoppedUnexpectedly"
            ? t("runtime.stoppedUnexpectedly")
            : t("runtime.crashLoop");
  const action =
    status === "busy"
      ? t("runtime.restartPi")
      : status === "crashLoop"
        ? t("runtime.restart")
        : undefined;
  return (
    <div className="runtime-status" role="status" data-testid="runtime-status" data-status={status}>
      <span className="runtime-status__text">{text}</span>
      {action ? (
        <button
          type="button"
          className="runtime-status__action"
          data-testid="runtime-restart"
          onClick={() => {
            api
              ?.restartRuntime({ workspaceId: ws, sessionId: session.id })
              .catch((error: unknown) => {
                console.error("[renderer] restartRuntime failed", error);
              });
          }}
        >
          {action}
        </button>
      ) : null}
    </div>
  );
}
