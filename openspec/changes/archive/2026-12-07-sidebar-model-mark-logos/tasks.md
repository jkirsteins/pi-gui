# Tasks

## 1. Mapping and vendored logos

- [x] 1.1 Rewrite the test in `apps/desktop/tests/unit/model-mark.spec.ts` as "providers map to the Claude mark, the OpenAI mark or the generic mark" (adds `openrouter`, expects `generic` for `kimi-coding`, `openrouter` and `undefined`) and add "vendored logo paths are the upstream logos" (SHA-256 of `CLAUDE_LOGO_PATH` and `OPENAI_LOGO_PATH` against the hashes in the spec); see both fail
- [x] 1.2 Add `apps/desktop/src/features/threads/model-mark-logos.ts` with the two path strings copied unchanged from `@lobehub/icons-static-svg` 1.107.0 (`icons/claude-color.svg`, `icons/openai.svg`) and a one-line source and MIT notice; extend `ModelMark` in `model-mark.ts` with `"generic"`, make `modelMark` return `"generic"` for any other or undefined provider, and add the label "Model"; verify both unit tests pass

## 2. Sidebar rendering

- [x] 2.1 Extend `apps/desktop/tests/core/sidebar-model-mark.spec.ts`: launch fixture with the six children of "Marks at launch" (update "child threads show the mark of their saved model at launch"), and add "child rows draw the vendored logos", "mark colors follow the brand and the theme" (switch with `window.piApp.setThemeMode`) and "the mark is vertically centered on the title" (ink measurement as worded in the spec); see the new ones fail
- [x] 2.2 Rewrite `ModelMarkGlyph` in `apps/desktop/src/features/threads/sidebar.tsx` to draw the vendored logos and the generic cube (the `ModelIcon` paths with viewBox `2.5 2.5 15 15`), remove the old star and hexagon; in `apps/desktop/src/styles/sidebar.css` set `.session-row__title-line { align-items: center }` and per-mark colors (`openai` -> `var(--text-strong)`, `generic` -> `var(--muted-soft)`); verify the whole `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark` passes, including "a child thread's mark follows a model change"

## 3. Integration

- [x] 3.1 Run `openspec validate sidebar-model-mark-logos --strict` and the baseline checks in `docs/ci-baseline.md`, and verify they pass
- [x] 3.2 Verify on the real Electron surface with the verify-pi-gui skill: open a parent with Claude, OpenAI and other-provider children in light and dark theme, and capture a screenshot showing the three marks level with the titles
