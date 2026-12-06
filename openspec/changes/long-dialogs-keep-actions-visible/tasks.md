## 1. Test first

- [ ] 1.1 Write `apps/desktop/tests/core/long-dialogs.spec.ts` with the four scenarios from `specs/user-questions/spec.md`, each resizing the window to 1000x600; confirm the choice and both text-prompt tests fail on the current code and the confirmation test passes (run with `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts`)

## 2. Choice card

- [ ] 2.1 Render select options in their own capped, scrolling list above the actions row; Dismiss and the reply hint stay in the actions row. Verify with the "a choice with many options keeps Dismiss and the message box on screen" test

## 3. Text prompt modal

- [ ] 3.1 Cap `.extension-dialog` to the window and scroll its content while the actions stay pinned. Verify with the "a text prompt with a very long title keeps its buttons on screen" and "an editor prompt with a very long title and value keeps its buttons on screen" tests

## 4. No regressions

- [ ] 4.1 Rerun `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts`; both pass
- [ ] 4.2 Run `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm lint`; both pass
