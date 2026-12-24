import type { SessionRecord } from "../../../contracts/desktop-state";
import { turnResumeKey } from "../../app/actions/action-keys";
import { ActionErrorAlert, ActionPendingIndicator } from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { useTranslation } from "../../i18n";

/** Shown in the thread header while an agent start for the thread waits at the turn gate. */
export function TurnWaitChip({
  session,
  workspaceId,
  api,
  runStateAction,
}: {
  readonly session: SessionRecord | undefined;
  readonly workspaceId: string | undefined;
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
}) {
  const { t } = useTranslation();
  const key = turnResumeKey(workspaceId ?? "", session?.id ?? "");
  const statuses = useActionStatuses([key]);
  if (!session?.turnWait || !workspaceId) {
    return null;
  }
  const target = { workspaceId, sessionId: session.id };
  return (
    <>
      <span className="meta-chip turn-wait" data-testid="turn-wait" data-reason={session.turnWait}>
        {session.turnWait === "load"
          ? t("turnSlots.pausedHighLoad")
          : session.turnWait === "disk-low"
            ? t("turnSlots.pausedLowDisk")
            : session.turnWait === "disk-critical"
              ? t("turnSlots.pausedDiskFull")
              : t("turnSlots.waitingForSlot")}
        <button
          className="turn-wait__resume"
          data-testid="turn-wait-resume"
          type="button"
          onClick={() => {
            void runStateAction({
              key,
              label: t("turnSlots.resumeAnyway"),
              run: () => api.resumeThreadTurn(target),
            }).catch(logUnexpectedActionError);
          }}
        >
          {t("turnSlots.resumeAnyway")}
        </button>
        <ActionPendingIndicator statuses={statuses} />
      </span>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}
