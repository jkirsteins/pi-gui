import { useState } from "react";
import type { McpCardAction } from "../../../contracts/ipc";
import type { TimelineMcpCard, TimelineMcpCardRow } from "../../../contracts/timeline-types";
import { useTranslation, type Translate } from "../../i18n";
import { ExtensionIcon } from "../../ui/icons";

/** Asks main to act on one server's row of the thread's MCP card. */
export type RunMcpCardAction = (server: string, action: McpCardAction) => void;

/**
 * pi's "MCP servers need attention" warning as a card in the thread: each server pi named, with
 * the buttons that settle it. The thread cannot send until every row is connected or skipped.
 */
export function McpCardItem({
  card,
  onAction,
}: {
  readonly card: TimelineMcpCard;
  readonly onAction?: RunMcpCardAction;
}) {
  const { t } = useTranslation();
  const hasBody = card.configLines.length > 0 || card.rows.length > 0;
  return (
    <section
      className="turn-changes extension-card mcp-card"
      aria-label={t("mcpCard.title")}
      data-testid="mcp-card"
      data-resolved={card.resolved ? "true" : "false"}
    >
      <header className="turn-changes__header">
        <span className="turn-changes__glyph" aria-hidden="true">
          <ExtensionIcon />
        </span>
        <div className="turn-changes__summary">
          <span className="turn-changes__title">{t("mcpCard.title")}</span>
        </div>
        <span className="extension-card__tone">
          {card.resolved ? t("mcpCard.resolved") : t("mcpCard.open")}
        </span>
      </header>
      {hasBody ? (
        <ul className="turn-changes__files mcp-card__rows">
          {card.configLines.map((line, index) => (
            <li className="mcp-card__config" data-testid="mcp-card-config-line" key={`c:${index}`}>
              {line}
            </li>
          ))}
          {card.rows.map((row) => (
            <McpCardRow key={row.name} row={row} onAction={onAction} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function McpCardRow({
  row,
  onAction,
}: {
  readonly row: TimelineMcpCardRow;
  readonly onAction?: RunMcpCardAction;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const act = (action: McpCardAction) => () => onAction?.(row.name, action);
  const settled = row.state === "connected" || row.state === "skipped";
  const { signIn } = row;
  return (
    <li
      className={`mcp-card__row mcp-card__row--${row.state}`}
      data-testid="mcp-card-row"
      data-server-name={row.name}
      data-state={row.state}
    >
      <div className="mcp-card__summary">
        <span className="mcp-card__name">{row.name}</span>
        <span className="mcp-card__state" data-testid="mcp-card-row-state">
          {stateLabel(row, t)}
        </span>
      </div>
      {row.error && !signIn ? (
        <div className="mcp-card__error" data-testid="mcp-card-row-error">
          {row.error}
        </div>
      ) : null}
      {signIn?.phase === "starting" ? (
        <div className="mcp-card__note" data-testid="mcp-card-sign-in-starting">
          {t("mcp.signIn.starting")}
        </div>
      ) : null}
      {signIn?.phase === "waiting" && signIn.url ? (
        <div className="mcp-sign-in" data-testid="mcp-card-sign-in-waiting">
          <div className="mcp-card__note">{t("mcp.signIn.waiting")}</div>
          <div className="mcp-sign-in__link">
            <code data-testid="mcp-card-sign-in-link" title={signIn.url}>
              {signIn.url}
            </code>
            <button
              className="button button--ghost"
              type="button"
              onClick={() => {
                navigator.clipboard
                  .writeText(signIn.url ?? "")
                  .then(() => setCopied(true))
                  .catch((copyError: unknown) =>
                    console.error("[renderer] navigator.clipboard.writeText failed", copyError),
                  );
              }}
            >
              {copied ? t("mcp.signIn.copied") : t("mcp.signIn.copyLink")}
            </button>
          </div>
        </div>
      ) : null}
      {settled ? null : (
        <div className="mcp-card__actions">
          {row.state === "signing-in" ? (
            <button
              className="button button--ghost"
              disabled={!onAction}
              type="button"
              onClick={act("cancel-sign-in")}
            >
              {t("settings.common.cancel")}
            </button>
          ) : null}
          {row.state === "needs-auth" && row.canSignIn ? (
            <button className="button" disabled={!onAction} type="button" onClick={act("sign-in")}>
              {t("mcp.signIn")}
            </button>
          ) : null}
          {row.kind === "failed" ? (
            <button
              className="button"
              disabled={!onAction || row.state === "checking"}
              type="button"
              onClick={act("check-again")}
            >
              {row.state === "checking" ? t("mcp.checking") : t("mcp.checkAgain")}
            </button>
          ) : null}
          <button
            className="button button--ghost"
            disabled={!onAction}
            type="button"
            onClick={act("skip")}
          >
            {t("mcpCard.skip")}
          </button>
        </div>
      )}
    </li>
  );
}

function stateLabel(row: TimelineMcpCardRow, t: Translate): string {
  switch (row.state) {
    case "needs-auth":
    case "signing-in":
      return t("mcp.state.needsAuth");
    case "failed":
      return t("mcp.state.failed");
    case "checking":
      return t("mcp.checking");
    case "connected":
      return t("mcpCard.state.connected");
    case "skipped":
      return t("mcpCard.state.skipped");
  }
}

/** Why the composer will not send while the thread's MCP card has an open row. */
export function McpComposerBlockedNotice({
  rows,
  onShowCard,
}: {
  readonly rows: readonly TimelineMcpCardRow[];
  readonly onShowCard?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="mcp-blocked-notice" role="status" data-testid="composer-mcp-blocked">
      <div className="mcp-blocked-notice__body">
        <p className="mcp-blocked-notice__title">{t("mcpCard.composerBlocked")}</p>
        <ul className="mcp-blocked-notice__list">
          {rows.map((row) => (
            <li key={row.name} data-testid="composer-mcp-blocked-row" data-server-name={row.name}>
              <strong>{row.name}</strong>
              {" - "}
              {row.state === "needs-auth" || row.state === "signing-in"
                ? t("mcpCard.blockedNeedsSignIn")
                : t("mcpCard.blockedFailed")}
            </li>
          ))}
        </ul>
      </div>
      <button
        className="button button--ghost"
        data-testid="composer-mcp-show-card"
        type="button"
        onClick={onShowCard}
      >
        {t("mcpCard.showCard")}
      </button>
    </div>
  );
}
