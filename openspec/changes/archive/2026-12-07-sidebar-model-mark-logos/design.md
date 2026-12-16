# Design

## Context

Child thread rows show a 12px model mark after the title (`ModelMarkGlyph` in `apps/desktop/src/features/threads/sidebar.tsx`, styles in `apps/desktop/src/styles/sidebar.css`). The user found it misaligned and not recognisable. Decisions from the discussion: keep the four provider ids, use the real Claude and OpenAI logos, add a generic fallback icon, keep placement and size. Mapping by model family across hosts is TASK-212 and out of scope.

## Spikes

All spikes ran in a throwaway copy of this worktree (`git archive HEAD` into `/tmp/mm-spike`, `pnpm install`, `pnpm build`) with a temporary Electron spec that reuses the fixture of `apps/desktop/tests/core/sidebar-model-mark.spec.ts`. Nothing in the worktree was touched.

### 1. Root cause of the misalignment (confirmed)

Measured on the real Electron sidebar, Claude child row, macOS, title font 13px system UI, device pixel ratio 2:

| Measure                                      | `align-items: baseline` (today) | `align-items: center` |
| -------------------------------------------- | ------------------------------- | --------------------- |
| Title text baseline                          | 351                             | 351                   |
| Mark box top / bottom                        | 339 / 351                       | 340 / 352             |
| Mark path center                             | 345.0                           | 346.0                 |
| Text center (baseline - cap height 9.16 / 2) | 346.42                          | 346.42                |
| Offset                                       | 1.42px too high                 | 0.42px                |
| Text x-height center (baseline - 6.84 / 2)   | 347.58                          | 347.58                |

The mark box bottom equals the baseline exactly, so the cause is `.session-row__title-line { align-items: baseline }`: a flex item without text gets its bottom margin edge as its baseline, so the whole 12px icon sits on the baseline and rises above the letters. Its top (339) is 2.8px above the capital letters' top (341.8). Comparing box centers instead (title box center 346 vs mark box center 345) shows only a 1px difference, which is why the acceptance check measures against the text's ink (baseline and cap height), not its line box. Screenshots before and after confirmed the centered version reads as level with the text.

Fix: `align-items: center` on `.session-row__title-line`. The title line only holds the title and the mark, so rows without a mark are unchanged.

### 2. Logo sources

- `simple-icons` 16.40.0 (CC0) has `claude.svg` but no longer ships an OpenAI icon.
- `@lobehub/icons-static-svg` 1.107.0 (MIT, repository `github.com/lobehub/lobe-icons`) ships both: `icons/claude-color.svg` (the Claude spark, already filled `#D97757`, viewBox `0 0 24 24`) and `icons/openai.svg` (the OpenAI blossom, `fill="currentColor"`, `fill-rule="evenodd"`, viewBox `0 0 24 24`).

Decision: take both from `@lobehub/icons-static-svg` 1.107.0, so there is one source and one license note. SHA-256 of the `d` attributes: Claude `7c9c195500ec3caed3a183d8f8758a2252955ee76af691b3fc5c20b3cd8caa58` (1499 chars), OpenAI `417519aa39cd4e2360a6c20e5ba802c1e3ee6a38eb8220b02ae8523e1897b21f` (1485 chars). The unit test pins these hashes so the paths cannot drift from upstream.

Rendered at 12px in the real sidebar in light and dark themes (injected into the child rows, centered alignment): the Claude spark reads clearly as the Claude logo in terracotta, the OpenAI blossom reads clearly as the OpenAI logo, both fill the 12px box and their path bounding boxes are centered in it.

### 3. Generic fallback glyph

`ModelIcon` in `apps/desktop/src/ui/icons.tsx` (an isometric cube, stroked, viewBox `0 0 20 20`) renders at 12px as a recognisable small cube but with ink only about 9.5px tall, so it looks smaller than the logos. Decision: reuse its two paths with the tighter viewBox `2.5 2.5 15 15` (keeps the 1.4px stroke inside the box) so its ink matches the logos' size. Its path bounding box stays centered, so the alignment check applies unchanged.

### 4. Colors

Measured in the spike with the planned CSS:

| Mark                                | Light theme                        | Dark theme                            |
| ----------------------------------- | ---------------------------------- | ------------------------------------- |
| Claude, fill `#D97757`              | `rgb(217, 119, 87)`                | `rgb(217, 119, 87)`                   |
| OpenAI, `color: var(--text-strong)` | `rgb(40, 40, 37)`, luminance 0.021 | `rgb(238, 238, 234)`, luminance 0.853 |
| Generic, `color: var(--muted-soft)` | `rgb(120, 120, 118)`               | `rgb(150, 150, 147)`                  |

The spec thresholds (OpenAI luminance below 0.2 on light, above 0.6 on dark) hold with wide margins. Theme switching in tests uses `window.piApp.setThemeMode("light" | "dark")` and the `dark` class on `<html>`, as in `apps/desktop/tests/core/review-ux.spec.ts`.

## Decisions

- **Unknown or undefined provider -> generic mark.** The provider comes from `thread.session.config?.provider ?? thread.session.modelProvider`; `modelProvider` is the provider of the last `model_change` in the session file (`lastModelProvider` in `packages/pi-sdk-driver/src/session-supervisor.ts`) and is `undefined` when the session never recorded one. A child row is always a model-driven thread, so it gets the generic mark labelled "Model" until a provider is known; when the provider later becomes `anthropic`, `claude-bridge`, `openai` or `openai-codex`, the existing "follows a model change" path swaps in the logo. `modelMark` therefore always returns a mark and the `mark ? ... : null` guard is only about child versus top-level rows.
- **Vendoring.** New `apps/desktop/src/features/threads/model-mark-logos.ts` exports `CLAUDE_LOGO_PATH` and `OPENAI_LOGO_PATH` as plain strings, with a short comment naming the package, version, file names and the MIT license with the copyright line from the lobe-icons repository's `LICENSE` file (the npm package itself ships no LICENSE file, only `"license": "MIT"` in `package.json`). A plain `.ts` module lets the unit test import and hash the strings without React. No asset files, no network.
- **Rendering.** `ModelMarkGlyph` renders `<svg viewBox="0 0 24 24">` with one `<path>` per logo: Claude with `fill="#D97757"`, OpenAI with `fill="currentColor" fill-rule="evenodd"`; the generic mark renders the two `ModelIcon` paths with `stroke="currentColor"`. Colors for OpenAI and generic come from CSS on `.session-row__model-mark[data-model-mark="..."]` (`--text-strong` and `--muted-soft`). `data-model-mark` values become `claude`, `openai`, `generic`.
- **Size and placement** stay 12x12 with the 6px left margin, directly after the title, child rows only.

## Risks

- The alignment check has 0.58px of margin after the fix and fails today by 0.42px over the limit. Text metrics come from the font actually used, so a different system font on Linux CI changes both sides of the comparison; if CI fonts make it flaky, the check is still about the ink, not the box, and the fix is CSS centering, not a pixel nudge.
- Trademark: the logos identify the vendor's model in the user's own tool, which is the purpose lobe-icons exists for. No change in meaning from the existing approximations.
