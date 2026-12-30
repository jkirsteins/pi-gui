import { useEffect, useRef } from "react";
import type { PhoneAccessState } from "../../contracts/desktop-state";
import type { PiDesktopApi } from "../../contracts/ipc";
import { useTranslation } from "../i18n";
import { trapDialogFocus } from "../ui/dialog-focus";
import { PHONE_CONFIRM_KEY, PHONE_REVOKE_KEY } from "./actions/action-keys";
import { isActionBusy } from "./actions/action-feedback";
import {
  logUnexpectedActionError,
  runAction,
  useActionStatuses,
} from "./actions/use-desktop-actions";

/** Asks the user to allow a phone that has paired. The bridge passes the phone nothing until Allow. */
export function PhoneConfirmDialog({
  api,
  phoneAccess,
}: {
  readonly api: PiDesktopApi;
  readonly phoneAccess: PhoneAccessState;
}) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmStatuses = useActionStatuses([PHONE_CONFIRM_KEY]);
  const declineStatuses = useActionStatuses([PHONE_REVOKE_KEY]);
  const busy = isActionBusy(confirmStatuses) || isActionBusy(declineStatuses);
  const { awaiting, phone } = phoneAccess;
  const awaitingKey = awaiting?.key;

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, [awaitingKey]);

  if (!awaiting) return null;
  const unnamed = t("phoneConfirm.unnamed");
  return (
    <div className="extension-dialog-backdrop">
      <div
        aria-label={t("phoneConfirm.title")}
        aria-modal="true"
        className="extension-dialog"
        onKeyDown={(event) => {
          if (event.key === "Tab") trapDialogFocus(event, dialogRef.current);
        }}
        ref={dialogRef}
        role="dialog"
      >
        <div className="extension-dialog__title">{t("phoneConfirm.title")}</div>
        <p className="extension-dialog__body">
          <strong>{awaiting.name ?? unnamed}</strong>
        </p>
        <p className="extension-dialog__body">{t("phoneConfirm.warning")}</p>
        {phone && phone.key !== awaiting.key ? (
          <p className="extension-dialog__body">
            {t("phoneConfirm.replaces", { name: phone.name ?? unnamed })}
          </p>
        ) : null}
        <div className="extension-dialog__actions">
          <button
            className="button button--secondary"
            disabled={busy}
            type="button"
            onClick={() => {
              void runAction({
                key: PHONE_REVOKE_KEY,
                label: "Declining phone...",
                run: () => api.revokePhone(awaiting.key),
              }).catch(logUnexpectedActionError);
            }}
          >
            {t("phoneConfirm.decline")}
          </button>
          <button
            className="button button--primary"
            disabled={busy}
            type="button"
            onClick={() => {
              void runAction({
                key: PHONE_CONFIRM_KEY,
                label: "Allowing phone...",
                run: () => api.confirmPhone(awaiting.key),
              }).catch(logUnexpectedActionError);
            }}
          >
            {t("phoneConfirm.allow")}
          </button>
        </div>
      </div>
    </div>
  );
}
