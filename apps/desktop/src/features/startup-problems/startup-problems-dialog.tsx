import { useEffect, useRef } from "react";
import type { StartupDiagnostic } from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";
import { trapDialogFocus } from "../../ui/dialog-focus";

export function StartupProblemsDialog({
  diagnostics,
  onClose,
}: {
  readonly diagnostics: readonly StartupDiagnostic[];
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const other = diagnostics.filter((diagnostic) => !diagnostic.workspacePath);
  const folders = diagnostics.filter((diagnostic) => diagnostic.workspacePath);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="extension-dialog-backdrop">
      <div
        aria-label={t("startupProblems.title")}
        aria-modal="true"
        className="extension-dialog"
        data-testid="startup-problems-dialog"
        onKeyDown={(event) => {
          if (event.key === "Tab") {
            trapDialogFocus(event, dialogRef.current);
          }
        }}
        ref={dialogRef}
        role="dialog"
      >
        <div className="extension-dialog__title">{t("startupProblems.title")}</div>
        <div
          aria-label={t("startupProblems.title")}
          className="startup-problems__list"
          data-testid="startup-problems-list"
          role="region"
          tabIndex={0}
        >
          {other.map((diagnostic, index) => (
            <div className="startup-problems__item" data-testid="startup-problem" key={`o${index}`}>
              {diagnostic.message}
            </div>
          ))}
          {folders.length > 0 ? (
            <section className="startup-problems__folders" data-testid="startup-problems-folders">
              <div
                className="startup-problems__heading"
                data-testid="startup-problems-folders-heading"
              >
                {t("startupProblems.foldersHeading")}
              </div>
              {folders.map((diagnostic, index) => (
                <div
                  className="startup-problems__item"
                  data-testid="startup-problem"
                  key={`f${index}`}
                >
                  {diagnostic.workspacePath}
                </div>
              ))}
            </section>
          ) : null}
        </div>
        <div className="extension-dialog__actions">
          <button
            className="button button--secondary"
            data-testid="startup-problems-close"
            type="button"
            onClick={onClose}
          >
            {t("startupProblems.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
