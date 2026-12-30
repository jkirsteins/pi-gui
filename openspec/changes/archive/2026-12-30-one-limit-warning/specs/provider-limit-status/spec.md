## MODIFIED Requirements

### Requirement: The sidebar shows one limit strip for the whole app

While any provider has a limit status, the sidebar SHALL show a strip above the paused-threads row: refused entries first, then extra usage, each sorted by label, then approaching entries. Relative times SHALL update at least every 30 seconds. A run failure SHALL name the provider when the run's last provider response was a refusal, and SHALL then count its thread once as stopped while that provider is refused. Such a failure SHALL send no notification of its own.

#### Scenario: Several threads refused by one provider give one entry and one notification

- **WHEN** a project registers a scripted provider that answers every request with HTTP 429 and a unified reset 3 hours from now, and two threads in that project each send a message and their runs fail
- **THEN** the sidebar strip has exactly one entry, its title is "plan-limit-test limit reached", and its detail starts with "Back at <time>" or, when the reset falls on the next day, "Back on <weekday> at <time>", followed by " (in 2 hr 59 min)." or " (in 3 hr 0 min).", then " 2 threads stopped."
- **AND** the notification log has exactly one entry for the provider, and no entry for either thread
- **AND** each thread's transcript still shows its own run error

### Requirement: The limit status clears on its own

The desktop SHALL keep at most one refused or extra-usage status per account, with the billing type and the model name of its newest event. A `refused` event SHALL start or keep a refused status, and an `extraUsage` event SHALL replace the status with an extra-usage status. A `plan` event SHALL clear the status. A `served` event, or the passing of the reset time, SHALL clear a refused status. A notification SHALL carry the line's title and detail.

#### Scenario: Entries update, and clear on reset or on a served response

- **WHEN** provider `openai-codex` gets a `refused` event with billing `plan` and a reset 100 seconds from now, and provider `anthropic` gets a `refused` event with billing `apiKey` and without a reset time
- **THEN** the strip shows two entries, "Anthropic API key limit reached" and "OpenAI plan limit reached", in that order, and the OpenAI entry's detail ends with "(in 2 min)."
- **AND** after `anthropic` gets a `served` event with billing `apiKey`, only the OpenAI entry is left
- **AND** within 45 seconds the OpenAI entry's detail ends with "(in 1 min)."
- **AND** within 20 seconds after the reset time the strip is gone

#### Scenario: Extra usage shows one entry and one notification, and clears on the plan

- **WHEN** two threads each get an `extraUsage` event for provider `anthropic`, model `claude-opus-5-5`, model name "Claude Opus 5.5" and billing `plan`
- **THEN** the strip has exactly one entry, titled "Anthropic extra usage is billed", with the detail "Model: Claude Opus 5.5. Responses cost money beyond your plan."
- **AND** the notification log has exactly one entry for the provider, with the same title and detail
- **AND** after one thread gets a `plan` event for `anthropic`, the strip is gone

### Requirement: Limit texts are plain and say when the limit is restored

Each status SHALL become one line with a tone, a title and a detail. A refused line SHALL have tone error, the title "<label> limit reached", and a detail with the reset time and the stopped thread count. An extra-usage line SHALL have tone warning, the title "<maker> extra usage is billed", and a detail that names the model by its display name. The maker is "Anthropic" or "OpenAI" for their providers, else the provider id. The label is the maker plus the billing type, when known.

#### Scenario: The status lines read plainly

- **WHEN** the lines are made in locale `en-GB` and time zone `UTC` at 2026-12-14 14:45 (a Monday) for: `anthropic` approaching its weekly window at 91.4% until Wednesday 09:00; `claude-bridge` approaching its 5-hour window at 82% until 17:00 the same day; `claude-bridge` refused with billing `plan` until 17:00 the same day with 3 stopped threads; `openai-codex` refused with billing `plan` until Wednesday 09:00 with 1 stopped thread; `openai` refused with billing `apiKey` without a reset and no stopped thread; `my-provider` refused without a reset and no stopped thread; and `anthropic` on extra usage with billing `plan` and model name "Claude Opus 5.5"
- **THEN** the lines are, in order: error "Anthropic plan limit reached" / "Back at 17:00 (in 2 hr 15 min). 3 threads stopped."; error "my-provider limit reached" / "Back time unknown."; error "OpenAI API key limit reached" / "Back time unknown."; error "OpenAI plan limit reached" / "Back on Wednesday at 09:00 (in 1 d 18 h). 1 thread stopped."; warning "Anthropic extra usage is billed" / "Model: Claude Opus 5.5. Responses cost money beyond your plan."; warning "Anthropic plan: 82% of 5-hour limit used" / "Resets at 17:00 (in 2 hr 15 min)."; warning "Anthropic plan: 91% of weekly limit used" / "Resets on Wednesday at 09:00 (in 1 d 18 h)."

