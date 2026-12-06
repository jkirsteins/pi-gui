# Proposal

## Why

In the thread sidebar every lifecycle stage is a text pill ("Design", "Review", "Monitor") except Done, which is a small solid green circle with a check icon. It looks inconsistent next to the other pills (backlog TASK-108).

## What Changes

- The Done stage badge becomes a text pill reading "Done", with the same shape, size, padding and font as the other stage pills.
- The Done pill is green: its border is the theme's success color and its text is the success color darkened toward the strongest text color (40% success, 60% strongest text) so it stays legible. No fill.
- The Done badge is no longer exempt from the stage badge contrast rule: its text must reach 4.5:1 in every theme preset, light and dark, selected or not.
- The check icon in the Done badge and its dedicated circle styling are removed.
- Other stage badges are unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-stage-badge`: the legibility requirement now covers the Done badge too, and a new requirement defines the Done badge as a green "Done" pill.

## Impact

- `apps/desktop/src/features/threads/sidebar.tsx` (`StageBadge`)
- `apps/desktop/src/styles/sidebar.css` (`.session-row__stage--done` rules)
- `apps/desktop/tests/core/sidebar-stage-badge.spec.ts` (extended)
