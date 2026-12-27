## Why

Users move off the Claude bridge onto pi's built-in Anthropic and OpenAI sign-ins (epic TASK-470). The limit strip, its notification, the phone banner and the extra-usage warning were built and tested around bridge threads. Their texts name products ("Claude", "ChatGPT") and raw model ids. The epic names a model choice by maker and billing type, so the limit texts must do the same. This is backlog task TASK-470.8.

## What Changes

- Each `providerLimit` report from the SDK driver carries the model's display name and, for Anthropic and OpenAI providers, the billing type (`plan` or `apiKey`). The billing type comes from the response. When the response does not say, it comes from the thread's sign-in.
- The limit lines (sidebar strip, notification, phone banner) name the maker and the billing type: "Anthropic plan limit reached", "OpenAI API key limit reached", "Anthropic extra usage is billed". The extra-usage detail names the model by its display name: "Model: Claude Opus 5.5. Responses cost money beyond your plan."
- The lifecycle status line warning names the maker and the model: "WARNING: Anthropic extra usage is being billed (Claude Opus 5.5)".
- `claude-bridge` reads as Anthropic plan until TASK-470.11 removes the bridge.
- Other providers keep today's text with their own id.
- The limit tests use built-in `anthropic`, `openai-codex` and `openai` responses instead of `claude-bridge` ones.

Not changing: how responses are classified, the plan-limit hover card, resuming threads after a reset (TASK-502.7), removing the bridge (TASK-470.11), the remote protocol version.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `provider-limit-status`: reports carry model name and billing type; status lines name maker, billing type and model name; the phone banner check reads the new title.
- `usage-warning`: the status line warning names the maker and the model.

## Impact

- `packages/session-driver/src/types.ts` (`ProviderLimitEvent`)
- `packages/pi-sdk-driver/src/session-usage.ts` (`createPlanLimitsExtension`, `ProviderLimitReport`)
- `apps/desktop/contracts/limit-status.ts`, `apps/desktop/electron/conversation/provider-limits.ts`
- `plugins/lifecycle/extensions/usage-warning.ts`
- Tests: `packages/pi-sdk-driver/test/session-usage.test.mts`, `apps/desktop/tests/unit/limit-status-text.spec.ts`, `apps/desktop/tests/core/limit-status.spec.ts`, `apps/desktop/tests/unit/phone-view.spec.ts`, `apps/desktop/tests/core/extensions.spec.ts`, `apps/desktop/tests/production/ios-app.spec.ts`, `apps/ios/PiUITests/DesktopE2ETests.swift`, `plugins/lifecycle/test/usage-warning.test.ts`
