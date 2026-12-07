# Proposal

## Why

The model mark on child thread rows (added in commit `5c26bea3`) looks wrong to the user for two reasons:

1. It sits visibly higher than the title text. Measured on the running Electron UI: the title line uses `align-items: baseline`, so the bottom of the 12px icon box lands exactly on the text baseline and the icon's center sits 1.4px above the center of the text's capital letters (and 2.6px above the center of its lowercase letters).
2. It is a hand-drawn approximation (a 12-point star and a nested hexagon) instead of the real Claude and OpenAI logos.

Child rows on any other provider also show nothing, so a row without a mark could mean "no model" or "a model we do not recognise".

## What Changes

- Center the mark vertically on the title text instead of sitting it on the baseline.
- Replace the hand-drawn glyphs with the real logos, vendored as static SVG path data with a source and license note: the Claude spark in its brand terracotta `#D97757`, and the OpenAI blossom in a theme-following color (dark on light theme, light on dark theme).
- Add a generic model icon in the muted sidebar icon color for child rows whose provider is anything other than the four known ids, including child rows whose session has not recorded a provider yet.
- Keep placement (child rows only, right after the title), size (12px) and the provider mapping for the logos (`anthropic`, `claude-bridge` -> Claude; `openai`, `openai-codex` -> OpenAI).

Out of scope: mapping by model family across hosts (for example Claude models served through OpenRouter). That is backlog task TASK-212.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-model-mark`: the provider mapping gains a generic fallback instead of "no mark"; the marks become the real logos with defined colors; the mark is vertically centered on the title text.

## Impact

- `apps/desktop/src/features/threads/model-mark.ts`: `ModelMark` gains `"generic"`, `modelMark` never returns `undefined`, new label "Model".
- New `apps/desktop/src/features/threads/model-mark-logos.ts`: vendored path data and source/license note.
- `apps/desktop/src/features/threads/sidebar.tsx`: `ModelMarkGlyph` draws the vendored logos and the generic glyph.
- `apps/desktop/src/styles/sidebar.css`: title line alignment and per-mark colors.
- Tests: `apps/desktop/tests/unit/model-mark.spec.ts` and `apps/desktop/tests/core/sidebar-model-mark.spec.ts`.
- No new dependencies and no runtime network access.
