import {
  useCallback,
  useContext,
  type ContextType,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import type { WorkspaceRecord } from "../../../contracts/desktop-state";
import {
  formatRunDuration,
  type ProjectScript,
  type ProjectScriptCatalog,
  type ScriptRunRecord,
} from "../../../contracts/project-runs";
import { projectScriptKey, scriptRunKey } from "../../app/actions/action-keys";
import { logUnexpectedActionError, runAction } from "../../app/actions/use-desktop-actions";
import { PinIcon, PlayIcon, StopSquareIcon } from "../../ui/icons";
import { ScriptRunActionsContext } from "./run-row";
import { useTick } from "./use-tick";

interface RunMenuProps {
  readonly workspace: WorkspaceRecord;
}

function matches(script: ProjectScript, query: string): boolean {
  const text = query.trim().toLowerCase();
  if (!text) return true;
  return (
    script.name.toLowerCase().includes(text) || script.displayCommand.toLowerCase().includes(text)
  );
}

export function RunMenuButton({ workspace }: RunMenuProps) {
  const [open, setOpen] = useState(false);
  const [hasScripts, setHasScripts] = useState<boolean | undefined>();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const api = useContext(ScriptRunActionsContext)?.api;

  useEffect(() => {
    if (!api) return;
    let latest = 0;
    let disposed = false;
    const check = () => {
      const id = ++latest;
      api
        .listProjectScripts(workspace.id)
        .then((catalog) => {
          if (disposed || id !== latest) return;
          const found = catalog.groups.some((group) => group.scripts.length > 0);
          setHasScripts(found);
          if (!found) setOpen(false);
        })
        .catch(() => {
          if (disposed || id !== latest) return;
          setHasScripts(undefined);
        });
    };
    check();
    const unsubscribe = api.onWindowFocused(check);
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [api, workspace.id]);

  const noScripts = hasScripts === false;
  return (
    <>
      <button
        ref={buttonRef}
        aria-label={`Run a script in ${workspace.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="icon-button workspace-row__action-button workspace-row__run-button"
        disabled={noScripts}
        title={noScripts ? "No scripts found in package.json or Makefile" : "Run a script"}
        type="button"
        onClick={() => setOpen((current) => !current)}
      >
        <PlayIcon />
      </button>
      {open ? (
        <RunMenu workspace={workspace} anchorRef={buttonRef} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function RunMenu({
  workspace,
  anchorRef,
  onClose,
}: RunMenuProps & {
  readonly anchorRef: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
}) {
  const actions = useContext(ScriptRunActionsContext);
  if (!actions) return null;
  return (
    <RunMenuContent
      workspace={workspace}
      anchorRef={anchorRef}
      onClose={onClose}
      actions={actions}
    />
  );
}

function RunMenuContent({
  workspace,
  anchorRef,
  onClose,
  actions,
}: RunMenuProps & {
  readonly anchorRef: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
  readonly actions: NonNullable<ContextType<typeof ScriptRunActionsContext>>;
}) {
  const { api, runs, runStateAction } = actions;
  const onSelectRun = actions.select;
  const [catalog, setCatalog] = useState<ProjectScriptCatalog | undefined>();
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<
    { top: number; left: number; maxHeight: number } | undefined
  >();
  const activeRuns = runs.filter(
    (run) => run.workspaceId === workspace.id && run.state === "running",
  );
  const now = useTick(activeRuns.length > 0);

  useLayoutEffect(() => {
    const rect = anchorRef.current?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!rect || !menu) return;
    const width = 340;
    const gap = 6;
    const margin = 8;
    const below = window.innerHeight - rect.bottom - gap - margin;
    const above = rect.top - gap - margin;
    const openBelow = menu.scrollHeight <= below || below >= above;
    const maxHeight = Math.max(120, Math.min(480, openBelow ? below : above));
    const height = Math.min(menu.scrollHeight, maxHeight);
    const top = Math.max(margin, openBelow ? rect.bottom + gap : rect.top - gap - height);
    const left = Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin));
    setPosition((current) =>
      current?.top === top && current.left === left && current.maxHeight === maxHeight
        ? current
        : { top, left, maxHeight },
    );
  }, [anchorRef, catalog, error, query, activeRuns.length]);

  useEffect(() => {
    let cancelled = false;
    api
      .listProjectScripts(workspace.id)
      .then((next) => {
        if (!cancelled) setCatalog(next);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [api, workspace.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        anchorRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [anchorRef, onClose]);

  const activeRunFor = useCallback(
    (scriptId: string) => activeRuns.find((run) => run.scriptId === scriptId),
    [activeRuns],
  );

  const start = (script: ProjectScript) => {
    runStateAction({
      key: projectScriptKey(workspace.id, script.id),
      label: `Starting ${script.name}...`,
      run: () => api.startScriptRun(workspace.id, script.id),
    })
      .then((outcome) => {
        if (outcome.kind === "failed") setError(outcome.error);
        else onClose();
      })
      .catch(logUnexpectedActionError);
  };
  const stop = (run: ScriptRunRecord) => {
    runStateAction({
      key: scriptRunKey(run.id),
      label: `Stopping ${run.scriptName}...`,
      run: () => api.stopScriptRun(run.id),
    }).catch(logUnexpectedActionError);
  };
  const show = (run: ScriptRunRecord) => {
    onSelectRun(run.id);
    onClose();
  };
  const togglePin = (script: ProjectScript, pinned: boolean) => {
    runAction({
      key: projectScriptKey(workspace.id, `pin:${script.id}`),
      label: "Saving pin...",
      run: () => api.setProjectScriptPinned(workspace.id, script.id, pinned),
    })
      .then((outcome) => {
        if (outcome.kind === "succeeded") setCatalog(outcome.value);
        else if (outcome.kind === "failed") setError(outcome.error);
      })
      .catch(logUnexpectedActionError);
  };

  const allScripts = catalog?.groups.flatMap((group) => group.scripts) ?? [];
  const pinnedIds = new Set(catalog?.pinnedScriptIds ?? []);
  const pinnedScripts = allScripts.filter((script) => pinnedIds.has(script.id));

  const scriptRow = (script: ProjectScript, section: string) => {
    const activeRun = activeRunFor(script.id);
    const pinned = pinnedIds.has(script.id);
    return (
      <div
        key={`${section}:${script.id}`}
        className="run-menu__script"
        data-testid="run-menu-script"
        data-script-id={script.id}
      >
        <span className="run-menu__script-text">
          <span className="run-menu__name">{script.name}</span>
          <span className="run-menu__command">{script.displayCommand}</span>
        </span>
        <span className="run-menu__script-actions">
          <button
            aria-label={`${pinned ? "Unpin" : "Pin"} ${script.name}`}
            aria-pressed={pinned}
            className="icon-button run-menu__icon-button"
            type="button"
            onClick={() => togglePin(script, !pinned)}
          >
            <PinIcon filled={pinned} />
          </button>
          {activeRun ? (
            <>
              <button
                aria-label={`Stop ${script.name}`}
                className="icon-button run-menu__icon-button"
                type="button"
                onClick={() => stop(activeRun)}
              >
                <StopSquareIcon />
              </button>
              <button
                aria-label={`Show ${script.name}`}
                className="run-menu__text-button"
                type="button"
                onClick={() => show(activeRun)}
              >
                Show
              </button>
            </>
          ) : (
            <button
              aria-label={`Run ${script.name}`}
              className="icon-button run-menu__icon-button"
              type="button"
              onClick={() => start(script)}
            >
              <PlayIcon />
            </button>
          )}
        </span>
      </div>
    );
  };

  const visiblePinned = pinnedScripts.filter((script) => matches(script, query));
  const visibleGroups = (catalog?.groups ?? [])
    .map((group) => ({
      label: group.label,
      scripts: group.scripts.filter((script) => matches(script, query)),
    }))
    .filter((group) => group.scripts.length > 0);

  const menu = (
    <div
      ref={menuRef}
      className="run-menu"
      data-testid="run-menu"
      role="menu"
      style={
        position
          ? { top: position.top, left: position.left, maxHeight: position.maxHeight }
          : { visibility: "hidden" }
      }
    >
      <div className="run-menu__header" data-testid="run-menu-header">
        {catalog
          ? `Runs in ${catalog.folderName}${catalog.branchLabel ? ` on ${catalog.branchLabel}` : ""}`
          : "Loading scripts..."}
      </div>
      {error ? (
        <div className="action-error" role="alert">
          <span className="action-error__message">{error}</span>
        </div>
      ) : null}
      {catalog && allScripts.length === 0 ? (
        <div className="run-menu__empty">No scripts found in package.json or Makefile</div>
      ) : null}
      {allScripts.length > 0 ? (
        <input
          aria-label="Search scripts"
          autoFocus
          className="run-menu__search"
          placeholder="Search scripts"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      ) : null}
      {activeRuns.length > 0 ? (
        <section aria-label="Running" className="run-menu__section">
          <div className="run-menu__section-title">Running</div>
          {activeRuns.map((run) => (
            <div
              key={run.id}
              className="run-menu__script run-menu__script--running"
              data-testid="run-menu-running"
              data-run-id={run.id}
              onClick={() => show(run)}
            >
              <span className="run-menu__script-text">
                <span className="run-menu__name">{run.scriptName}</span>
                <span className="run-menu__command">
                  {formatRunDuration(now - Date.parse(run.startedAt))}
                </span>
              </span>
              <span className="run-menu__script-actions">
                <button
                  aria-label={`Stop ${run.scriptName}`}
                  className="icon-button run-menu__icon-button"
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    stop(run);
                  }}
                >
                  <StopSquareIcon />
                </button>
              </span>
            </div>
          ))}
        </section>
      ) : null}
      {visiblePinned.length > 0 ? (
        <section aria-label="Pinned" className="run-menu__section">
          <div className="run-menu__section-title">Pinned</div>
          {visiblePinned.map((script) => scriptRow(script, "pinned"))}
        </section>
      ) : null}
      {visibleGroups.length > 0 ? (
        <section aria-label="All scripts" className="run-menu__section">
          <div className="run-menu__section-title">All scripts</div>
          {visibleGroups.map((group) => (
            <div key={group.label} className="run-menu__group">
              <div className="run-menu__group-title">{group.label}</div>
              {group.scripts.map((script) => scriptRow(script, "all"))}
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
  return createPortal(menu, document.body);
}
