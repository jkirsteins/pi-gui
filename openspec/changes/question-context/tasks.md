# Tasks

## 1. The ask_user tool

- [x] 1.1 Add the required `context` parameter to `ask_user`, with guidance in its description, and send it after the question in the select title. Verify with `pnpm --dir plugins/lifecycle test`
- [x] 1.2 Refuse a missing or empty context in `askError`, and rename its test to "a question needs text, context and two to four distinct options". Verify with `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a question needs text, context and two to four distinct options"`
- [x] 1.3 Move building the title (question folded to one line, a blank line, then the trimmed context) into a function in `plugins/lifecycle/src/ask.ts` and use it in the tool. Add the test "the question is one line and the context follows it". Verify with `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the question is one line and the context follows it"`
- [x] 1.4 Replace the "explain in the thread first" line in `plugins/lifecycle/prompts/ask.md` with what the `context` must say
- [x] 1.5 Add the test "the ask guidance says what a question's context must explain" to `plugins/lifecycle/test/prompts.test.ts`. It checks that `ask.md` covers simplified technical English, impact, cost and risk, comparing the options, and explaining unseen tasks. Verify with `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the ask guidance says what a question's context must explain"`

## 2. The question card

- [x] 2.1 Add `splitQuestionTitle` to `apps/desktop/contracts/question-dialogs.ts` with its unit test. Verify with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts`
- [x] 2.2 Draw the heading and the context as markdown in `QuestionCard`, raise the body cap to `min(45vh, 480px)` and shrink markdown headings in it. Verify with `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`
- [x] 2.3 Recheck that long questions keep their buttons on screen. Verify with `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts`

## 3. Notifications

- [x] 3.1 Use only the heading of a question's title as its notification body in `notification-manager.ts`
- [x] 3.2 Add the test "a question's notification shows only the question" to `apps/desktop/tests/core/notifications.spec.ts`. A thread the user is not viewing asks a select question with a context; the notification log has the question and none of the context. Verify with `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/notifications.spec.ts -g "a question's notification shows only the question"`

## 4. Integration

- [x] 4.1 Run `openspec validate question-context --strict`, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm lint`; all pass

## Workflow follow-up

- Archive the change, which syncs `user-questions`, then run `node plugins/lifecycle/bin/check-specs.mjs` and confirm every `user-questions` scenario passes.
