import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import type { DesktopAppState } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import {
  formatRunDuration,
  scriptRunEndLabel,
  type ScriptRunRecord,
} from "../../../contracts/project-runs";
import { scriptRunKey } from "../../app/actions/action-keys";
import {
  logUnexpectedActionError,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import { getActiveTheme, useActiveTheme } from "../../ui/active-theme";
import { StopSquareIcon } from "../../ui/icons";
import { terminalThemeFor } from "../workbench/terminal-theme";
import { useTick } from "./use-tick";

function formatStartTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });
}

export function ScriptRunSurface({
  snapshot,
  api,
  runStateAction,
}: {
  readonly snapshot: DesktopAppState;
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
}) {
  return (
    <ScriptRunView
      run={snapshot.scriptRuns.find((run) => run.id === snapshot.selectedRunId)}
      api={api}
      onStop={(runId) => {
        runStateAction({
          key: scriptRunKey(runId),
          label: "Stopping...",
          run: () => api.stopScriptRun(runId),
        }).catch(logUnexpectedActionError);
      }}
    />
  );
}

function ScriptRunView({
  run,
  api,
  onStop,
}: {
  readonly run: ScriptRunRecord | undefined;
  readonly api: PiDesktopApi;
  readonly onStop: (runId: string) => void;
}) {
  if (!run) {
    return (
      <section className="run-view" data-testid="run-view">
        <div className="run-view__missing">This run is no longer available</div>
      </section>
    );
  }
  return <ScriptRunDetails key={run.id} run={run} api={api} onStop={onStop} />;
}

function ScriptRunDetails({
  run,
  api,
  onStop,
}: {
  readonly run: ScriptRunRecord;
  readonly api: PiDesktopApi;
  readonly onStop: (runId: string) => void;
}) {
  const running = run.state === "running";
  const now = useTick(running);
  const endMs = run.endedAt ? Date.parse(run.endedAt) : now;
  const duration = formatRunDuration(endMs - Date.parse(run.startedAt));
  const endLabel = scriptRunEndLabel(run);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const activeTheme = useActiveTheme();

  useEffect(() => {
    if (terminalRef.current) terminalRef.current.options.theme = terminalThemeFor(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const terminal = new Terminal({
      allowProposedApi: true,
      convertEol: true,
      disableStdin: true,
      cursorBlink: false,
      cursorStyle: "underline",
      cursorInactiveStyle: "none",
      fontFamily: "Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
      fontSize: 12,
      scrollback: 10_000,
      theme: terminalThemeFor(getActiveTheme()),
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(container);
    terminalRef.current = terminal;
    const fit = () => {
      try {
        fitAddon.fit();
      } catch {
        // The container has no size yet.
      }
    };
    window.requestAnimationFrame(fit);
    const resizeObserver = new ResizeObserver(fit);
    resizeObserver.observe(container);

    let snapshotEnd: number | undefined;
    const waiting: { start: number; data: string }[] = [];
    const write = (start: number, data: string) => {
      const have = snapshotEnd ?? 0;
      if (start + data.length <= have) return;
      terminal.write(start < have ? data.slice(have - start) : data);
      snapshotEnd = start + data.length;
    };
    const unsubscribe = api.onScriptRunOutput((chunk) => {
      if (chunk.runId !== run.id) return;
      if (snapshotEnd === undefined) waiting.push(chunk);
      else write(chunk.start, chunk.data);
    });
    let disposed = false;
    void api
      .getScriptRunOutput(run.id)
      .then((snapshot) => {
        if (disposed) return;
        if (snapshot.text) terminal.write(snapshot.text);
        snapshotEnd = snapshot.end;
        for (const chunk of waiting.splice(0)) write(chunk.start, chunk.data);
      })
      .catch((error: unknown) => {
        console.error("[renderer] getScriptRunOutput failed", error);
      });

    return () => {
      disposed = true;
      unsubscribe();
      resizeObserver.disconnect();
      terminalRef.current = null;
      terminal.dispose();
    };
  }, [api, run.id]);

  return (
    <section className="run-view" data-testid="run-view" data-run-id={run.id}>
      <header className="run-view__header" data-testid="run-view-header">
        <div className="run-view__title-line">
          {running ? (
            <span
              className="session-row__status session-row__status--running"
              data-testid="run-view-spinner"
            />
          ) : null}
          <h2 className="run-view__title" data-testid="run-view-title">
            {run.scriptName}
          </h2>
          <span
            className={`run-view__state run-view__state--${run.state}`}
            data-testid="run-view-state"
          >
            {run.state}
          </span>
          {endLabel ? (
            <span className="run-view__end" data-testid="run-view-end">
              {endLabel}
            </span>
          ) : null}
          {running ? (
            <button
              className="button run-view__stop"
              type="button"
              aria-label="Stop"
              onClick={() => onStop(run.id)}
            >
              <StopSquareIcon />
              <span>Stop</span>
            </button>
          ) : null}
        </div>
        <div className="run-view__meta">
          <code className="run-view__command" data-testid="run-view-command">
            {run.argv.join(" ")}
          </code>
          <span data-testid="run-view-started">{formatStartTime(run.startedAt)}</span>
          <span data-testid="run-view-duration">{duration}</span>
        </div>
      </header>
      <div className="run-view__output" data-testid="run-output" ref={containerRef} />
    </section>
  );
}
