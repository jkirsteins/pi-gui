import { useEffect, useRef } from "react";
import type { SessionTranscriptShell } from "@pi-gui/session-driver";
import { useTranslation } from "../../i18n";
import { TerminalIcon } from "../../ui/icons";

type ShellCardState = "running" | "cancelled" | "failed" | "success";

function shellCardState(item: SessionTranscriptShell): ShellCardState {
  if (item.status === "running") return "running";
  if (item.cancelled) return "cancelled";
  return item.exitCode === 0 ? "success" : "failed";
}

/** A `!cmd` or `!!cmd` run from the composer: the command, its output and how it ended. */
export function ShellCard({ item }: { readonly item: SessionTranscriptShell }) {
  const { t } = useTranslation();
  const state = shellCardState(item);
  const outputRef = useRef<HTMLPreElement | null>(null);

  // A running command's newest output stays in view.
  useEffect(() => {
    const output = outputRef.current;
    if (output && state === "running") output.scrollTop = output.scrollHeight;
  }, [item.output, state]);

  const status =
    state === "running"
      ? t("shell.running")
      : state === "cancelled"
        ? t("shell.cancelled")
        : item.exitCode === undefined
          ? t("shell.failed")
          : t("shell.exitCode", { code: item.exitCode });

  return (
    <article
      className={`shell-card shell-card--${state}`}
      data-testid="shell-card"
      data-state={state}
      {...(item.exitCode !== undefined ? { "data-exit-code": item.exitCode } : {})}
    >
      <header className="shell-card__header">
        <span className="shell-card__glyph" aria-hidden="true">
          <TerminalIcon />
        </span>
        <code className="shell-card__command" data-testid="shell-card-command">
          {item.command}
        </code>
        {item.excludeFromContext ? (
          <span
            className="shell-card__badge"
            data-testid="shell-card-not-shared"
            title={t("shell.notSharedTitle")}
          >
            {t("shell.notShared")}
          </span>
        ) : null}
        <span className="shell-card__status" data-testid="shell-card-status">
          {status}
        </span>
      </header>
      {item.output ? (
        <pre className="shell-card__output" data-testid="shell-card-output" ref={outputRef}>
          {item.output}
        </pre>
      ) : null}
      {item.truncated ? (
        <div className="shell-card__note" data-testid="shell-card-truncated">
          {item.fullOutputPath
            ? t("shell.truncatedFull", { path: item.fullOutputPath })
            : t("shell.truncated")}
        </div>
      ) : null}
    </article>
  );
}
