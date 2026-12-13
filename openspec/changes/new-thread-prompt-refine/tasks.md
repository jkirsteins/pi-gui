# Tasks

## 1. Driver: refiner and guidance

- [ ] 1.1 Write `packages/pi-sdk-driver/test/prompt-refiner.test.mts` first, with the three tests named in `specs/new-thread-prompt-refine/spec.md` ("a refine request goes to the cheap model with the guidance from prompt-refine-prompt", "a fenced answer gives the refined prompt and the first 3 questions", "an unusable answer is a failure"). Use the stub server and temp agent dir pattern of `packages/pi-sdk-driver/test/workspace-icon-picker.test.mts` (design.md decision 8). Confirm they fail before the refiner exists.
- [ ] 1.2 Create `packages/pi-sdk-driver/src/prompt-refine-prompt.ts` with the exact text of design.md decision 3.
- [ ] 1.3 Create `packages/pi-sdk-driver/src/prompt-refiner.ts` as in design.md decisions 1 and 2, and export `refinePrompt`, `PromptRefineQuestion` and `PromptRefineResult` from `packages/pi-sdk-driver/src/index.ts`. Verify the three driver scenario checks pass and `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && pnpm --dir packages/pi-sdk-driver test` stays green. Commit this with the `openspec/changes/new-thread-prompt-refine/` folder, then push and open the draft pull request against `jk`.

## 2. Main process and preload

- [ ] 2.1 Add `apps/desktop/contracts/prompt-refine.ts`, the `refinePrompt` channel and `PiDesktopApi` method in `apps/desktop/contracts/ipc.ts`, the preload method in `apps/desktop/electron/preload.ts`, the IPC handler and `DesktopIpcCapabilities.refinePrompt` in `apps/desktop/electron/ipc/register-desktop-ipc.ts`, the store method in `apps/desktop/electron/application/app-store.ts`, and the wiring in `apps/desktop/electron/main.ts`, all as in design.md decision 4. Verify `pnpm --dir apps/desktop typecheck` (or the package's type check script) passes and `pnpm build:shared && node --test scripts/check-action-helper.test.mjs` stays green.

## 3. Renderer

- [ ] 3.1 Write `apps/desktop/tests/core/prompt-refine.spec.ts` first, with the four tests named in the spec ("the refine button is disabled for an empty draft and busy while the model runs", "refine replaces the draft and undo brings the original back", "the user picks, types and dismisses answers on question cards", "a refine that cannot run keeps the draft and says why"), using the setup in design.md decision 8.
- [ ] 3.2 Add the optional `onAnswerText` prop and its CSS to `QuestionCard` as in design.md decision 7. Check `apps/desktop/tests/core/question-cards.spec.ts` and `apps/desktop/tests/core/question-card-reply.spec.ts` still pass.
- [ ] 3.3 Add `newThreadRefineKey`, the `use-prompt-refine.ts` hook, its use in `useNewThreadController` (including `reset()` in `resetSurface` and after a successful `startThread`), and the buttons and card in `new-thread-view.tsx`, as in design.md decisions 5 and 6. Verify the four desktop scenario checks pass, one by one, committing and pushing after each one that passes. Also check `apps/desktop/tests/core/new-thread-composer.spec.ts` and `apps/desktop/tests/core/new-thread-start.spec.ts` still pass.

## 4. Integration

- [ ] 4.1 Run every "Verified by" command in `specs/new-thread-prompt-refine/spec.md` plus `pnpm check` from the repository root (see `docs/ci-baseline.md`), and confirm all pass. Push.
