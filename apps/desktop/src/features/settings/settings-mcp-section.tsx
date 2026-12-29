import { useTranslation, type Translate } from "../../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  McpBundledServerRecord,
  McpServerRecord,
  McpServerScope,
  McpServersSnapshot,
  McpServerStatus,
  McpSignInProgress,
  NewMcpServerInput,
} from "../../../contracts/ipc";
import {
  mcpAddServerKey,
  mcpCancelSignInKey,
  mcpCheckAgainKey,
  mcpCodemodeKey,
  mcpRemoveServerKey,
  mcpSignInKey,
  mcpToggleKey,
} from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import type { ActionStatus } from "../../app/actions/action-tracker";
import { confirmReadValues, useReadBacks, useShownValue } from "../../app/actions/pending-values";
import {
  logUnexpectedActionError,
  runAction,
  useActionStatuses,
  type ActionOutcome,
} from "../../app/actions/use-desktop-actions";
import { useMcpStatus } from "../mcp/use-mcp-status";
import { SettingsSegmented, SettingsSwitch } from "./settings-controls";
import { SettingsGroup, SettingsRow } from "./settings-utils";

/** Each runs through the action helper, which shows its feedback and errors. */
export interface McpSettingsActions {
  readonly onAddServer: (server: NewMcpServerInput) => Promise<ActionOutcome>;
  readonly onRemoveServer: (name: string) => Promise<ActionOutcome>;
  readonly onSetServerEnabled: (
    scope: McpServerScope,
    name: string,
    enabled: boolean,
  ) => Promise<ActionOutcome>;
  readonly onSetBundledServerEnabled: (name: string, enabled: boolean) => Promise<ActionOutcome>;
  readonly onSetCodemodeAlwaysOn: (alwaysOn: boolean) => Promise<ActionOutcome>;
}

interface SettingsMcpSectionProps {
  readonly workspaceId: string;
  readonly actions: McpSettingsActions;
}

