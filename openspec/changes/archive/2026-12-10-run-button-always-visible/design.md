## Context

Today scripts are found only when the Run menu opens. `RunMenu` calls `api.listProjectScripts(workspace.id)`. The main side runs `discoverProjectScripts`, which reads `package.json`, the pnpm workspace packages and the `Makefile`. The sidebar now needs to know if a project has scripts before the menu opens.

## Decisions

### The button asks for the catalog itself

`RunMenuButton` calls the existing `api.listProjectScripts(workspace.id)` when it mounts. It calls it again on each `api.onWindowFocused` event. The project has scripts when any group in `catalog.groups` has at least one script.

- No new IPC channel, preload method or state field. The renderer/main/preload boundary stays as it is.
- Rejected: a `hasScripts` field pushed in workspace state. It would make main run discovery for every state publish, or keep a second cache in sync. That costs more than one call per project per focus.
- Discovery only reads a few files, so one call per visible project per focus is cheap.

### Button states

- Before the first answer arrives, and when the call fails: enabled, as today. A slow or failed check never blocks a run.
- After an answer with no scripts: `disabled`. Its `title` is `No scripts found in package.json or Makefile`. The `aria-label` stays `Run a script in <project>`.
- After an answer with scripts: enabled, with the `title` `Run a script`.
- A disabled button uses the shared `.icon-button:disabled` style in `sidebar.css` (opacity 0.45).
- The button is always visible. The opacity rules in `project-runs.css` lines 1-9 are deleted.

### The empty text in the menu stays

The menu loads its own catalog when it opens. Scripts can be removed after the last check and before the next focus. In that case the menu still shows `No scripts found in package.json or Makefile`. This is existing behaviour, so it gets no new scenario.

## Spikes and evidence

- Window focus already reaches the renderer. `window-owner.ts` `attachActivationTracking` sends `desktopIpc.windowFocused` on every BrowserWindow `focus` event. The preload exposes it as `api.onWindowFocused`. `use-backlog-data.ts`, `diff-panel.tsx`, `use-mcp-status.ts` and `settings-mcp-section.tsx` already refresh this way.
- Tests can trigger it with no real OS focus. `review-auto-refresh.spec.ts`, `mcp-settings.spec.ts`, `mcp-sign-in.spec.ts` and `question-card-reply.spec.ts` call `harness.electronApp.evaluate(({ BrowserWindow }) => { for (const win of BrowserWindow.getAllWindows()) win.emit("focus"); })` in the core background lane. `review-auto-refresh.spec.ts` asserts a refresh through that path.
- I could not run an e2e spike in this worktree: it has no `node_modules`. The evidence above is from code that is merged and covered by those tests.
- Playwright `toBeVisible` counts `opacity: 0` as visible. The visibility check must read the computed `opacity`.

## Risks

- `a reopened run menu lists its scripts after a dismissed load` holds `listProjectScripts` and counts calls. The sidebar now makes calls too, so that test reads the call count before it opens the menu and waits for that count plus 1, then plus 2.
