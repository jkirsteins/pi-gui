## ADDED Requirements

### Requirement: Each limit report names the model and the billing type

Each `providerLimit` event SHALL carry the model's display name, or its id when the name is empty. For `anthropic`, `openai` and `openai-codex` it SHALL carry the billing type: `plan` when the response is billed to the plan or to extra usage, `apiKey` when the response shows API key limits, and otherwise `plan` when the thread uses an OAuth sign-in and `apiKey` when it does not. For `claude-bridge` it SHALL be `plan`. Other providers SHALL carry no billing type.

#### Scenario: A built-in Anthropic plan thread reports limits and readings like a bridge thread

- **WHEN** the plan-limits extension runs for provider `anthropic`, model id `claude-opus-5-5` with name "Claude Opus 5.5", on an OAuth sign-in, and gets one at a time: a 200 with status `allowed`, claim `seven_day`, 7-day utilization 0.4 and a 7-day reset; a 200 with claim `overage`; and a 429 with status `rejected`, claim `seven_day`, unified reset R and 7-day utilization 0.99
- **THEN** the reports are, in order: state `plan`, then `extraUsage`, then `refused` with reset R; each has provider `anthropic`, model `claude-opus-5-5`, model name "Claude Opus 5.5" and billing `plan`
- **AND** the published readings are the weekly window at 40%, then the weekly window at 100% with reset R
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a built-in anthropic plan thread reports limits and readings" packages/pi-sdk-driver/test/session-usage.test.mts`

#### Scenario: The billing type comes from the response, else from the sign-in

- **WHEN** the plan-limits extension gets a 429, one at a time, for: `openai` with `x-ratelimit-limit-requests` headers on an API key sign-in; `anthropic` with no headers on an API key sign-in; `anthropic` with no headers on an OAuth sign-in; `openai-codex` with no headers on an OAuth sign-in; `claude-bridge` with no headers and no OAuth sign-in; and `my-provider` with no headers; each model has an empty name and the id `m1`
- **THEN** the billing types are, in order: `apiKey`, `apiKey`, `plan`, `plan`, `plan`, and none
- **AND** every report has the model name `m1`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "limit reports take the billing type from the response, else from the sign-in" packages/pi-sdk-driver/test/session-usage.test.mts`

## MODIFIED Requirements

### Requirement: The limit status clears on its own

The desktop SHALL keep one limit status per provider, with the billing type and the model name of its newest event. A `refused` event SHALL start or keep a refused status, and an `extraUsage` event SHALL replace the status with an extra-usage status. A `plan` event SHALL clear the status. A `served` event, or the passing of the reset time, SHALL clear a refused status. A notification SHALL carry the line's title and detail.

#### Scenario: Entries update, and clear on reset or on a served response

- **WHEN** provider `openai-codex` gets a `refused` event with billing `plan` and a reset 100 seconds from now, and provider `anthropic` gets a `refused` event with billing `apiKey` and without a reset time
- **THEN** the strip shows two entries, "Anthropic API key limit reached" and "OpenAI plan limit reached", in that order, and the OpenAI entry's detail ends with "(in 2 min)."
- **AND** after `anthropic` gets a `served` event, only the OpenAI entry is left
- **AND** within 45 seconds the OpenAI entry's detail ends with "(in 1 min)."
- **AND** within 20 seconds after the reset time the strip is gone
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/limit-status.spec.ts -g "entries update and clear on reset or on a served response"`

#### Scenario: Extra usage shows one entry and one notification, and clears on the plan

