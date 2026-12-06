# Proposal

## Why

The stage badge in front of a lead thread's title in the sidebar (for example "Design") is nearly invisible on light themes. It reads as an empty gap between the activity indicator and the title. Its text and border use CSS variables (`--text-muted`, `--border-subtle`) that the theme never defines, so the hardcoded white fallbacks always apply.

## What Changes

- The stage badge's text and border colors come from the active theme's tokens, so the badge is readable in every preset, light and dark.
- A guard test fails if the badge styling references a CSS variable that the theme does not define.

## Capabilities

### New Capabilities

- `sidebar-stage-badge`: how a lead thread's lifecycle stage is shown in front of its title in the sidebar, including its legibility across themes.

### Modified Capabilities

## Impact

- `apps/desktop/src/styles/sidebar.css` (`.session-row__stage` rules only).
- New tests: `apps/desktop/tests/unit/sidebar-stage-badge.spec.ts`, `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`.
- New script `test:core:sidebar-stage-badge` in `apps/desktop/package.json`.
