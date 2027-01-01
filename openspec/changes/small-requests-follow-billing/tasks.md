## 0. Start

- [ ] 0.1 Wait until PR #327 (TASK-470.7) is merged into `jk`. Check with `gh pr view 327 --json state`. Do not start the build before, and do not merge its branch into this one.
- [ ] 0.2 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once. Read `design.md`. Open a draft pull request with `--base jk` at the first push.

## 1. Driver (Decisions 1 to 3)

- [ ] 1.1 Write `packages/pi-sdk-driver/test/small-request-billing.test.mts` with the two driver scenarios of `specs/thread-billing/spec.md`, against a local fake server that records path, credential and model. Decompress zstd bodies (`node:zlib`). See both fail.
- [ ] 1.2 Implement Decisions 1, 2 and 3. See both pass.
- [ ] 1.3 In `thread-title-generator.test.mts`, move the three fallback tests that use `claude-bridge` or `openai` ("an unknown selected model falls back to the first fallback model with credentials", "fallback skips models without credentials", "a selected model without credentials falls back") to the models named in `specs/thread-auto-title/spec.md`. Run all driver tests. No other driver test may need a change.

## 2. Desktop (Decisions 4 and 5)

- [ ] 2.1 In `apps/desktop/tests/unit/thread-activity.spec.ts`, write `a thread stopped for its billing requests no summary`. See it fail, implement Decision 5, see it pass.
- [ ] 2.2 Write `apps/desktop/tests/core/small-request-billing.spec.ts` with the scenario "The app sends every small request with the picked billing". Use `setupBillingApp`, with an option that does not defer titles. Tell the four requests apart by their system prompt. See it fail.
- [ ] 2.3 Implement Decision 4. See it pass.

## 3. Existing tests

- [ ] 3.1 In `default-billing.spec.ts`, remove the model filter in `expectApiKeyRequests`, so that the test checks the credential of every request.
- [ ] 3.2 `auto-title-fallback.spec.ts`, `billing-stop.spec.ts` and `model-picker-billing.spec.ts` count requests, and the activity summary makes one more. Call `setThreadActivitySummary(harness, null)` after launch: in `setupFakeAnthropic` (`tests/helpers/fake-anthropic.ts`), next to `setDeferredThreadTitleMode`, and in the first test of `auto-title-fallback.spec.ts`. Do not loosen the counts. The new app test must not use this stub.

## 4. Finish

- [ ] 4.1 Run every check in `## Scenario checks`, the core specs `prompt-refine`, `auto-title-fallback`, `thread-activity-line`, `default-billing`, `model-picker-billing` and `billing-stop`, and the baseline checks in `docs/ci-baseline.md`.
- [ ] 4.2 Review the diff for unused code. Commit and push.

## Scenario checks

### thread-billing

#### Small requests use the credential of the billing pick

- Each small request uses the credential of its pick: `pnpm build:shared && node --test --test-name-pattern "each small request uses the credential of its pick" packages/pi-sdk-driver/test/small-request-billing.test.mts`
- Without the credential of its pick a small request sends nothing: `pnpm build:shared && node --test --test-name-pattern "without the credential of its pick a small request sends nothing" packages/pi-sdk-driver/test/small-request-billing.test.mts`

#### Each small request takes the pick the user sees

- The app sends every small request with the picked billing: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/small-request-billing.spec.ts -g "the app sends every small request with the picked billing"`

### thread-auto-title

#### A fallback model writes the title when the thread's model is not usable

- An extension-provider model falls back to the first fallback model: `pnpm build:shared && node --test --test-name-pattern "an unknown selected model falls back to the first fallback model with credentials" packages/pi-sdk-driver/test/thread-title-generator.test.mts`
- Fallback models without credentials are skipped: `pnpm build:shared && node --test --test-name-pattern "fallback skips models without credentials" packages/pi-sdk-driver/test/thread-title-generator.test.mts`
- A known selected model without credentials falls back: `pnpm build:shared && node --test --test-name-pattern "a selected model without credentials falls back" packages/pi-sdk-driver/test/thread-title-generator.test.mts`

### new-thread-prompt-refine

#### A cheap model refines the draft with guidance from one versioned file

- A refine request goes to the cheap model with the guidance from the prompt file: `pnpm build:shared && node --test --test-name-pattern "a refine request goes to the cheap model with the guidance from prompt-refine-prompt" packages/pi-sdk-driver/test/prompt-refiner.test.mts`

#### A refine that cannot run leaves the draft unchanged and says why

- A refine that cannot run keeps the draft and says why: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/prompt-refine.spec.ts -g "a refine that cannot run keeps the draft and says why"`

### thread-activity-line

#### A thread stopped for its billing asks for no summary

- A thread stopped for its billing requests no summary: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "a thread stopped for its billing requests no summary"`

#### The summarizer uses only the small fallback models

- The summary goes to a fallback model with the recent output: `pnpm build:shared && node --test --test-name-pattern "the summary goes to a fallback model with the recent output" packages/pi-sdk-driver/test/thread-activity-summarizer.test.mts`