- **WHEN** two threads each get an `extraUsage` event for provider `anthropic`, model `claude-opus-5-5`, model name "Claude Opus 5.5" and billing `plan`
- **THEN** the strip has exactly one entry, titled "Anthropic extra usage is billed", with the detail "Model: Claude Opus 5.5. Responses cost money beyond your plan."
- **AND** the notification log has exactly one entry for the provider, with the same title and detail
- **AND** after one thread gets a `plan` event for `anthropic`, the strip is gone
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/limit-status.spec.ts -g "extra usage shows one entry and one notification and clears on the plan"`

### Requirement: Limit texts are plain and say when the limit is restored

Each status SHALL become one line with a tone, a title and a detail. A refused line SHALL have tone error, the title "<label> limit reached", and a detail with the reset time and the stopped thread count. An extra-usage line SHALL have tone warning, the title "<maker> extra usage is billed", and a detail that names the model by its display name. The maker is "Anthropic" or "OpenAI" for their providers, else the provider id. The label is the maker plus the billing type, when known.

#### Scenario: The status lines read plainly

- **WHEN** the lines are made in locale `en-GB` and time zone `UTC` at 2026-12-14 14:45 (a Monday) for: `claude-bridge` refused with billing `plan` until 17:00 the same day with 3 stopped threads; `openai-codex` refused with billing `plan` until Wednesday 09:00 with 1 stopped thread; `openai` refused with billing `apiKey` without a reset and no stopped thread; `my-provider` refused without a reset and no stopped thread; and `anthropic` on extra usage with billing `plan` and model name "Claude Opus 5.5"
- **THEN** the lines are, in order: error "Anthropic plan limit reached" / "Back at 17:00 (in 2 hr 15 min). 3 threads stopped."; error "my-provider limit reached" / "Back time unknown."; error "OpenAI API key limit reached" / "Back time unknown."; error "OpenAI plan limit reached" / "Back on Wednesday at 09:00 (in 1 d 18 h). 1 thread stopped."; warning "Anthropic extra usage is billed" / "Model: Claude Opus 5.5. Responses cost money beyond your plan."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/limit-status-text.spec.ts -g "the status lines read plainly"`

### Requirement: The phone banner shows the limit lines

While the phone is online and not stale and has limit lines, the core's banner SHALL show the first line's title and tone, and its detail followed by " Also: <title>." for each other line. In every other connection state the connection banner SHALL show. On iOS the banner detail SHALL use `Theme.Palette.mutedStrong`.

#### Scenario: The core banner shows limit lines while online

- **WHEN** the online core gets a snapshot with an error line "Claude limit reached" / "Back at 17:00 (in 2 hr 15 min)." and a warning line "ChatGPT extra usage is billed" / "Responses cost money beyond your plan."
- **THEN** the banner title is "Claude limit reached", the tone is error, and the detail is "Back at 17:00 (in 2 hr 15 min). Also: ChatGPT extra usage is billed."
- **AND** when the desktop goes offline, the banner is "Desktop offline"; after it is back online, the limit banner shows again
- **AND** after a change with an empty `limits` list, the banner is "Online"
- **AND** a snapshot JSON without a `limits` field decodes with no limit lines
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core limits limit_lines_show_in_the_banner_while_online`

#### Scenario: The banner detail is readable in light and dark

- **WHEN** the check reads the colour BannerBar uses for the detail and the light and dark hex values of that colour and of `bannerWarning` and `bannerError` from `Theme.swift`
- **THEN** the detail colour is `mutedStrong`, and its contrast against both banner colours is at least 4.5 in light and in dark
- **Verified by:** `node --test --test-name-pattern "the banner detail is readable" apps/ios/scripts/banner-contrast.test.mjs`

#### Scenario: A paired simulator shows the limit and clears it

- **WHEN** the simulator app is paired with the desktop and shows the thread list, and the desktop gets a `refused` event for `anthropic` with billing `plan` and a reset 3 hours from now
- **THEN** the banner title reads "Anthropic plan limit reached" and its detail starts with "Back at" or "Back on"
- **AND** after the user opens a thread, the banner still reads "Anthropic plan limit reached"
- **AND** after the desktop gets a `served` event for `anthropic`, the banner reads "Online"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows a provider limit in its banner and clears it"`