export function SettingsMcpSection({ workspaceId, actions }: SettingsMcpSectionProps) {
  const { t } = useTranslation();

  // Tagged with its workspace: after a switch, the old list (whose buttons would act on the new
  // workspace) is gone at once, until the new one loads.
  const [loaded, setLoaded] = useState<
    { readonly workspaceId: string; readonly snapshot: McpServersSnapshot } | undefined
  >();
  const snapshot = loaded?.workspaceId === workspaceId ? loaded.snapshot : undefined;
  const [error, setError] = useState<string | undefined>();
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => setError(undefined), [workspaceId]);

  // pi in the terminal may have edited mcp.json while the app was in the background.
  useEffect(() => window.piApp?.onWindowFocused(() => setReloadKey((key) => key + 1)), []);

  const readBacks = useReadBacks();
  useEffect(() => {
    const api = window.piApp;
    if (!api) return;
    let cancelled = false;
    api
      .listMcpServers(workspaceId)
      .then((next) => {
        if (cancelled) return;
        setLoaded({ workspaceId, snapshot: next });
        confirmReadValues();
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setError(errorText(loadError));
        confirmReadValues();
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, reloadKey, readBacks]);

  const { status, checkAgain, refreshAfterChange } = useMcpStatus(workspaceId, {
    isSelectedFolder: true,
  });
  const checkAgainStatuses = useActionStatuses(
    useMemo(() => [mcpCheckAgainKey(workspaceId)], [workspaceId]),
  );

  /**
   * Re-reads the files after a change, whatever its outcome. A change to the servers also makes
   * pi connect again, since what it reports may differ.
   */
  const apply = useCallback(
    async (change: () => Promise<ActionOutcome>, changesServers = true) => {
      const outcome = await change();
      if (outcome.kind === "skipped") return outcome;
      setReloadKey((key) => key + 1);
      if (changesServers) refreshAfterChange();
      return outcome;
    },
    [refreshAfterChange],
  );

  const run = useCallback(
    (change: () => Promise<ActionOutcome>, changesServers = true) => {
      apply(change, changesServers).catch(logUnexpectedActionError);
    },
    [apply],
  );

  const signIn = (scope: McpServerScope, name: string) => {
    const api = window.piApp;
    if (!api) return;
    void runAction({
      key: mcpSignInKey(workspaceId, scope, name),
      label: "Signing in...",
      run: () => api.signInMcpServer(workspaceId, scope, name),
    }).catch(logUnexpectedActionError);
  };

  const signOut = (scope: McpServerScope, name: string) => {
    const api = window.piApp;
    if (!api) return;
    void runAction({
      key: mcpSignInKey(workspaceId, scope, name),
      label: "Signing out...",
      run: () => api.signOutMcpServer(workspaceId, scope, name),
    }).catch(logUnexpectedActionError);
  };

  const cancelSignIn = (rowId: string, name: string) => {
    const api = window.piApp;
    if (!api) return;
    const key = mcpCancelSignInKey(workspaceId, name);
    void runAction({
      key,
      origin: rowId,
      label: "Cancelling sign-in...",
      run: () => api.cancelMcpSignIn(workspaceId, name),
    }).catch(logUnexpectedActionError);
  };

  const servers = snapshot?.servers ?? [];
  const bundledServers = snapshot?.bundledServers ?? [];
  const rowCount = servers.length + bundledServers.length;
  const problems = [
    ...(error ? [error] : []),
    ...(snapshot?.errors ?? []),
    ...(status?.readError === undefined ? [] : [t("mcp.readFailed", { detail: status.readError })]),
  ];
  const codemodeStatuses = useActionStatuses(
    useMemo(() => [mcpCodemodeKey(workspaceId)], [workspaceId]),
  );
  const codemodeAlwaysOn = useShownValue(
    mcpCodemodeKey(workspaceId),
    snapshot?.codemodeAlwaysOn ?? false,
  );
  const globalConfigPath = snapshot?.globalConfigPath ?? t("mcp.globalConfig");

  return (
    <>
      <SettingsGroup
        title={t("ui.servers")}
        description={t("ui.sharedWithPiInTheTerminalValuePlusThisProjectSPi", {
          globalConfigPath: globalConfigPath,
        })}
      >
        {problems.map((problem) => (
          <div className="settings-row" key={problem}>
            <span className="settings-row__description settings-warning">{problem}</span>
          </div>
        ))}
        {snapshot && rowCount === 0 ? (
          <div className="settings-row" data-testid="mcp-servers-empty">
            <span className="settings-row__description">
              {t("ui.noMCPServersYetServersComeFromValueWhichPiInThe", {
                globalConfigPath: globalConfigPath,
              })}
            </span>
          </div>
        ) : null}
        {rowCount > 0 ? (
          <>
            <div className="settings-row" aria-busy={isActionBusy(checkAgainStatuses) || undefined}>
              <span className="settings-row__description">{t("mcp.checkedByPi")}</span>
              <div className="settings-row__control">
                <ActionPendingIndicator statuses={checkAgainStatuses} />
                <button
                  className="button button--secondary"
                  disabled={isActionBusy(checkAgainStatuses) || (status?.checking ?? true)}
                  type="button"
                  onClick={checkAgain}
                >
                  {status?.checking ? t("mcp.checking") : t("mcp.checkAgain")}
                </button>
              </div>
            </div>
            <ActionErrorAlert statuses={checkAgainStatuses} />
          </>
        ) : null}
        {servers.map((server) => (
          <McpServerRow
            workspaceId={workspaceId}
            key={`${server.scope}:${server.name}`}
            server={server}
            connection={status?.servers?.find(
              (candidate) => candidate.name === server.name && candidate.scope === server.scope,
            )}
            checking={status === undefined || status.checking}
            signIn={status?.signIns.find((signIn) => signIn.name === server.name)}
            onSignIn={() => signIn(server.scope, server.name)}
            rowId={`${server.scope}:${server.name}`}
            onCancelSignIn={() => cancelSignIn(`${server.scope}:${server.name}`, server.name)}
            onSignOut={() => signOut(server.scope, server.name)}
            onRemove={() => {
              if (window.confirm(removeServerQuestion(server, t))) {
                run(() => actions.onRemoveServer(server.name));
              }
            }}
            onToggle={(enabled) =>
              run(() => actions.onSetServerEnabled(server.scope, server.name, enabled))
            }
          />
        ))}
        {bundledServers.map((server) => (
          <BundledMcpServerRow
            workspaceId={workspaceId}
            key={`bundled:${server.name}`}
            server={server}
            connection={status?.servers?.find(
              (candidate) => candidate.name === server.name && candidate.origin === "bundled",
            )}
            checking={status === undefined || status.checking}
            signIn={status?.signIns.find((signIn) => signIn.name === server.name)}
            onSignIn={() => signIn("global", server.name)}
            rowId={`bundled:${server.name}`}
            onCancelSignIn={() => cancelSignIn(`bundled:${server.name}`, server.name)}
            onSignOut={() => signOut("global", server.name)}
            onToggle={(enabled) =>
              run(() => actions.onSetBundledServerEnabled(server.name, enabled))
            }
          />
        ))}
      </SettingsGroup>

      <AddMcpServerForm
        workspaceId={workspaceId}
        configPath={globalConfigPath}
        onAdd={(server) => apply(() => actions.onAddServer(server))}
      />

      <SettingsGroup title={t("ui.codeMode")}>
        <SettingsRow
          actionStatuses={codemodeStatuses}
          title={t("ui.alwaysOn")}
          description={t("ui.letsTheModelRunScriptsThatCallToolsTurningItOnAlso")}
        >
          <SettingsSwitch
            checked={codemodeAlwaysOn}
            disabled={!snapshot}
            label={t("ui.codeModeAlwaysOn")}
            onChange={(alwaysOn) => run(() => actions.onSetCodemodeAlwaysOn(alwaysOn), false)}
          />
        </SettingsRow>
      </SettingsGroup>
    </>
  );
}

function isKey(status: ActionStatus, key: string): boolean {
  return status.phase !== "idle" && status.key === key;
}

function McpServerRow({
  workspaceId,
  server,
  connection,
  checking,
  signIn,
  rowId,
  onSignIn,
  onCancelSignIn,
  onSignOut,
  onToggle,
  onRemove,
}: {
  readonly workspaceId: string;
  readonly server: McpServerRecord;
  /** What pi reported for this server, once a read has finished. */
  readonly connection: McpServerStatus | undefined;
  /** A read of the folder's servers is running, or none has finished yet. */
  readonly checking: boolean;
  readonly signIn: McpSignInProgress | undefined;
  /** Names this row as the origin of the cancel its same-named rows share. */
  readonly rowId: string;
  readonly onSignIn: () => void;
  readonly onCancelSignIn: () => void;
  readonly onSignOut: () => void;
  readonly onToggle: (enabled: boolean) => void;
  readonly onRemove: () => void;
}) {
  const { t } = useTranslation();
  const toggleKey = mcpToggleKey(workspaceId, server.scope, server.name);
  const shownEnabled = useShownValue(toggleKey, server.enabled);
  const signInKey = mcpSignInKey(workspaceId, server.scope, server.name);
  const cancelKey = mcpCancelSignInKey(workspaceId, server.name);
  const rowKeys = useMemo(
    () => [
      toggleKey,
      signInKey,
      cancelKey,
      ...(server.scope === "global" ? [mcpRemoveServerKey(workspaceId, server.name)] : []),
    ],
    [workspaceId, server.scope, server.name, toggleKey, signInKey, cancelKey],
  );
  const allStatuses = useActionStatuses(rowKeys);
  const statuses = allStatuses.filter(
    (status) => status.phase === "idle" || status.key !== cancelKey || status.origin === rowId,
  );
  const disabled = isActionBusy(statuses);
  // Its own pending change does not lock the switch: a newer one replaces it.
  const switchDisabled = isActionBusy(statuses.filter((status) => !isKey(status, toggleKey)));
  const cancelDisabled = allStatuses.some(
    (status) => status.phase === "pending" && status.key !== signInKey,
  );

  const target =
    server.transport === "http"
      ? (server.url ?? "")
      : [server.command ?? "", ...(server.args ?? []).map(quoteArgument)].join(" ");
  return (
    <>
      <div
        className="settings-row"
        data-testid="mcp-server-row"
        data-server-name={server.name}
        aria-busy={disabled || undefined}
      >
        <div className="settings-row__label">
          <div className="settings-row__title">{server.name}</div>
          {server.description ? (
            <div className="settings-row__description">{server.description}</div>
          ) : null}
          <div className="settings-row__description">
            {server.scope === "project" ? t("ui.thisProjectValue", { target: target }) : target}
          </div>
          {server.enabled ? (
            <McpConnectionLine checking={checking} connection={connection} signIn={signIn} />
          ) : null}
        </div>
        <div className="settings-row__actions">
          <ActionPendingIndicator statuses={statuses} />
          <McpSignInButton
            cancelDisabled={cancelDisabled}
            connection={connection}
            disabled={disabled}
            signIn={signIn}
            onCancelSignIn={onCancelSignIn}
            onSignIn={onSignIn}
            onSignOut={onSignOut}
          />
          {server.scope === "global" ? (
            <button
              className="button button--secondary"
              disabled={disabled}
              type="button"
              onClick={onRemove}
            >
              {t("settings.common.remove")}
            </button>
          ) : null}
          <SettingsSwitch
            checked={shownEnabled}
            disabled={switchDisabled}
            label={t("ui.enableValue4", { name: server.name })}
            onChange={onToggle}
          />
        </div>
      </div>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}

/** A server pi-gui ships: marked as bundled, with sign-in like an `mcp.json` server. */
function BundledMcpServerRow({
  workspaceId,
  server,
  connection,
  checking,
  signIn,
  rowId,
  onSignIn,
  onCancelSignIn,
  onSignOut,
  onToggle,
}: {
  readonly workspaceId: string;
  readonly server: McpBundledServerRecord;
  readonly connection: McpServerStatus | undefined;
  readonly checking: boolean;
  readonly signIn: McpSignInProgress | undefined;
  /** Names this row as the origin of the cancel its same-named rows share. */
  readonly rowId: string;
  readonly onSignIn: () => void;
  readonly onCancelSignIn: () => void;
  readonly onSignOut: () => void;
  readonly onToggle: (enabled: boolean) => void;
}) {
  const { t } = useTranslation();
  const toggleKey = mcpToggleKey(workspaceId, "bundled", server.name);
  const shownEnabled = useShownValue(toggleKey, server.enabled);
  const signInKey = mcpSignInKey(workspaceId, "global", server.name);
  const cancelKey = mcpCancelSignInKey(workspaceId, server.name);
  const rowKeys = useMemo(
    () => [toggleKey, signInKey, cancelKey],
    [toggleKey, signInKey, cancelKey],
  );
  const allStatuses = useActionStatuses(rowKeys);
  const statuses = allStatuses.filter(
    (status) => status.phase === "idle" || status.key !== cancelKey || status.origin === rowId,
  );
  const disabled = isActionBusy(statuses);
  // Its own pending change does not lock the switch: a newer one replaces it.
  const switchDisabled = isActionBusy(statuses.filter((status) => !isKey(status, toggleKey)));
  const cancelDisabled = allStatuses.some(
    (status) => status.phase === "pending" && status.key !== signInKey,
  );
  return (
    <>
      <div
        className="settings-row"
        data-testid="mcp-server-row"
        data-server-name={server.name}
        data-origin="bundled"
        aria-busy={disabled || undefined}
      >
        <div className="settings-row__label">
          <div className="settings-row__title">
            {server.name}{" "}
            <span
              className="mcp-bundled-tag"
              data-testid="mcp-server-bundled"
              title={t("mcp.bundled.title")}
            >
              {t("mcp.bundled")}
            </span>
          </div>
          {server.description ? (
            <div className="settings-row__description">{server.description}</div>
          ) : null}
          <div className="settings-row__description">{server.target}</div>
          {server.enabled ? (
            <McpConnectionLine checking={checking} connection={connection} signIn={signIn} />
          ) : (
            <div
              className="settings-row__description mcp-state mcp-state--disabled"
              data-testid="mcp-server-state"
              data-state="disabled"
            >
              {t("mcp.state.off")}
            </div>
          )}
        </div>
        <div className="settings-row__actions">
          <ActionPendingIndicator statuses={statuses} />
          <McpSignInButton
            cancelDisabled={cancelDisabled}
            connection={server.enabled ? connection : undefined}
            disabled={disabled}
            signIn={signIn}
            onCancelSignIn={onCancelSignIn}
            onSignIn={onSignIn}
            onSignOut={onSignOut}
          />
          <SettingsSwitch
            checked={shownEnabled}
            disabled={switchDisabled}
            label={t("ui.enableValue4", { name: server.name })}
            onChange={onToggle}
          />
        </div>
      </div>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}

/** Sign in, Sign out, or Cancel while a sign-in runs; nothing for a server without OAuth. */
function McpSignInButton({
  connection,
  signIn,
  disabled,
  cancelDisabled,
  onSignIn,
  onCancelSignIn,
  onSignOut,
}: {
  readonly connection: McpServerStatus | undefined;
  readonly signIn: McpSignInProgress | undefined;
  readonly disabled: boolean;
  readonly cancelDisabled: boolean;
  readonly onSignIn: () => void;
  readonly onCancelSignIn: () => void;
  readonly onSignOut: () => void;
}) {
  const { t } = useTranslation();
  return signIn ? (
    <button
      className="button button--secondary"
      disabled={cancelDisabled}
      type="button"
      onClick={onCancelSignIn}
    >
      {t("settings.common.cancel")}
    </button>
  ) : connection?.usesOAuth && connection.state === "needs-auth" ? (
    <button className="button" disabled={disabled} type="button" onClick={onSignIn}>
      {t("mcp.signIn")}
    </button>
  ) : connection?.usesOAuth && connection.state === "connected" ? (
    <button
      className="button button--secondary"
      disabled={disabled}
      type="button"
      onClick={onSignOut}
    >
      {t("mcp.signOut")}
    </button>
  ) : null;
}

/** The server's state as pi reported it, its error, and the link while a sign-in waits. */
function McpConnectionLine({
  connection,
  checking,
  signIn,
}: {
  readonly connection: McpServerStatus | undefined;
  readonly checking: boolean;
  readonly signIn: McpSignInProgress | undefined;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  if (!connection) {
    return checking ? (
      <div
        className="settings-row__description"
        data-testid="mcp-server-state"
        data-state="checking"
      >
        {t("mcp.checking")}
      </div>
    ) : null;
  }
  const text =
    connection.state === "connected"
      ? t("mcp.state.connected", { count: connection.toolCount })
      : connection.state === "needs-auth"
        ? t("mcp.state.needsAuth")
        : connection.state === "failed"
          ? t("mcp.state.failed")
          : undefined;
  return (
    <>
      {text ? (
        <div
          className={`settings-row__description mcp-state mcp-state--${connection.state}`}
          data-testid="mcp-server-state"
          data-state={connection.state}
        >
          {text}
        </div>
      ) : null}
      {connection.state === "needs-auth" && connection.authProvider ? (
        <div className="settings-row__description">
          {t("mcp.providerSignIn", { provider: connection.authProvider })}
        </div>
      ) : null}
      {connection.error && !signIn ? (
        <div
          className="settings-row__description settings-warning mcp-error"
          data-testid="mcp-server-error"
        >
          {connection.error}
        </div>
      ) : null}
      {signIn?.phase === "starting" ? (
        <div className="settings-row__description" data-testid="mcp-sign-in-starting">
          {t("mcp.signIn.starting")}
        </div>
      ) : null}
      {signIn?.phase === "waiting" && signIn.url ? (
        <div className="mcp-sign-in" data-testid="mcp-sign-in-waiting">
          <div className="settings-row__description">{t("mcp.signIn.waiting")}</div>
          <div className="mcp-sign-in__link">
            <code data-testid="mcp-sign-in-link" title={signIn.url}>
              {signIn.url}
            </code>
            <button
              className="button button--secondary"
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
    </>
  );
}

/** Removing deletes the whole entry, including the settings the list never shows. */
export function removeServerQuestion(server: McpServerRecord, t: Translate): string {
  const question = t("mcp.remove", { name: server.name });
  return server.hasHiddenSettings ? t("mcp.removeHidden", { question: question }) : question;
}

type ServerKind = "command" | "url";

function AddMcpServerForm({
  workspaceId,
  configPath,
  onAdd,
}: {
  readonly workspaceId: string;
  readonly configPath: string;
  readonly onAdd: (server: NewMcpServerInput) => Promise<ActionOutcome>;
}) {
  const { t } = useTranslation();
  const statuses = useActionStatuses(useMemo(() => [mcpAddServerKey(workspaceId)], [workspaceId]));
  const disabled = isActionBusy(statuses);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<ServerKind>("command");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [url, setUrl] = useState("");
  const draftVersion = useRef(0);
  const edit =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      draftVersion.current += 1;
      setter(value);
    };

  const ready = name.trim() !== "" && (kind === "command" ? command.trim() : url.trim()) !== "";

  const submit = async () => {
    const named = description.trim()
      ? { name: name.trim(), description: description.trim() }
      : { name: name.trim() };
    const server: NewMcpServerInput =
      kind === "command"
        ? { ...named, command: command.trim(), args: splitArguments(args) }
        : { ...named, url: url.trim() };
    const version = draftVersion.current;
    const outcome = await onAdd(server);
    if (outcome.kind === "succeeded" && draftVersion.current === version) {
      setName("");
      setDescription("");
      setCommand("");
      setArgs("");
      setUrl("");
    }
  };

  return (
    <SettingsGroup
      title={t("ui.addServer")}
      description={t("ui.savedToValue", { configPath: configPath })}
    >
      <SettingsRow title={t("ui.name")}>
        <input
          aria-label={t("ui.serverName")}
          className="settings-text-input"
          disabled={disabled}
          placeholder="docs"
          value={name}
          onChange={(event) => edit(setName)(event.target.value)}
        />
      </SettingsRow>
      <SettingsRow
        title={t("ui.whatItDoes")}
        description={t("ui.optionalPiTellsTheModelAboutTheServerWithIt")}
      >
        <input
          aria-label={t("ui.serverDescription")}
          className="settings-text-input"
          disabled={disabled}
          placeholder={t("ui.searchesTheTeamSDocs")}
          value={description}
          onChange={(event) => edit(setDescription)(event.target.value)}
        />
      </SettingsRow>
      <SettingsRow title={t("ui.type")}>
        <SettingsSegmented<ServerKind>
          label={t("ui.serverType")}
          options={[
            { value: "command", label: t("ui.command") },
            { value: "url", label: "URL" },
          ]}
          value={kind}
          onChange={edit(setKind)}
        />
      </SettingsRow>
      {kind === "command" ? (
        <>
          <SettingsRow
            title={t("ui.command")}
            description={t("ui.startedOnThisMachineForEachThread")}
          >
            <input
              aria-label={t("ui.serverCommand")}
              className="settings-text-input"
              disabled={disabled}
              placeholder="npx"
              value={command}
              onChange={(event) => edit(setCommand)(event.target.value)}
            />
          </SettingsRow>
          <SettingsRow
            title={t("ui.arguments")}
            description={t("ui.separatedBySpacesQuoteAnArgumentThatContainsSpaces")}
          >
            <input
              aria-label={t("ui.serverArguments")}
              className="settings-text-input"
              disabled={disabled}
              placeholder="-y @modelcontextprotocol/server-filesystem ."
              value={args}
              onChange={(event) => edit(setArgs)(event.target.value)}
            />
          </SettingsRow>
        </>
      ) : (
        <SettingsRow title="URL" description={t("ui.aStreamableHTTPServerIfItNeedsASignInTypeMcp")}>
          <input
            aria-label={t("ui.serverURL")}
            className="settings-text-input"
            disabled={disabled}
            placeholder="https://example.com/mcp"
            value={url}
            onChange={(event) => edit(setUrl)(event.target.value)}
          />
        </SettingsRow>
      )}
      <div className="settings-row">
        <span className="settings-row__description">
          {t("ui.openThreadsReloadToStartItAddEnvOrHeadersInThe")}
        </span>
        <div className="settings-row__control">
          <ActionPendingIndicator statuses={statuses} />
          <button
            aria-busy={disabled || undefined}
            className="button"
            disabled={disabled || !ready}
            type="button"
            onClick={() => {
              submit().catch(logUnexpectedActionError);
            }}
          >
            {t("ui.addServer")}
          </button>
        </div>
      </div>
      <ActionErrorAlert statuses={statuses} />
    </SettingsGroup>
  );
}

/** Splits on spaces, keeping quoted parts ("a b" or 'a b') together. */
export function splitArguments(text: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: string | undefined;
  let started = false;
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = undefined;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) args.push(current);
      current = "";
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (started) args.push(current);
  return args;
}

function quoteArgument(arg: string): string {
  return arg === "" || /\s/.test(arg) ? JSON.stringify(arg) : arg;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
