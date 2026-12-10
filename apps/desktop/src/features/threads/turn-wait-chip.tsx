import type { Dispatch, SetStateAction } from "react";
import type { DesktopAppState, SessionRecord } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { updateSnapshot } from "../../app/desktop-app-state";
import { useTranslation } from "../../i18n";

/** Shown in the thread header while an agent start for the thread waits at the turn gate. */
export function TurnWaitChip({
  session,
  workspaceId,
  api,
  setSnapshot,
}: {
  readonly session: SessionRecord | undefined;
  readonly workspaceId: string | undefined;
  readonly api: PiDesktopApi;
  readonly setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>;
}) {
  const { t } = useTranslation();
  if (!session?.turnWait || !workspaceId) {
    return null;
  }
  const target = { workspaceId, sessionId: session.id };
  return (
    <span className="meta-chip turn-wait" data-testid="turn-wait" data-reason={session.turnWait}>
      {session.turnWait === "load" ? t("turnSlots.pausedHighLoad") : t("turnSlots.waitingForSlot")}
      <button
        className="turn-wait__resume"
        data-testid="turn-wait-resume"
        type="button"
        onClick={() => {
          updateSnapshot(setSnapshot, () => api.resumeThreadTurn(target)).catch(
            (error: unknown) => {
              console.error("[renderer] resumeThreadTurn failed", error);
            },
          );
        }}
      >
        {t("turnSlots.resumeAnyway")}
      </button>
    </span>
  );
}