## ADDED Requirements

### Requirement: The app warns once when a plan window is at least 80% used

Each limit event SHALL carry the plan windows of its response. While a window is at least 80% used, the strip and the phone's limit lines SHALL show one approaching line for it, until its reset. One notification SHALL go out when the line first shows, and none again until that reset.

Its tone SHALL be warning, its title "<maker> plan: <percent>% of <window> limit used", and its detail the reset time. Lines SHALL be sorted by maker, then shortest window.

#### Scenario: Threads of different families near the limit give one line and one notification

- **WHEN** a project registers a scripted `claude-bridge` provider, and three root threads A, B and C, each in its own family, run one after the other with C selected at the end; their responses report the 5-hour window at 82%, 84% and 81%, with the same reset for A and C and a reset one second later for B, and the weekly window at 40%; and each run also shows the warning notice "Claude rate limit warning: N% used (five_hour)" with its own percentage
- **AND** then A shows the warning notice "Disk almost full 7M"
- **THEN** the strip has exactly one entry, titled "Anthropic plan: 84% of 5-hour limit used"
- **AND** the notification log has exactly one entry without a thread, titled "Anthropic plan: 82% of 5-hour limit used", and exactly one entry with a thread, for A, which contains "Disk almost full 7M"
- **AND** the only extension notice the app state holds for A, B and C is "Disk almost full 7M"

#### Scenario: Old and repeated readings do not warn again, and a new period does

- **WHEN** the limit tracker gets `plan` events with the 5-hour window, in order: `claude-bridge` 79% with reset R, a few seconds from now; `claude-bridge` 80% with R; `anthropic` with plan billing 85% with R plus 2 minutes; `claude-bridge` 81% with R; 90% with a reset one hour ago; 95% with no reset; then, just after R has passed, `anthropic` 86% with R plus 2 minutes and `claude-bridge` 97% with no reset; then 10% with a reset 5 hours after R; then 83% with that same reset
- **AND** a separate tracker gets one `anthropic` event with the 5-hour and the weekly window both at 80%
- **THEN** the first tracker shows no line, then one approaching line at 80%, 85%, 85%, 85% and 95%, then no line within 3 seconds after R, no line at 86%, 97% and 10%, and one line at 83%
- **AND** it sends exactly two notifications, at 80% and at 83%
- **AND** the separate tracker shows two lines and sends two notifications

#### Scenario: The approaching line reaches the phone, updates and clears at the reset

- **WHEN** a subscribed phone view's state follows the limit tracker, and the tracker gets `plan` events for `claude-bridge` with the 5-hour window at 82% and then at 90%, with the same reset R a few seconds from now, and then R passes
- **THEN** the phone gets, in order, a change whose `limits` holds one warning line titled "Anthropic plan: 82% of 5-hour limit used", a change whose one warning line is titled "Anthropic plan: 90% of 5-hour limit used", and, within 3 seconds after R, a change with `limits` empty

### Requirement: One Anthropic plan is one account

`claude-bridge`, and `anthropic` unless billed to an API key, SHALL count as one account. `anthropic` billed to an API key, and each other provider, SHALL be its own account. A stopped thread SHALL count for the refused account of its provider, the plan first.

#### Scenario: The bridge and the built-in provider share one plan status

- **WHEN** the limit tracker gets a `refused` event with billing `plan` and reset R for `claude-bridge`, then the same for `anthropic`, then a `refused` event with billing `apiKey` for `anthropic`, then a failed run of one thread for `claude-bridge` and of another for `anthropic`, both after a refusal
- **THEN** the lines are "Anthropic API key limit reached" with no stopped thread and "Anthropic plan limit reached" with 2 threads stopped, and two notifications went out
- **AND** after a `plan` event with billing `plan` for `anthropic`, only the API key line is left

### Requirement: Reached and extra usage notify once, and replace the approaching line

The app SHALL never show an approaching line together with a reached or extra-usage line for the same window. It SHALL send one notification when a limit with a known reset is reached, and none again until that reset. It SHALL send one notification when extra usage starts, and none again until the next known reset of a window of that account. When no reset is known, each start of the status SHALL notify.

#### Scenario: A limit that other threads clear and reach again notifies once

- **WHEN** the limit tracker gets, for the Anthropic plan with a 5-hour reset R and a weekly window at 85%: `plan` with the 5-hour window at 90%; `refused` with reset R and the window at 100%; `plan` with the window at 90%, from a response that started earlier; `refused` with R and 100% again; `extraUsage` with 100%; `plan` with 100%; and `extraUsage` with 100%
- **THEN** after each `refused` event the lines are "Anthropic plan limit reached" and the weekly approaching line, and after each `extraUsage` event they are "Anthropic extra usage is billed" and the weekly approaching line
- **AND** exactly four notifications go out: approaching for the 5-hour window, approaching for the weekly window, one reached and one extra usage
