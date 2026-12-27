---
id: TASK-470
title: >-
  Model choice is maker + model + effort + billing type on pi's built-in
  providers, and the bundled Claude bridge is retired
status: To Do
assignee: []
created_date: '2026-12-24T07:12:47Z'
updated_date: '2026-12-27T05:26:31Z'
labels:
  - providers
  - billing
  - onboarding
dependencies: []
priority: high
type: feature
ordinal: 623000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: today Claude models run through the bundled pi-claude-bridge plugin (TASK-48 moved every role onto it so Claude usage never bills extra usage). That makes users think about plumbing ("claude-bridge" vs "anthropic" vs "openai-codex") instead of what they want, and it brings bridge-only failures. Example, 2026-12-24: a thread stopped for good with "Session boundary <uuid> is absent from the transcript", thrown by the bridge (resolveRecordingCut in pi-claude-bridge src/session-transcript.ts) on every later message, so the work could not resume.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.

Goal: onboarding asks which makers the user cares about and signs in to them; every thread shows and uses maker + model + effort + billing type; what the app says is billed is proven against what the provider reports; the bundled bridge is removed. Other providers (OpenRouter, custom endpoints) stay as they are.

The first subtask is a go/no-go proof that pi's built-in plan sign-ins really bill against the plan. If it fails, the rest of the epic stops and goes back to the user.

Related tasks: TASK-180 (first-run setup wizard; its provider sign-in part builds on this epic's onboarding), TASK-181 (per-role model overrides), TASK-48 (why roles moved to the bridge), TASK-49 (extra usage warning).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every subtask is Done, or dropped with the user's agreement
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Plan billing proof (TASK-470.1), run 2026-12-27 on pi 1.8.0: GO. Command: `pnpm proof:plan-billing`. Live run: anthropic (claude-haiku-4-5) reported plan; openai-codex (gpt-6-luna) reported plan. API key part skipped (no ANTHROPIC_API_KEY / OPENAI_API_KEY on the machine).

Billing signals per maker (rules in scripts/plan-billing.mjs):

| Maker | Plan | Extra usage | API key | Refused |
| --- | --- | --- | --- | --- |
| Anthropic | anthropic-ratelimit-unified-* present, unified-status allowed or allowed_warning, anthropic-ratelimit-unified-representative-claim a plan window (five_hour, seven_day*) | representative-claim starts with overage, or unified-status rejected with overage-status allowed* | per-key anthropic-ratelimit-requests-*, -tokens-*, -input-tokens-*, -output-tokens-* and no unified headers | HTTP 429 or unified-status rejected without overage |
| OpenAI | x-codex-* present (x-codex-plan-type, window x-codex-*-used-percent below 100) | no per-response flag; inferred: a window at >= 100 percent and x-codex-credits-has-credits true | x-ratelimit-* from api.openai.com, no x-codex-* | HTTP 429 (body usage_limit_reached or usage_not_included) |

Plan requests need transport sse so pi-ai calls onResponse for Codex (WebSocket never does).
<!-- SECTION:NOTES:END -->
