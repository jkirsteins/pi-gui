# Tasks

## 1. Guidance file

- [x] 1.1 Create `packages/pi-sdk-driver/src/thread-title-prompt.ts` exporting `THREAD_TITLE_SYSTEM_PROMPT` and `THREAD_TITLE_INSTRUCTION` (text moved unchanged from the generator), and make `thread-title-generator.ts` use them with no prompt text left inline; verify with the scenario check "the title request uses the guidance from thread-title-prompt" in `packages/pi-sdk-driver/test/thread-title-generator.test.mts`.

## 2. Title model selection in the driver

- [x] 2.1 Write `packages/pi-sdk-driver/test/thread-title-generator.test.mts` first: temp agent dir, `models.json` routing built-in providers to local OpenAI-compatible servers (see design.md decision 7), one test per scenario name in the spec; confirm the selection tests fail against the current generator.
- [x] 2.2 Implement selection in `thread-title-generator.ts`: selected model if known and `modelRuntime.checkAuth(provider)` reports credentials, else the first usable entry of the fixed fallback list, else return null with one `console.warn` containing "no usable title model" and the selected `<provider>/<modelId>` (or "none"); fallback runs with thinking `off`. Verify all five driver scenario checks pass and `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && pnpm --dir packages/pi-sdk-driver test` stays green.

- [ ] 2.3 Review fix: replace the `getAuth(...).auth.apiKey` usability check (and any later API-key-only check that would reject the same model) with `modelRuntime.checkAuth(provider)`; add the test "a selected model with environment credentials is used without fallback" and confirm it fails before the fix and passes after, with all other driver checks still green.

## 3. Desktop surface

- [x] 3.1 Add `apps/desktop/tests/core/auto-title-fallback.spec.ts` with the two desktop scenarios (extension provider registered under the test agent dir's `extensions/`, fallback routed via `models.json`, see design.md decision 8); verify both scenario checks pass, and that `apps/desktop/tests/core/new-thread-auto-title.spec.ts` still passes.

## 4. Integration

- [x] 4.1 Run every "Verified by" command in `specs/thread-auto-title/spec.md` plus `pnpm check` from the repo root (see `docs/ci-baseline.md`), and confirm all pass.
