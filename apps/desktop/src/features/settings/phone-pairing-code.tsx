import { useEffect, useMemo, useState } from "react";
import { encode } from "uqr";
import { useTranslation } from "../../i18n";

const MODULE_PIXELS = 6;

function countdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function QrCode({ payload }: { readonly payload: string }) {
  const { t } = useTranslation();
  const { size, path } = useMemo(() => {
    const { data, size } = encode(payload, { ecc: "M", border: 4 });
    let path = "";
    data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) path += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { size, path };
  }, [payload]);
  return (
    <svg
      role="img"
      aria-label={t("settings.general.phoneAccess.pair.codeLabel")}
      style={{ width: size * MODULE_PIXELS, height: size * MODULE_PIXELS }}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}

/** The pairing QR code with a countdown; it shows no code once the expiry has passed. */
export function PhonePairingCode({
  payload,
  expiresAt,
  onClose,
}: {
  readonly payload: string;
  readonly expiresAt: number;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);
  const expired = now >= expiresAt;
  return (
    <div className="settings-row phone-pairing">
      <div className="settings-row__label">
        <div className="settings-row__title">{t("settings.general.phoneAccess.pair.scan")}</div>
        <div className="settings-row__description">
          {expired
            ? t("settings.general.phoneAccess.pair.expired")
            : t("settings.general.phoneAccess.pair.expiresIn", {
                time: countdown(expiresAt - now),
              })}
        </div>
        {expired ? null : <QrCode payload={payload} />}
      </div>
      <div className="settings-row__actions">
        <button className="button button--secondary" type="button" onClick={onClose}>
          {t("settings.general.phoneAccess.pair.close")}
        </button>
      </div>
    </div>
  );
}
