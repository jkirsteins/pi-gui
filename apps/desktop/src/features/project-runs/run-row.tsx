import { createContext, useContext } from "react";
import type { AppView } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { ActionErrorAlert } from "../../app/actions/action-feedback";
import { scriptRunKey } from "../../app/actions/action-keys";
import { useActionStatuses, type RunStateAction } from "../../app/actions/use-desktop-actions";
import {
  formatRunDuration,
  scriptRunActivityAt,
  scriptRunEndLabel,
  type ScriptRunRecord,
} from "../../../contracts/project-runs";
import { formatRelativeTime } from "../../lib/string-utils";
import { ArchiveIcon, CheckIcon, RestoreIcon, StopSquareIcon } from "../../ui/icons";
import { useTick } from "./use-tick";

export interface ScriptRunActions {
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
  readonly runs: readonly ScriptRunRecord[];
  readonly activeView: AppView;
  readonly selectedRunId: string;
  readonly select: (runId: string) => void;
  readonly stop: (runId: string) => void;
  readonly setArchived: (runId: string, archived: boolean) => void;
}

export const ScriptRunActionsContext = createContext<ScriptRunActions | undefined>(undefined);

export function ScriptRunRow({
  run,
  archived = false,
}: {
  readonly run: ScriptRunRecord;
  readonly archived?: boolean;
}) {
  const actions = useContext(ScriptRunActionsContext);
  const statuses = useActionStatuses([scriptRunKey(run.id)]);
  const running = run.state === "running";
  const now = useTick(running);
  const selected = actions?.activeView === "run" && actions.selectedRunId === run.id;
  const time = running
    ? formatRunDuration(now - Date.parse(run.startedAt))
    : formatRelativeTime(scriptRunActivityAt(run));
  const classes = ["session-row", "run-row", selected ? "session-row--active" : ""]
    .filter(Boolean)
    .join(" ");
  const endLabel = scriptRunEndLabel(run);
  const actionLabel = running ? "Stop" : archived ? "Restore" : "Archive";
  return (
    <>
      <div
        className={classes}
        data-testid="run-row"
        data-run-id={run.id}
        data-run-state={run.state}
        onClick={() => actions?.select(run.id)}
      >
        <button
          className="session-row__select"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            actions?.select(run.id);
          }}
        >
          <span className="session-row__leading">
            <span
              className={`run-row__mark run-row__mark--${run.state}`}
              data-testid="run-state-mark"
              data-state={run.state}
              title={endLabel}
            >
              {run.state === "running" ? (
                <span className="session-row__status session-row__status--running" />
              ) : run.state === "succeeded" ? (
                <CheckIcon />
              ) : (
                <span className="run-row__dot" />
              )}
            </span>
          </span>
          <span className="session-row__body">
            <span className="session-row__title-line">
              <span className="session-row__title">{run.scriptName}</span>
            </span>
            {run.branchLabel ? (
              <span className="session-row__context" data-testid="run-row-label">
                {run.branchLabel}
              </span>
            ) : null}
          </span>
        </button>
        <span className="session-row__trailing">
          <span className="session-row__time" data-testid="run-row-time">
            {time}
          </span>
          <span className="session-row__action-cluster">
            <button
              aria-label={`${actionLabel} ${run.scriptName}`}
              className="icon-button session-row__action"
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                if (running) actions?.stop(run.id);
                else actions?.setArchived(run.id, !archived);
              }}
            >
              {running ? <StopSquareIcon /> : archived ? <RestoreIcon /> : <ArchiveIcon />}
            </button>
          </span>
        </span>
      </div>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}
