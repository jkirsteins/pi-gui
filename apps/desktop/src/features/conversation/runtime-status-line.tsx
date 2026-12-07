import type { RuntimeStatus } from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";

/** Why a thread's work waits: its family's pi runtime is starting, restarting, busy or crash-looping. */
export function RuntimeStatusLine({
  status,
  onRestart,
}: {
  readonly status: RuntimeStatus | undefined;
  readonly onRestart: () => void;
}) {
  const { t } = useTranslation();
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
          onClick={onRestart}
        >
          {action}
        </button>
      ) : null}
    </div>
  );
}
