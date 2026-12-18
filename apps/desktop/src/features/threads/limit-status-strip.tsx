import { useEffect, useState } from "react";
import { LimitTone } from "../../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { limitStatusLines, type ProviderLimitStatus } from "../../../contracts/limit-status";

const REFRESH_MS = 30_000;

export function LimitStatusStrip({
  statuses,
}: {
  readonly statuses: readonly ProviderLimitStatus[];
}) {
  const [now, setNow] = useState(() => Date.now());
  const showing = statuses.length > 0;
  useEffect(() => {
    if (!showing) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [showing, statuses]);
  if (!showing) return null;
  return (
    <div className="limit-status" data-testid="limit-status" role="status">
      {limitStatusLines(statuses, now).map((line, index) => (
        <div
          key={index}
          className={`limit-status__entry limit-status__entry--${line.tone === LimitTone.Error ? "refused" : "extra-usage"}`}
          data-testid="limit-status-entry"
        >
          <span className="limit-status__title">{line.title}</span>
          <span className="limit-status__detail">{line.detail}</span>
        </div>
      ))}
    </div>
  );
}
