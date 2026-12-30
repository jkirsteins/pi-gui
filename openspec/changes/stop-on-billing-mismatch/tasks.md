## 0. Start

- [x] 0.1 Run `pnpm install` once if the worktree has no `node_modules`. Read `design.md`. Open a draft pull request with `--base jk` at the first push.

## 1. The billing type Extra usage

- [x] 1.1 In `packages/session-driver/src/billing.ts`, set `BillingType = "plan" | "extra_usage" | "api"`. Add `BILLING_LABELS` (`Plan`, `Extra usage`, `API key`) and `MAKER_NAMES` (`anthropic` -> `Anthropic`, `openai` and `openai-codex` -> `OpenAI`). In `types.ts`, `CreateSessionOptions.billing` uses `BillingType`. `missingCredentialMessage` gives an `extra_usage` thread the plan text.
- [x] 1.2 In the driver, treat `extra_usage` as `plan` in `createBillingCredentials` (`stored`) and in `requireBillingCredential`. `readBillingEntry` accepts it. Check the thread title path, so the title request of an `extra_usage` thread uses the plan sign-in. Extend the two existing tests named under "Scenario checks" first.
- [x] 1.3 In `apps/desktop/electron/ipc/request-validation.ts`, `expectOptionalBilling` accepts `extra_usage`.
- [x] 1.4 In `apps/desktop/contracts/model-options.ts`, use the shared `BILLING_LABELS`. In `billedChoices`, add the extra usage lines between the plan lines and the API key lines. They come from `sourceRecords` of `anthropic` or `openai-codex`, only when that provider's plan is ready, never from the bridge. `missingBilling` reads the provider's `plan` readiness for `extra_usage`. `defaultBillingOf`, `pickerModels` and `settingsModelRows` keep their results.
- [x] 1.5 Write the Electron test for the Extra usage pick in `model-picker-billing.spec.ts`. Let `setup` take an optional answer (status, headers, body), so the fake server can answer 200 with an event stream. Use `anthropic-ratelimit-unified-status: rejected`, `anthropic-ratelimit-unified-representative-claim: overage` and `anthropic-ratelimit-unified-overage-status: allowed` for extra usage.

## 2. The stop rules in the driver

- [x] 2.1 Write the first two tests of the new file `packages/pi-sdk-driver/test/billing-stop.test.mts`. Copy the local server pattern of `thread-billing.test.mts`. Set `retry` in `settings.json` to 2 agent retries with `baseDelayMs: 50` and `provider.maxRetries: 2`.
- [x] 2.2 Add `packages/pi-sdk-driver/src/billing-stop.ts` with one pure function, `billingStopMessage(provider, billing, status, headers): string | undefined`. It returns the text of design Decision 6 by the rules of Decision 4, else `undefined`. It uses `classifyBilling`.
- [x] 2.3 In `sessionModelRuntime`, wrap `streamSimple` of the created runtime as design Decision 2 says.
- [x] 2.4 In `createPlanLimitsExtension`, send no `onProviderLimit` report for a reply that stopped the run for a mismatch. A plan limit stop keeps its report. `onResponseBilling` does not change.

## 3. The wait after a stop

- [x] 3.1 Write the third test of `billing-stop.test.mts`.
- [x] 3.2 Save the stop in the billing entry (`stopped`), read it on open, and give it to the desktop as `SessionConfig.billingStop`. Hold the queue, block requests, and clear the stop, as design Decision 3 says. Include the cache warming rule.
- [x] 3.3 In `deliverBackgroundInstruction` (`app-store-composer.ts`) and in the send tool's "queued at once" condition (`app-store-orchestration.ts`), treat a thread with `billingStop` as a paused thread.
- [x] 3.4 Save the queue of a stopped thread, as design Decision 3 says. `ThreadPauseOwner` gets a host callback that tells if a thread has `billingStop`. `queueChanged`, `flush` and `holdsSavedQueue` also accept such a thread. On load, keep the queue of a thread that is in no paused tree until its session opens. If the thread then has no stop, do not show or send that queue. Remove the file when the stop is cleared and the thread is not paused. `processLost` and the move to the composer draft do not change.
- [x] 3.5 Write the Electron test in the new file `apps/desktop/tests/core/billing-stop.spec.ts`. Share the fake server setup of `model-picker-billing.spec.ts` through `apps/desktop/tests/helpers/`.

## 4. Check

- [x] 4.1 Run every command under "Scenario checks", then the baseline checks in `docs/ci-baseline.md`. Commit and push.

## 5. Review fix round 1

See `design.md`, "Review fix round 1". Only `session-supervisor.ts`, `billing-credentials.ts` and `billing-stop.test.mts` change.

