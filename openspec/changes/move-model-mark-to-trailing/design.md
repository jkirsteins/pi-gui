## Context

The mark lives in `.session-row__title-line` inside `.session-row__body` (sidebar.tsx, around line 1909). The row is a grid: disclosure column, the `.session-row__select` button, and `.session-row__trailing`. Both the select button and the trailing group are centered on the row. On a two-line row the title line sits above the row's middle, so the mark sits above the trailing icons.

`.session-row__trailing` holds the worktree arrow (absolutely placed at its left edge, with `padding-left` room reserved for it), the time, and the action cluster (absolutely placed at its right edge). On hover, focus and pinned rows the trailing group grows to `min-width: var(--thread-action-cluster-width)` (plus the arrow room), and the time fades out under the cluster.

## Decisions

### The mark becomes the last column of the select button

Move the mark element, unchanged (`span.session-row__model-mark` with `data-model-mark`, `role="img"`, `aria-label`, and `ModelMarkGlyph` inside), out of `.session-row__title-line` to the end of `.session-row__select`, after the stage badge. The select button already puts every child after the body in its own `auto` grid column, centered on the row.

Why this place:

- The select button and the trailing group are both centered on the row, so the mark is centered with the arrow and the time on any row height, with no extra rule.
- The mark is the select button's right-most item, and the trailing group follows it in the row grid. So the mark is always just left of the arrow, or of the time when there is no arrow.
- When the trailing group grows on hover, focus or pin, the grid shrinks the select button. The mark moves left with it and never sits under the action cluster.
- The title column is `minmax(0, 1fr)`, so the title shrinks and truncates before the mark.
- The mark stays inside the select button, so a click on it still selects the thread, as today. No new focusable element is added.

Alternative rejected: putting the mark inside `.session-row__trailing`. The action cluster is absolutely placed over the right part of that group, and the arrow is absolutely placed at its left edge. The mark would need new room reserved in every hover, focus and pinned min-width rule, which touches the trailing behaviour that is out of scope.

### CSS

Keep the mark's size and colors. Its `margin-left: 6px` is no longer needed for spacing from the title, because the select button's `column-gap` already separates columns; set it to 0. `.session-row__title-line` keeps its flex layout; only the mark leaves it.

### Measuring centers

The new test measures the element boxes (`getBoundingClientRect()` of `.session-row__model-mark`, `.session-row__workspace-icon` and `.session-row__time`), not the drawn paths. The arrow and the time are boxes centered by layout, so the mark's box is the matching thing to compare.

## Spike

A static page outside the worktree (`/tmp/spike-mark/index.html`) loaded the real `tokens.css`, `base.css`, `sidebar.css` and `actions.css`, with row markup copied from `sidebar.tsx` and the mark moved to the end of `.session-row__select`. Chromium 1248 (headless, through Playwright) measured these rows in a 300px sidebar:

| Row                                         | Mark center vs arrow / time center | Gap mark -> next item            | Title end vs mark start     |
| ------------------------------------------- | ---------------------------------- | -------------------------------- | --------------------------- |
| Worktree, `TASK-147` line (46px tall)       | 0px / 0px                          | 8px to arrow                     | title ends 58px before      |
| No worktree, context line (46px)            | - / 0px                            | 8px to time                      | ends before                 |
| No worktree, one line (38px)                | - / 0px                            | 8px to time                      | ends before                 |
| Worktree, `TASK-1` line, pinned, long title | 0px / 0px                          | 8px to arrow, 28px to pin button | truncated, ends 14px before |
| Worktree, one line, hovered, long title     | 0px / 0px                          | 8px to arrow, 28px to buttons    | truncated, ends 14px before |
| No worktree, two lines, hovered             | - / 0px                            | 8px to the buttons               | ends before                 |

The mark stayed `visibility: visible` with a 12px box in every state. This confirms the scenario limits (1px centers, 0 to 8px gap, no overlap, ellipsis before the mark).

The spike used static markup, so it missed one fact. In the real app a pinned child row shows no mark: `nestThreads()` in `apps/desktop/src/features/threads/thread-groups.ts` does not nest a pinned child, so the row has no `parentKey`, and `sidebar.tsx` draws the mark only when `parentKey` is set. The user chose to keep that. The pinned row in the table above is not part of the contract.

## Risks

- Rows with a stage badge show the mark after the badge. Only child threads show a mark, and the stage badge is on lead threads, so this order is rare. It still matches "just left of the arrow or the time".
