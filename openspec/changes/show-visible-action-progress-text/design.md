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

### Placement
- Thread row (`sidebar.tsx`, `session-row__trailing`): pass `showLabel` to the existing `ActionPendingIndicator`. The time is already hidden while the indicator shows, so the text takes the place of the time.
- Folder row (`sidebar.tsx`, `workspace-row__actions`): pass `showLabel`. The indicator is already the first child of the actions, so the text sits before the action buttons. `.workspace-row__name` already truncates with an ellipsis, and the row grid is `minmax(0, 1fr) auto`, so the name gives up room.
- Chat header (`chat-header-actions.tsx`): pass `showLabel`, and move the `ActionPendingIndicator` before the "Thread actions" button inside `.chat-header__menu-wrap`. The text then reads left of the "..." button, and the button keeps its place at the right end, so the menu still opens under it.

## Verification commands
The core e2e command form `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <spec> -g "<name>"` was run in this worktree on the existing test "the header shows progress and errors for the open thread". It built the app and the test passed. A `-g` name with no matching test makes Playwright exit non-zero ("No tests found").

## Left out
- A test at a narrow sidebar width for the ellipsis. The CSS gives the ellipsis; the scenarios check the main risk, a collision with the hover action cluster.
- Visible text on the compact controls (user decision).
