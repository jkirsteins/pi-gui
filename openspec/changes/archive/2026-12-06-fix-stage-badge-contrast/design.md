# Design

## Context

`.session-row__stage` in `apps/desktop/src/styles/sidebar.css` sets `color: var(--text-muted, rgba(255,255,255,0.6))` and `border: 1px solid var(--border-subtle, rgba(255,255,255,0.14))`. Neither variable exists anywhere in the repo; theme colors are written as CSS variables by the theme engine in `apps/desktop/contracts/theme.ts` (`deriveThemeTokens`). Other sidebar text uses `--muted`, `--muted-strong` and `--line`.

## Goals / Non-Goals

**Goals:**

- Badge text and border follow the theme in every preset and variant.

**Non-Goals:**

- Changing the Done badge (green check), badge size, layout or wording.
- Transparency mode legibility.

## Decisions

- **Text color `var(--muted)`.** Spike (node script over `themePresets` x light/dark using `themeTokensFor` and `contrastRatio` from `contracts/theme.ts`): `--muted` has at least 4.51:1 contrast against both `--sidebar` (unselected row) and `--surface` (selected row) in every preset and variant. The theme engine already guarantees `--muted` >= 4.5:1 against the sidebar. `--muted-strong` would also pass but competes with the title.
- **Border color `var(--line)`.** The same token the sidebar uses for its own dividers.
- **No fallbacks** in the `var()` calls: the tokens always exist, and a fallback would hide a future rename.
- **Two tests.** A core Electron test measures what the user sees (computed colors on the real surface, compositing any translucent backgrounds such as the hover overlay down to an opaque color). A unit test guards the root cause class cheaply (undefined variables in the badge rules) so it fails in `pnpm check` without launching Electron.

## Risks / Trade-offs

- [Hover background is translucent] -> The core test composites the row and sidebar backgrounds behind the badge before computing contrast, and moves the mouse away from the row so hover does not apply unexpectedly.
- [Looping all presets is slow] -> One app launch; switch presets through Settings > Appearance as `settings-appearance.spec.ts` already does.
