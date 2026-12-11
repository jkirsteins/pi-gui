## Context

The sidebar groups threads by time (the default) or by folder. Only the folder grouping draws collapsible folder rows. `WorkspaceFolderContent` in `apps/desktop/src/features/threads/sidebar.tsx` draws one folder row. It gets `threads` (the folder's top-level, unpinned, unarchived threads, with nested workers under `children`) and `collapsed`. In the time grouping, `threads` is `undefined`.

`threadIndicator()` in `apps/desktop/src/features/threads/thread-groups.ts` already returns the one status mark of a thread row. It folds in nested workers and skips "waiting" for finished tasks.

The spec layout switch in `apps/desktop/src/features/extensions/spec-layout-preference.ts` is a renderer-only preference in `localStorage` with a change event. It is the pattern to copy.

## Goals / Non-Goals

**Goals:**

- Show waiting and running work on a collapsed folder row through its name text and a small count.
- Reuse `threadIndicator()` so the folder agrees with its thread rows.
- Keep everything behind an experimental switch that is off by default.

**Non-Goals:**

- Any change to thread rows, expanded folders or the time grouping.
- Counting pinned threads. They are visible in the Pinned section.

## Decisions

### 1. Aggregation: `folderActivity()`

Add to `thread-groups.ts`:

```ts
export interface FolderActivity {
  readonly waiting: boolean;
  readonly running: boolean;
  readonly count: number;
}

export function folderActivity(threads: readonly ThreadListEntry[]): FolderActivity;
```

For each thread in `threads`, take `threadIndicator(thread)`. `waiting` is true when any indicator is "waiting". `running` is true when any indicator is "running". `count` is the number of threads whose indicator is "waiting" or "running". Only the given (top-level) threads are counted. A nested worker counts only through its lead, so a lead whose worker runs counts once.

A thread with an open question while its own run is live has indicator "waiting". It makes the name amber, not pulsing. This matches its thread row, which shows the waiting dot and no spinner.

### 2. The switch: `folder-activity-preference.ts`

New file `apps/desktop/src/features/threads/folder-activity-preference.ts`, a copy of the spec layout pattern:

- `FOLDER_ACTIVITY_STORAGE_KEY = "pi-gui:collapsed-folder-activity"`.
- Change event name `"pi-gui:folder-activity-change"`.
- `readFolderActivity(): boolean` returns true only when the stored value is `"on"`. Any other value, a missing value or a storage error returns false.
- `writeFolderActivity(on: boolean): void` stores `"on"` or `"off"`, then dispatches the change event on `window`.
- `useFolderActivity(): boolean` uses `useSyncExternalStore`, subscribed to the change event and the `storage` event.

### 3. The folder row

In `WorkspaceFolderContent`:

- `const showActivity = useFolderActivity() && collapsed && threads !== undefined;`
- `const activity = showActivity ? folderActivity(threads) : undefined;` (compute only when shown).
- On the `.workspace-row` div, set `data-folder-waiting="true"` when `activity?.waiting`, and `data-folder-running="true"` when `activity?.running`. Leave both attributes off otherwise.
- Inside the `.workspace-row__select` button, right after `.workspace-row__name`, render `<span className="workspace-row__activity-count">{activity.count}</span>` only when `activity` exists and `activity.count > 0`.

The row draws nothing new in any other case. So the switch off, an expanded folder and an idle folder all render exactly today's markup.

### 4. Styles in `apps/desktop/src/styles/sidebar.css`

```css
.workspace-row[data-folder-waiting] .workspace-row__name {
  color: var(--status-warning);
}

.workspace-row[data-folder-running] .workspace-row__name {
  animation: folder-name-pulse 2.4s ease-in-out infinite alternate;
}

@keyframes folder-name-pulse {
  from {
    opacity: 1;
  }
  to {
    opacity: 0.55;
  }
}

.workspace-row__select:has(.workspace-row__activity-count) {
  grid-template-columns: none;
  grid-auto-flow: column;
  grid-auto-columns: auto;
  justify-content: start;
  column-gap: 6px;
}

.workspace-row__activity-count {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
}

@media (prefers-reduced-motion: reduce) {
  .workspace-row[data-folder-running] .workspace-row__name {
    animation: none;
  }
}
```

The attribute selectors have higher specificity than any `.workspace-row--active .workspace-row__name` rule, so amber wins on the selected folder too. The global reduced-motion rule in `base.css` only shortens animations. It keeps the animation name. So the explicit `animation: none` is needed, and tests can read `animationName === "none"`.

`.workspace-row__select` is a grid with one column (`minmax(0, 1fr)`), or two with a project icon. Without the `:has(...)` rule, the count would start a second grid row. The `:has(...)` rule gives the project icon, the name and the count one auto column each, side by side, 6 px apart. It must come after the `.workspace-row__select:has(.workspace-row__project-icon)` rule, which has the same specificity. The absolutely positioned `.workspace-row__icon` takes no grid cell. The name column can shrink below the text width because `.workspace-row__name` has `min-width: 0`, so a long name still ends with an ellipsis and the count stays visible. The count needs no margin and no `flex-shrink`.

### 5. Settings

- `settings-experimental-section.tsx`: add a second `SettingsRow` with a `SettingsSwitch`. Title, description and switch label come from new keys:
  - `settings.experimental.folderActivity.title`: "Activity on collapsed folders"
  - `settings.experimental.folderActivity.description`: "A collapsed folder's name turns amber when a thread waits for you and pulses while a thread runs. A small number counts these threads."
  - `settings.experimental.folderActivity.label`: "Show activity on collapsed folders"
- Add the keys to `apps/desktop/src/i18n/messages/en.ts` only. `zh-CN.ts` is partial on purpose and falls back to English.
- `settings-sections.tsx`: add `"folder"`, `"collapsed"` and `"activity"` to the experimental section's keywords. Settings search matches the query as a substring of each section's title, group and keywords (`secondary-surface.tsx`). Today no section's English title, group or keywords contain these words, so each search lists only "Experimental features" after the change and lists nothing before it.

### 6. Tests

- Unit: one test in `apps/desktop/tests/unit/thread-groups.spec.ts` for `folderActivity()`, using the file's `session()`, `workspace()`, `state()` and `link()` helpers.
- Electron: new file `apps/desktop/tests/core/collapsed-folder-activity.spec.ts`. Each test seeds an agent dir and a workspace with named sessions (`seedNamedTextSessionFixture`), writes `ui-state.json` with `version: 19`, `threadGrouping: "workspace"` and `collapsedWorkspaceIds: [workspacePath]`, and launches with `scrubProviderEnv: true`. A helper turns the switch on by writing `localStorage["pi-gui:collapsed-folder-activity"] = "on"` and dispatching `new Event("pi-gui:folder-activity-change")` on `window`. Running and waiting threads come from `emitTestSessionEvent` (a `sessionUpdated` event with `status: "running"`, a `runCompleted` event to end it, and a `hostUiRequest` select question), as in `tests/core/sidebar-child-activity.spec.ts`.
- Amber is checked by comparing the name's computed `color` with the computed `color` of a probe element styled `color: var(--status-warning)`. The pulse is checked by `animationName === "folder-name-pulse"` and `animationIterationCount === "infinite"`.

## Spikes

All spikes ran in a throwaway copy of this branch at `/tmp/cfa-spike` (via `git archive HEAD`, `pnpm install`, `pnpm build`), with a throwaway test `apps/desktop/tests/core/spike-folder.spec.ts` run by `node apps/desktop/scripts/run-core-spec.mjs`. Result: 1 passed (4.4s).

- Seeding `ui-state.json` with `threadGrouping: "workspace"` and `collapsedWorkspaceIds: [workspacePath]` launches the app with that folder collapsed: `.workspace-row__select` has `aria-expanded="false"` and no `.session-row` is drawn.
- In that collapsed folder, a `sessionUpdated` running event makes the session's status `running`, and a `hostUiRequest` select question adds one pending dialog for another session. Both show in `getDesktopState()` while the folder stays collapsed.
- `window.emulateMedia({ reducedMotion: "reduce" })` works in the Electron window: `matchMedia("(prefers-reduced-motion: reduce)").matches` becomes true.
- With an injected rule that animates `.workspace-row__name` and sets `animation: none` under reduced motion, `getComputedStyle(name).animationName` reads the keyframes name, then `"none"` after `emulateMedia`.
- `--status-warning` resolves on the folder name (`#d97706` in the default theme).
- Inside a pi thread, the inherited variables `PI_GUI_PROCESS_ROLE`, `PI_GUI_RUNTIME_CONFIG`, `PI_SESSION_FILE`, `PI_SESSION_ID` and `PI_GUI_LAG_PROBE` must be unset for Electron tests. So the e2e "Verified by" commands start with `env -u ...`, as in the archived change `approval-card-requirements-view`.
- The unit command form `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "<name>"` runs without a build (checked with "ready mark priority": 1 passed).
- Note: this worktree has no `node_modules`. The implementer runs `pnpm install` first. If Electron's binary is missing afterwards, run `node node_modules/electron/install.js`.

## Risks / Trade-offs

- [The count inside the folder button changes its accessible name while shown, for example "my-repo 2"] -> Only with the switch on and only while work is active. No existing test runs with the switch on.
- [A slow pulse may still distract some users] -> It is off by default, slow (2.4s each way) and stops under reduced motion.
