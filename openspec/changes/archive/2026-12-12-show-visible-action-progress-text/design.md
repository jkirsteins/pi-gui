## Context

`ActionPendingIndicator` (`apps/desktop/src/app/actions/action-feedback.tsx`) renders, for each pending status with `indicatorVisible`, a `span.action-indicator` with `role="status"`, `aria-label={label}` and `title={label}`. It holds only an `aria-hidden` spinner. `.action-indicator` has a fixed 14 x 14 px box (`apps/desktop/src/styles/actions.css`).

## Decisions

### Opt-in prop on the shared indicator

- Add `readonly showLabel?: boolean` to the props of `ActionPendingIndicator`. Default is off.
- With `showLabel`, the status span also gets the class `action-indicator--labelled`. After the spinner it renders `<span className="action-indicator__label" aria-hidden="true">{status.label}</span>`.
- `role="status"`, `aria-label` and `title` stay as they are, with or without `showLabel`.
- Only the three call sites below pass `showLabel`. No other call site changes.

### Accessibility

- The accessible name must stay the progress text, because existing tests use `getByRole("status", { name: /^Archiving/ })`.
- Spike (Playwright with system Chrome, page set with `setContent`):
  - A `role="status"` span with `aria-label="Archiving..."` and a child `<span aria-hidden="true">Archiving...</span>`: the aria snapshot is `status "Archiving..."`, the name matches `/^Archiving/`, and the child passes `toBeVisible()` and `toHaveText("Archiving...")`.
  - A `role="status"` span with a visible text child and no `aria-label`: the snapshot is `status: Pinning...` with no name, and `getByRole("status", { name: /^Pinning/ })` matches 0 elements. A status takes no name from its content.
- So the design keeps `aria-label` for the name and marks the visible text `aria-hidden="true"`. The text is read once, from the name.
- `title` stays. It gives the full text on hover when the visible text is cut off.

### Styles (`apps/desktop/src/styles/actions.css`)

- `.action-indicator--labelled`: `width: auto; height: auto; min-width: 0; gap: 4px;`.
- `.action-indicator__label`: `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; font-weight: 500; color: var(--muted-soft);`. This matches `.session-row__time`.
- `.action-indicator--labelled .action-indicator__spinner`: `flex: none;`.
- `.session-row__trailing .action-indicator__label`: `max-width: 112px;`. The trailing grid column is `auto`, so this cap keeps the thread title from being squeezed by a long label.
- Keep the existing rule that adds `margin-right: var(--thread-action-cluster-width)` to the indicator on a hovered, focused or pinned thread row. It applies to the whole labelled indicator, so the text moves left of the action cluster and does not collide with it.
- Review fix round 1 replaces some of these values. The final rules are in task R1.3 of `tasks.md`: the label gets `min-width: 28px` and the labelled indicator `min-width: 46px`. The thread title column keeps at least 40 px. A thread row hides its worktree icon while the text shows.

### Several pending actions in one place (review fix round 1)

- With `showLabel`, only the last shown pending status renders the spinner and the text. Each earlier one renders as an empty, visually hidden status (`action-indicator--stacked`) that keeps its `aria-label` and `title`. So a row never shows two texts side by side, and every action keeps its status for screen readers and tests.
- "Last" means last in the fixed order of the place's action keys (`threadActionKeys` and `workspaceActionKeys` in `apps/desktop/src/app/actions/action-keys.ts`), not the most recently started action. `useActionStatuses` returns statuses in that key order. Thread row and header: rename, pin (pin and unpin), archive (archive and restore), mark as read. Folder row: rename, remove, icon (hide and detect), create worktree, remove worktree. For a thread row with archive started first and pin second, the text shown is "Archiving...".

### Folder row at narrow widths (review fix round 1)

- At the narrowest sidebar (200 px), the folder name (48 px minimum) and three 28 px buttons leave about 17 px for the indicator. That is not enough for any text.
- While a labelled action is pending and the row is neither hovered nor keyboard-focused (`:has(:focus-visible)`), the "Run a script" and "New thread" buttons are hidden, and the text takes their place. This works like the thread row, where the text takes the place of the time. The "Workspace actions" button stays.
- On hover or keyboard focus, the buttons come back and the text is hidden. The spinner and its tooltip stay.
- The buttons are hidden with a zero-size, transparent box (`position: absolute; width: 0; height: 0; opacity: 0`), not with `display: none`, so they stay in the Tab order (review fix round 2). With `display: none`, Tab from the folder name button dropped focus to `body`.

### Spike results (review fix round 1)

The CSS was injected at runtime into the Electron bundle of head 38347b28 (`/tmp/spike-204-11-r1`).

- Folder row, rename held, not hovered: at 200 px the text is 61 of 64 px wide and the name is 19 px. At 236 px the text is 64 of 64 px and the name is 57 px. On hover, the buttons are back at both widths, the text is hidden, and the spinner shows.
- Thread row, archive and pin held, pinned and hovered: at 200 px there is one visible spinner and 35 of 61 px of "Archiving...". The text's right edge is exactly at the action cluster, and the title is 8 px. At 236 px the text is 61 of 61 px and the title is 22 px. A simulated worktree icon gives the same numbers.
- On head 38347b28 without the new CSS: at 200 px a single hovered thread action already squeezes the title to 0 px. With two actions, the first text starts at x = -64.
- Paint check: a screenshot of the label's box differs from one taken with `visibility: hidden` on the label. With `opacity: 0` on the label, the two screenshots are equal.

### Placement

- Thread row (`sidebar.tsx`, `session-row__trailing`): pass `showLabel` to the existing `ActionPendingIndicator`. The time is already hidden while the indicator shows, so the text takes the place of the time.
- Folder row (`sidebar.tsx`, `workspace-row__actions`): pass `showLabel`. The indicator is already the first child of the actions, so the text sits before the action buttons. `.workspace-row__name` already truncates with an ellipsis, and the row grid is `minmax(0, 1fr) auto`, so the name gives up room.
- Chat header (`chat-header-actions.tsx`): pass `showLabel`, and move the `ActionPendingIndicator` before the "Thread actions" button inside `.chat-header__menu-wrap`. The text then reads left of the "..." button, and the button keeps its place at the right end, so the menu still opens under it.

## Verification commands

The core e2e command form `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <spec> -g "<name>"` was run in this worktree on the existing test "the header shows progress and errors for the open thread". It built the app and the test passed. A `-g` name with no matching test makes Playwright exit non-zero ("No tests found").

## Left out

- Visible text on the compact controls (user decision).
