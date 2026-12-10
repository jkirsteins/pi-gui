import type { SessionRecord, WorkspaceSessionTarget } from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";

/** Shown in the thread header while an agent start for the thread waits at the turn gate. */
export function TurnWaitChip({
  session,
  target,
  onResume,
}: {
  readonly session: SessionRecord;
  readonly target: WorkspaceSessionTarget;
  readonly onResume: (target: WorkspaceSessionTarget) => void;
}) {
  const { t } = useTranslation();
  if (!session.turnWait) {
    return null;
  }
  return (
    <span className="meta-chip turn-wait" data-testid="turn-wait" data-reason={session.turnWait}>
      {session.turnWait === "load" ? t("turnSlots.pausedHighLoad") : t("turnSlots.waitingForSlot")}
      <button
        className="turn-wait__resume"
        data-testid="turn-wait-resume"
        type="button"
        onClick={() => onResume(target)}
      >
        {t("turnSlots.resumeAnyway")}
      </button>
    </span>
  );
}
