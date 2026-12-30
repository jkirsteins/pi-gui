## Context

`.queued-composer-message--thread .queued-composer-message__text` draws its text on one line (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis`). The text element itself has `min-width: 0`. But these grid containers above it have no `grid-template-columns`, so each has one implicit `auto` column:

- `.queued-composer-message` (grid)
- `.queued-composer-messages` (grid)
- `.conversation--composer` (grid; the question card, the notices and the composer surface are its items)
- `.main` when the side panel is closed (grid with `grid-template-rows` only)

An `auto` column takes at least the min-content width of its items. Grid items default to `min-width: auto`. So the width of the full line moves up through every level, and the composer surface and `.main`'s column get as wide as the line. `.main` has `overflow: hidden`, so the excess is clipped, and the pane can even scroll sideways inside it.

## Spike results

Spike: a Playwright Electron spec in `/tmp/spike-overflow`, run against this worktree's build with the helpers from `apps/desktop/tests/helpers/electron-app.ts`. It injects a running snapshot whose queued message has `threadMessage` set and a text of about 850 characters on one line (the same way `emitRunningSnapshot` in `queued-messages.spec.ts` does). Window 1480 px wide, `.main` clientWidth 1244 px. Variants were applied by injecting a `<style>` element.

| Variant             | Side panel | `.main` scrollWidth | `.topbar` right | `.composer__surface` right | text scrollWidth / clientWidth |
| ------------------- | ---------- | ------------------- | --------------- | -------------------------- | ------------------------------ |
| current CSS         | closed     | 8597                | 6306            | 8833                       | 5844 / 5844                    |
| current CSS         | open       | 6046                | 1040            | 6282                       | 5844 / 5844                    |
| `.main` column only | closed     | 6184                | 1480            | 6420                       | 5844 / 5844                    |
| composer grids only | closed     | 1244                | 1480            | 1318                       | 5844 / 742                     |
| composer grids only | open       | 1244                | 1040            | 1016                       | 5844 / 578                     |

Findings:

- The bug shows in both layouts. With the side panel open, `.main--with-side-panel` already uses `minmax(0, 1fr)`, so the top bar keeps its width. But the composer surface still overflows the pane (right edge 6282), and `.main` scrolls sideways.
- The `.main` column fix alone does not help. The composer grid fix alone fixes both layouts.
- With the composer grid fix (measured in a run that also emulated a `.main` column, which does not change these numbers), the text's right edge is left of the actions' left edge in both layouts (1168 < 1180 closed, 866 < 878 open).

## Decisions

### Fix: explicit `minmax(0, 1fr)` columns

Add `grid-template-columns: minmax(0, 1fr);` to `.conversation--composer`, `.queued-composer-messages` and `.queued-composer-message`. A `minmax(0, 1fr)` column fills the container and has a minimum of 0, so no item's min-content width can widen it. This is the same pattern `.main--with-side-panel` already uses. It covers any one-line content in the composer, not only this row.

`.main` is not changed. The spike shows that a `.main` column fix alone does not help, and the composer fix alone is enough in both layouts. A `.main` guard would have no scenario that fails without it, so it is out of scope.

Alternative considered: `min-width: 0` on each grid item in the chain. It works too, but it needs a rule on every item type (surface, question card, notices, rows). The column rule is set once per container and also covers items added later.

### Test

One Electron test in `apps/desktop/tests/core/queued-messages.spec.ts`. It injects the queued thread message with the file's existing `emitRunningSnapshot` helper, because that is fast and needs no second thread. The thread-to-thread delivery is already covered by `same-project-thread-messages.spec.ts`. The test measures with `getBoundingClientRect`, first with the side panel closed, then after clicking `toggle-side-panel`. It asserts on the `.conversation--composer` right edge instead of a question card: the card is an item of that grid, so it gets the same column.

## Risks

- `.conversation--composer` is also used in `new-thread-view.tsx`. A `minmax(0, 1fr)` column there only stops overflow, and it fills the container like the implicit column did, so nothing else changes.