- [x] 5.1 Add the six tests named in the design's table and the two tests named under "Correction of finding 2" to `billing-stop.test.mts`. The six and `an extension's turn on another provider follows the thread's billing type` must fail without their fix. `a side request on another provider keeps the thread's billing choice` guards against a stored default, so it passes before the fix.
- [x] 5.2 Save the stop in its own entry `pi-gui-billing-stop`, read from `getEntries()`, and remove `stopped` from `ThreadBilling` and `storeBilling`. `sessionConfigOf` reads the stop apart from the billing type. (Findings 1 and 4)
- [x] 5.3 In the wrapper: throw a set stop before the provider check, in place of the `onPayload` check. Then note the pick count and the type `holder.billing?.billing ?? defaultBilling(model.provider, authPath)`. Pass that type to `billingStopMessage` for every one of the three providers, and remove the condition `billing?.provider === model.provider`. Do not store a billing choice in the wrapper, and add no `ensureChoice` to the holder. Move the body of `ensureBillingChoice` back into `ensureSendBilling`, its only caller, and delete the function. Save a stop only when the pick count is the same. A pick that changes the model or the billing type raises the count. (Findings 1, 2 and 3)
- [x] 5.4 Move the clear and the queue hand-over from `sendAfterPicks` to `sendReadyMessage`, after the archived, command and busy checks. Skip it for messages from threads, notes and extension commands. (Finding 5)
- [x] 5.5 For a mismatch, call `recordProviderLimit` with `undefined` in place of skipping it. (Finding 6)
- [ ] 5.6 Run all of `billing-stop.test.mts`, `thread-billing.test.mts` and `session-usage.test.mts`, every command under "Scenario checks", and the baseline checks in `docs/ci-baseline.md`. Commit and push.

## 6. Review fix round 2

See `design.md`, "Review fix round 2" and Decision 2. This replaces the wrapper of 2.3 and 5.3. Only `session-supervisor.ts`, `billing-credentials.ts` and `billing-stop.test.mts` change.

- [x] 6.1 Add the four tests named in the design's table to `billing-stop.test.mts`. All four must fail without the fix.
- [x] 6.2 In `createBillingCredentials`, call `billing(providerId)` once per read, before the file is read, and pass the result to `stored`. (Finding 2)
- [x] 6.3 In `stopOnBilling`, wrap the runtime's `prepareRequest` in place of `streamSimple`. Note the type and the pick count in the first credential read for the request's provider, through an `AsyncLocalStorage` that the credential view reads. Before that read, the request has the thread's type or the default of its provider. (Findings 2 and 3)
- [x] 6.4 Check the stop before and after `prepareRequest`, after `onPayload`, and in `fetch` before each attempt. A blocked `fetch` returns a local 400 reply with the text, and `onResponse` throws the text without calling the original `onResponse`. Pass no `fetch` for the API `bedrock-converse-stream`. (Finding 1)
- [x] 6.5 For `openai-codex`, pass `transport: "sse"` next to `maxRetries: 0`. (Row 4 of the table)
- [ ] 6.6 Run all driver tests, every command under "Scenario checks", and the baseline checks in `docs/ci-baseline.md`. Commit and push.

## Scenario checks

### thread-billing

#### Each request of a thread uses only the credential of its billing type

- Plan and API threads of the same maker send with their own credential: `pnpm build:shared && node --test --test-name-pattern "plan and API threads of the same maker send with their own credential" packages/pi-sdk-driver/test/thread-billing.test.mts`
- An API thread never sends with the plan sign-in: `pnpm build:shared && node --test --test-name-pattern "an API thread never sends with the plan sign-in" packages/pi-sdk-driver/test/thread-billing.test.mts`

#### A plan thread without its plan sign-in refuses to send

- A plan thread without a plan sign-in sends nothing, even with an API key in the environment: `pnpm build:shared && node --test --test-name-pattern "a plan thread without a plan sign-in sends nothing" packages/pi-sdk-driver/test/thread-billing.test.mts`

#### A reply billed in another way than the thread's billing type stops the run

- Only a reply that does not match stops the run: `pnpm build:shared && node --test --test-name-pattern "only a reply that does not match stops the run" packages/pi-sdk-driver/test/billing-stop.test.mts`

#### A plan limit without extra usage stops the run and says so

- Only a proven plan limit gives the plan limit message: `pnpm build:shared && node --test --test-name-pattern "only a proven plan limit gives the plan limit message" packages/pi-sdk-driver/test/billing-stop.test.mts`

#### A thread stopped for its billing sends nothing until the user acts

- A stopped thread waits for a send or a pick: `pnpm build:shared && node --test --test-name-pattern "a stopped thread waits for a send or a pick" packages/pi-sdk-driver/test/billing-stop.test.mts`
- The desktop shows the stop once and holds waiting messages over a restart: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/billing-stop.spec.ts -g "the desktop shows the stop once and holds waiting messages over a restart"`

### model-picker

#### The pickers offer Anthropic and OpenAI models by maker and billing type

- The offered groups and their sources follow the credentials: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-options.spec.ts -g "the offered groups and their sources follow the credentials"`

#### One pick sets the thread's model and billing type

- A thread started on the API key bills to the API key from its first request: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread started on the API key bills to the API key from its first request"`
- A thread switched to the API key stays on it after a restart: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread switched to the API key stays on it after a restart"`
- A thread on Extra usage stays on it after a restart: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread on Extra usage stays on it after a restart"`

### provider-limit-status

#### Every provider response is classified for limits

- Responses are classified: `pnpm build:shared && node --test --test-name-pattern "provider responses are classified for limits" packages/pi-sdk-driver/test/session-usage.test.mts`
