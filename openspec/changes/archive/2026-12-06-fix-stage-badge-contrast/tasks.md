# Tasks

## 1. Tests first

- [x] 1.1 Add `apps/desktop/tests/unit/sidebar-stage-badge.spec.ts`: collects every `var(--name)` inside `.session-row__stage` rules of `sidebar.css` and fails for any name not produced by `themeTokensFor` (all presets, both variants) and not declared in a stylesheet under `apps/desktop/src/styles/`. Verify it fails on the current CSS naming `--text-muted` and `--border-subtle`.
- [x] 1.2 Add `apps/desktop/tests/core/sidebar-stage-badge.spec.ts` with tests "stage badge text is legible in light mode" and "stage badge text is legible in dark mode": seed two sessions (one titled "[Design] Default to worktree"), and for every preset check the badge text contrast >= 4.5:1 against the composited opaque background, with the badge row selected and unselected. Add script `test:core:sidebar-stage-badge` to `apps/desktop/package.json` following the existing `test:core:*` pattern. Verify the light-mode test fails on the current CSS.

## 2. Fix

- [x] 2.1 In `.session-row__stage` use `color: var(--muted)` and `border: 1px solid var(--line)` with no fallbacks. Verify with both commands from the spec scenarios.

## 3. Checks

- [x] 3.1 Run `pnpm check` and confirm it passes.
