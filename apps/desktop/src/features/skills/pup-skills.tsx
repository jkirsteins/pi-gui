import { useEffect, useState } from "react";
import type { PupSkillsStatus } from "../../../contracts/ipc";
import { useTranslation } from "../../i18n";

/** The commands that install pup with Homebrew; shown as typed, in every language. */
const PUP_INSTALL_COMMANDS = ["brew tap datadog-labs/pack", "brew install pup"] as const;

/**
 * Whether this start could take the Datadog skills from pup. Main settles it before the first
 * window opens and it does not change while the app runs, so it is read once.
 */
export function usePupSkillsStatus(): PupSkillsStatus | undefined {
  const [status, setStatus] = useState<PupSkillsStatus | undefined>();
  useEffect(() => {
    let cancelled = false;
    window.piApp
      ?.getPupSkillsStatus()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch((error: unknown) => console.error("[renderer] getPupSkillsStatus failed", error));
    return () => {
      cancelled = true;
    };
  }, []);
  return status;
}

/** How to get the Datadog skills when pup is missing or failed; nothing while pup works. */
export function PupSkillsNotice({ status }: { readonly status: PupSkillsStatus | undefined }) {
  const { t } = useTranslation();
  if (!status || status.state === "ok") return null;
  return (
    <div className="settings-group pup-skills-notice" data-testid="pup-skills-notice">
      <div className="settings-row">
        <div className="settings-row__label">
          <div className="settings-row__title">{t("pup.notice.title")}</div>
          <div className="settings-row__description">
            {status.state === "missing" ? t("pup.notice.missing") : t("pup.notice.failed")}
          </div>
          {status.state === "failed" ? (
            <pre className="pup-skills-notice__error" data-testid="pup-skills-error">
              {status.error}
            </pre>
          ) : null}
          <div className="settings-row__description">{t("pup.notice.install")}</div>
          <pre className="pup-skills-notice__commands">{PUP_INSTALL_COMMANDS.join("\n")}</pre>
        </div>
      </div>
    </div>
  );
}
