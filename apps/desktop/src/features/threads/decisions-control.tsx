import { useEffect, useRef, useState } from "react";
import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { hasDecisionsControl } from "../../../contracts/decisions-control";
import {
  resolveDecisions,
  type LeadDecisionType,
  type LeadDecisionPick,
} from "../../../contracts/lead-decisions";
import { threadLeadDecisionKey } from "../../app/actions/action-keys";
import {
  logUnexpectedActionError,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import { useTranslation } from "../../i18n";
import { SettingsSegmented } from "../settings/settings-controls";

/** The thread header's Decisions control of a task lead or workflow thread. */
export function DecisionsControl({
  snapshot,
  target,
  api,
  runStateAction,
}: {
  readonly snapshot: DesktopAppState;
  readonly target: SessionRef | undefined;
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (!target || !hasDecisionsControl(snapshot, target)) return null;
  const workspace = snapshot.workspaces.find((entry) => entry.id === target.workspaceId);
  const rows = resolveDecisions(snapshot.leadDecisions, {
    rootWorkspaceId: workspace?.rootWorkspaceId ?? target.workspaceId,
    sessionKey: `${target.workspaceId}:${target.sessionId}`,
  });
  const pick = (type: LeadDecisionType, value: LeadDecisionPick) => {
    void runStateAction({
      key: threadLeadDecisionKey(target.workspaceId, target.sessionId, type),
      label: t("leadDecisions.control"),
      run: () => api.setThreadLeadDecision(target, type, value),
    }).catch(logUnexpectedActionError);
  };
  const options = [
    { value: "ask" as const, label: t("leadDecisions.ask") },
    { value: "lead" as const, label: t("leadDecisions.lead") },
  ];
  return (
    <div className="decisions-control" ref={wrap}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        className="meta-chip decisions-control__button"
        data-testid="thread-decisions"
        type="button"
        onClick={() => setOpen((value) => !value)}
      >
        {t("leadDecisions.control")}
      </button>
      {open ? (
        <div
          aria-label={t("leadDecisions.controlTitle")}
          className="decisions-control__panel"
          data-testid="thread-decisions-panel"
          role="dialog"
        >
          <p className="decisions-control__hint">{t("leadDecisions.controlHint")}</p>
          {rows.map((row) => (
            <div
              className="decisions-control__row"
              data-pinned={row.pinned ? "true" : "false"}
              data-testid={`decision-row-${row.type}`}
              data-value={row.value}
              key={row.type}
            >
              <div className="decisions-control__label">
                {row.label}
                {row.pinned ? (
                  <span className="decisions-control__pinned" data-testid="decision-pinned">
                    {t("leadDecisions.pinned")}
                  </span>
                ) : null}
              </div>
              <SettingsSegmented
                label={row.label}
                options={options}
                value={row.value}
                onChange={(value) => pick(row.type, value)}
              />
              <div className="settings-row__description decisions-control__description">
                {row.description}
              </div>
              {row.pinned ? (
                <button
                  className="decisions-control__reset"
                  data-testid="decision-reset"
                  type="button"
                  onClick={() => pick(row.type, "default")}
                >
                  {t("leadDecisions.useDefault")}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
