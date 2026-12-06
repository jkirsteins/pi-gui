# Design

## Context

See proposal.md for the problem and the measured positions. Relevant current structure, all in `apps/desktop/src/features/threads/sidebar.tsx` and `apps/desktop/src/styles/sidebar.css`:

- `ThreadSessionRow` renders every thread row (folder, time section, pinned, archived, nested). A row with children switches its grid to `18px minmax(0,1fr) auto` and puts `.session-row__tree-toggle` in the new first column, which shifts the status dot and title right by about 20px.
- The status indicator is absolutely positioned inside `.session-row__select`, which has `padding-left: 18px`.
- `StageTitle` renders `.session-row__stage` in front of `.session-row__title` inside `.session-row__title-line`, so the title moves by the badge width.
- Children render in `.session-tree__children` with `margin-left: 28px; padding-left: 5px; border-left`, measured from the row's left edge, not from the parent's title.
- Folder rows put their chevron or folder icon absolutely at the left and the name after `padding-left: 23px`. `.pinned-thread-group__head`, `.archived-thread-group` (`padding-left: 24px`, pill-shaped toggle) and `.recency-thread-group__head` each use their own offsets.
- `.thread-history-toggle` ("Show more") uses `padding-left: 26px`.

The in-flight `fix-stage-badge-contrast` change edits only the color and border of `.session-row__stage`, and its test finds the badge by `.session-row__stage--design`.

## Goals / Non-Goals

**Goals:**

- Fixed columns per level, as defined in the spec, holding for workspace grouping, time grouping, pinned and archived rows.
- One row structure for every thread row, so the columns hold by construction rather than by per-section offsets.

**Non-Goals:**

- No change to grouping, nesting rules, collapse state, drag-and-drop, row subtitle text, or badge colors.
- No change to the drawer (narrow-window) layout beyond what follows from the shared row styles.

## Decisions

1. **Reserved slots in every thread row.** Each row draws, left to right: a disclosure slot (about 16px), a status slot (about 12px plus a gap), then the title. The disclosure slot is always present and simply empty on rows without children, so the expand chevron no longer adds a grid column. Alternative considered: keep the extra column only on parents and pad leaves to match. Rejected, because it keeps two layouts that must be kept equal by hand.

2. **Depth drives indentation through one CSS variable.** A row's indent is `base + depth * step`, with `step` about 16px, set through a custom property (for example `--thread-depth`) on the row or its nested group. Nested groups stop adding their own `margin-left` and `padding-left`, and the guide line is drawn at a position derived from the same variable so it sits under the parent's disclosure or status slot. Alternative considered: keep the nested container's margin and tune it. Rejected, because the parent's title position depends on the slots, and a separate margin drifts whenever a slot width changes.

3. **One header column.** Folder rows, the Pinned header, the Archived toggle and time-section headers use the same left padding and icon width, so their icons and labels start in the same columns. The Archived toggle drops its extra `padding-left: 24px` indent and its pill offset. Its hover background may stay, but it starts at the header column. Top-level thread titles start one step right of the header label column (at least 12px, as the spec requires).

4. **Stage badge leaves the title line.** `StageTitle` stops rendering the badge before the title. The row renders the badge as its own grid item between the title body and the trailing time area, so the title truncates before it, and the hover action cluster (absolutely positioned over the trailing area) does not cover it. The class names `.session-row__stage` and `.session-row__stage--<stage>`, and its `aria-label` and `title`, stay the same, so the contrast change and its test keep working.

5. **"Show more" uses the title column.** Its left padding equals the top-level title start (row padding + disclosure slot + status slot). It is rendered after the whole list it expands, so it is never inside a nested group.

6. **Test seeds state, then measures geometry.** The new `apps/desktop/tests/core/sidebar-hierarchy.spec.ts` seeds sessions with `seedNamedTextSessionFixture`, nests them by writing `orchestrationChildren` to `ui-state.json` (as `thread-hierarchy-archive.spec.ts` does), sets the grouping through `threadGrouping` in `ui-state.json` or the Customize Sidebar menu, pins and archives through the row buttons, and measures text starts with `Range.getClientRects()` on the label or title text node (element boxes include padding). A spike against the current build confirmed this setup works and reproduces the reported offsets.

7. **Worker title color is `--muted`.** Measured with `themeTokensFor` and `contrastRatio` for every preset against `--sidebar`: `--muted` is 4.51:1 to 6.97:1, and `--text-strong` divided by `--muted` is at least 1.48 (catppuccin light). `--muted-soft`, used for subtitles, drops to 4.01:1 in light presets, so it is not used. `--muted-strong` is only 1.18 times fainter than titles in catppuccin light, too close to read as a level. The selected child row overrides back to the normal title color. Status indicators are not recolored.

8. **Collapsed is the default; the sidebar tracks expanded parents.** `Sidebar` replaces its `collapsedThreads` set with an `expandedThreads` set that starts empty and is not persisted, so every parent starts collapsed on each launch. Toggling adds or removes the key. The existing reveal-on-select and reveal-on-rename effect adds the ancestors to the expanded set instead of removing them from the collapsed set. `flattenThreadTrees` and `visibleThreadShortcutOrder` take the expanded set, so hidden workers get no Cmd-number slot. Selecting a parent does not expand it. Alternative considered: persist the expanded set across restarts. Rejected for now, because the point is that each session starts focused on main threads.

9. **Worker summary on a collapsed parent.** A collapsed parent row renders a small summary item between the title and the stage badge: a count of direct children and, when any hidden descendant has status `running`, a running spinner using the same style as the status slot. Its `aria-label` is `"<n> worker threads"` or `"<n> worker threads, <m> running"`, with `m` counting running descendants. It lives in the row's grid like the badge, so it never covers the title. The parent's own status slot keeps showing only the parent's own state. Tests start a child's run with `emitRunningEvent` and end it with `emitCompletedEvent` from `tests/helpers/notification-events.ts`.

## Risks / Trade-offs

- [More indentation leaves less room for titles in a narrow sidebar] -> Titles already truncate with an ellipsis. Keep the step near the 12px lower bound if the minimum sidebar width truncates too aggressively.
- [Existing tests may locate the badge or tree toggle by structure] -> Run the existing sidebar core specs listed in tasks.md and fix any selector that depended on the old placement, without weakening what it asserts.
- [Users used to seeing workers listed have to expand parents] -> The worker summary shows count and running state, and selecting a worker from anywhere reveals it.
- [The contrast change lands first or after this one] -> Both keep `.session-row__stage`. Whichever merges second merges its base branch in, and the contrast test is run again then.
