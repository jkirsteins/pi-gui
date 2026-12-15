import type { PiDesktopApi } from "../../../contracts/ipc";
import { useTranslation } from "../../i18n";

/** Shown while quit waits for running threads to finish their step. It never blocks the window. */
export function QuitWaitNotice({
  threads,
  api,
}: {
  readonly threads: number;
  readonly api: Pick<PiDesktopApi, "quitNow">;
}) {
  const { t } = useTranslation();
  return (
    <div className="quit-wait" role="status" data-testid="quit-wait">
      <span>{t("threadPause.quitWait", { count: threads })}</span>
      <button
        className="thread-pause__button"
        data-testid="quit-wait-now"
        type="button"
        onClick={() => {
          api.quitNow().catch(() => undefined);
        }}
      >
        {t("threadPause.quitNow")}
      </button>
    </div>
  );
}
