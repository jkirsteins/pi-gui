## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once; the worktree has no `node_modules` yet.
- [x] 0.2 Read `design.md` first. Use its names, types and texts as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Driver reports model name and billing type (design decisions 1 and 2)

- [x] 1.1 In `packages/pi-sdk-driver/test/session-usage.test.mts`, give the fake context of `driveExtension` a `modelRegistry: { isUsingOAuth: () => false }`. Write "a built-in anthropic plan thread reports limits and readings" and "limit reports take the billing type from the response, else from the sign-in" as the two scenarios say. Capture `onProviderLimit` reports. Pass the provider, the model (`{ provider, id, name }`) and `isUsingOAuth` per call. Run them and see them fail.
- [x] 1.2 Add `LimitBilling` and the `ProviderLimitEvent` fields in `packages/session-driver/src/types.ts`; export `LimitBilling` from `index.ts`. Add `modelName` and `billing` to `ProviderLimitReport`, add `limitBilling`, and build the report in `createPlanLimitsExtension` as decision 1 says. Call `classifyBilling` once per response.
- [x] 1.3 Run both scenario commands and the whole `packages/pi-sdk-driver/test/session-usage.test.mts`. Run `pnpm --filter @pi-gui/pi-sdk-driver run typecheck` (or the package's typecheck script). Commit and push.

## 2. Line texts (design decision 4)

- [x] 2.1 Change "the status lines read plainly" in `apps/desktop/tests/unit/limit-status-text.spec.ts` to the scenario's statuses and lines. Run it and see it fail.
- [x] 2.2 In `apps/desktop/contracts/limit-status.ts`, rename `model` to `modelName`, add `billing`, add `providerMaker`, change `providerLimitLabel`, and make the titles and the sort as decision 4 says.
- [x] 2.3 In `apps/desktop/tests/unit/phone-view.spec.ts`, give the `anthropic` status `billing: "plan"` and expect "Anthropic plan limit reached" where it expects "Claude limit reached". Do not change the scenario text.
- [x] 2.4 Run the scenario command, the whole `phone-view.spec.ts` and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 3. Tracker and strip (design decision 3)

- [x] 3.1 In `apps/desktop/tests/core/limit-status.spec.ts`, let `limitEvent` take `modelName` (default "Claude Opus 5.5") and `billing`. Change "entries update and clear on reset or on a served response" and "extra usage shows one entry and one notification and clears on the plan" to the scenarios' providers, billing and texts. In the extra-usage test, check the notification log entry's `title` and `body`. Run them and see them fail.
- [x] 3.2 In `apps/desktop/electron/conversation/provider-limits.ts`, add `billing` and rename `model` to `modelName` in `ProviderEntry` and `statuses()`, and update them from events as decision 3 says.
- [x] 3.3 Run both scenario commands and "several threads refused by one provider give one entry and one notification" (its text stays "plan-limit-test limit reached"). Commit and push.

## 4. Lifecycle warning (design decision 5)

- [x] 4.1 In `plugins/lifecycle/test/usage-warning.test.ts`, set the fake model to `{ provider: "anthropic", id: "claude-opus-5-5", name: "Claude Opus 5.5" }`, and in "a response billed to extra usage shows a lasting warning and raises no notice" expect the status to equal "WARNING: Anthropic extra usage is being billed (Claude Opus 5.5)". Run it and see it fail.
- [x] 4.2 Add `warningText` in `plugins/lifecycle/extensions/usage-warning.ts` and use it in place of `WARNING_TEXT`. Update the file comment so it no longer says the warning is only for the Claude plan.
- [x] 4.3 In `apps/desktop/tests/core/extensions.spec.ts`, set `USAGE_WARNING` to "extra usage is being billed" (the scripted provider is `scripted-test`, so the full text names it). Leave `plugins/lifecycle/test/dock.test.ts` as it is: it tests any warning string.
- [x] 4.4 Run the three usage-warning scenario commands and `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts`. Run "a new thread has the bundled lifecycle tools, prompts and usage warning without any install" in `extensions.spec.ts` with the core lane env of the limit-status commands. Commit and push.

## 5. Simulator banner

- [x] 5.1 In `apps/desktop/tests/production/ios-app.spec.ts`, give the `limitEvent` of "the simulator app shows a provider limit in its banner and clears it" `modelName: "Claude Opus 5.5"` and, for `refused`, `billing: "plan"`. In `apps/ios/PiUITests/DesktopE2ETests.swift`, change both "Claude limit reached" to "Anthropic plan limit reached".
- [x] 5.2 Run the simulator scenario command. If the machine has no iOS simulator, say so in the report with the exact error. Commit and push.

## 6. Close

- [x] 6.1 Run `pnpm --dir apps/desktop run typecheck` and the baseline checks in `docs/ci-baseline.md`. Review the diff for leftovers (`model` on `ProviderLimitStatus`, `WARNING_TEXT`, "Claude"/"ChatGPT" labels). Commit and push.

## Review fix round 1

- [x] R1.1 (finding 1, accepted, blocking rule 3: the review bar covers "the response first and the sign-in as fallback", and no fixture has a response verdict that disagrees with the sign-in, so a mutation that always uses the sign-in passes.) Contract change: in `specs/provider-limit-status/spec.md`, scenario "The billing type comes from the response, else from the sign-in", the first case is now `openai` with `x-ratelimit-limit-requests` headers on an OAuth sign-in (was: API key sign-in). Expected billing stays `apiKey`. The `Verified by` command is unchanged. Do this:
  1. In `packages/pi-sdk-driver/test/session-usage.test.mts`, test "limit reports take the billing type from the response, else from the sign-in", change the first entry of `cases` from `["openai", { "x-ratelimit-limit-requests": "100" }, false]` to `["openai", { "x-ratelimit-limit-requests": "100" }, true]`. Change nothing else; the expected list stays `["apiKey", "apiKey", "plan", "plan", "plan", undefined]`.
  2. Prove it catches the defect: temporarily change `limitBilling` in `packages/pi-sdk-driver/src/session-usage.ts` so the line `if (verdict.billing === "api_key") return "apiKey";` is removed, run `pnpm build:shared && node --test --test-name-pattern "limit reports take the billing type from the response, else from the sign-in" packages/pi-sdk-driver/test/session-usage.test.mts`, and see it fail (the first report becomes `plan`). Restore the line and see it pass. Do not commit the temporary change.
  3. No product code changes.
- [x] R1.2 (finding 2, accepted, blocking rule 3: the scenario requires the exact text "WARNING: Anthropic extra usage is being billed (Claude Opus 5.5)", and the unanchored `assert.match` passes with any prefix or suffix.) No contract change. In `plugins/lifecycle/test/usage-warning.test.ts`, test "a response billed to extra usage shows a lasting warning and raises no notice", replace the `assert.match(...)` call with `assert.equal(h.statuses.at(-1), "WARNING: Anthropic extra usage is being billed (Claude Opus 5.5)");`. The harness sets no stage, so `dockText` returns the warning alone. Prove it: temporarily prefix the text that `warningText` returns in `plugins/lifecycle/extensions/usage-warning.ts` with `"ERROR: "`, run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "a response billed to extra usage shows a lasting warning and raises no notice"`, see it fail, restore, see it pass. Do not commit the temporary change.
- [x] R1.3 Run both scenario commands above and the whole `packages/pi-sdk-driver/test/session-usage.test.mts` and `plugins/lifecycle/test/usage-warning.test.ts`. Commit the test edits together with the designer's edits under `openspec/changes/limit-texts-name-maker-and-billing/` (spec and design.md) in one commit, and push.

Note (not blocking, done by the designer): design.md decision 2 now documents `limitBilling(provider, verdict, planSignIn)` as the code has it.
