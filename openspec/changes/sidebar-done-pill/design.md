# Design

## Context

`StageBadge` in `apps/desktop/src/features/threads/sidebar.tsx` renders the stage name as text, except for Done, which renders `<CheckIcon />`. `.session-row__stage--done` in `apps/desktop/src/styles/sidebar.css` overrides the base pill into a 16x16 solid `--success` circle with dark text. The base pill uses `--line-strong` for the border and `--muted-strong` for text. The existing core test `apps/desktop/tests/core/sidebar-stage-badge.spec.ts` checks the Design badge's text contrast across every preset.

## Goals / Non-Goals

**Goals:**

- Done uses the base pill unchanged, overriding only border and text color.
- Done text meets 4.5:1 in every preset, light and dark, selected or not.

**Non-Goals:**

- Changing any other stage's look, or the stage parsing in `stage-title.ts`.
- Transparency mode.

## Decisions

- **Label "Done"** (user decision). The badge text is the stage name, so `StageBadge` can render `stage` for every stage and drop the special case and the `CheckIcon` use there. `aria-label`/`title` stay `Stage: Done`.
- **Colors**: `border-color: var(--success)` and `color: color-mix(in srgb, var(--success) 40%, var(--text-strong))`, no background (user decision). Measured with `themeTokensFor` + `contrastRatio` over all 8 presets x light/dark against both `--sidebar` (unselected row) and `--surface` (selected row): lowest ratio 4.80 (Catppuccin light).
  - Rejected: plain `--success` text, lowest 2.86 (fails in 4 light presets).
  - Rejected: `--success-ink` text, lowest 4.06 (Catppuccin light).
  - Rejected: any faint green fill; a 14% tint drops the 60% mix to 4.18.
- **Remove** the width/height/padding/background/`color: #0b0d10` overrides and the `.session-row__stage--done svg` rule; the Done variant only sets the two colors.
- **Tests** extend `sidebar-stage-badge.spec.ts`: seed a third session titled "[Done] Ship the pill"; the two legibility tests sample both the Design and the Done badge; new tests compare Done's box metrics with Design's, and compare computed colors against `themeTokensFor(preset, variant)` (using `mix` from `contracts/theme` for the expected text color) with a per-channel tolerance of 2.

## Risks / Trade-offs

- [In light themes the green reads muted/dark rather than bright] -> required to keep the 4.5:1 rule; the green border carries the color.
- [A future preset with a low-contrast success color could fail] -> the legibility tests loop over every preset and would catch it.
