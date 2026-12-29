## ADDED Requirements

### Requirement: The model and effort pickers have a Default line

The model picker and the effort picker SHALL each have a "Default" line at the top, on New thread and in a running thread. A picker the user has not set SHALL be on Default, and its button SHALL read only `Default`. In a running thread, the Default line of a picker on Default SHALL also show the value the thread runs on. On New thread it SHALL show no value. With no usable default model, the New thread model button SHALL keep its text that asks for a model. Each picker SHALL count on its own.

#### Scenario: The user picks values and goes back to Default

- **WHEN** the desktop app runs with a scripted model server, the enabled models `scripted-test:scripted` (the default) and `scripted-test:other`, the default effort `medium` and a project without OpenSpec, and the user opens New thread
- **THEN** both buttons read `Default`, and the first line of each open list reads only `Default`
- **WHEN** the user picks `scripted-test:other`, then chooses Default in the model picker, picks the effort `low`, and starts a Local thread
- **THEN** in the thread the model button reads `Default`, its Default line shows `scripted-test:scripted`, the effort button reads `low`, and the thread shows no notice that contains `pi-gui-`
- **WHEN** the user picks `scripted-test:other` with "Switch model" in the command palette
- **THEN** the model button reads `scripted-test:other`
- **WHEN** the user chooses Default in the model picker, and then picks `scripted-test:scripted`, the model the thread already runs on
- **THEN** the model button reads `Default` after the first step and `scripted-test:scripted` after the second
- **WHEN** the user picks `scripted-test:other` in the model picker, and then chooses Default in both pickers
- **THEN** both buttons read `Default`, and the Default lines show `scripted-test:scripted` and `medium`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/picker-default.spec.ts -g "the user picks values and goes back to Default"`

#### Scenario: New thread asks for a model when there is no default model

- **WHEN** the desktop app runs with enabled models and no default model, and the user opens New thread and types a prompt
- **THEN** the model button reads `Pick a model` and Start is disabled
- **WHEN** the user picks GPT-4o
- **THEN** the model button reads `OpenAI - GPT-4o - API key` and Start is enabled
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-composer.spec.ts -g "new thread hides the onboarding notice after picking a thread model"`

### Requirement: Every user pick in a running thread counts

The system SHALL record a model or effort the user sets in a running thread as the user's pick, whether it comes from the picker, a typed command, the phone or, for a model, the command palette. A value set by the lifecycle plugin or by pi SHALL NOT be recorded as a pick.

#### Scenario: Each way to pick is recorded

- **WHEN** main's conversation owner, with a fake driver, gets for one thread each: a model from the picker, a model from the phone, a typed `/model`, an effort `low` from the picker, an effort `low` from the phone, and a typed `/thinking low`
- **THEN** each of the first three threads has a recorded model pick and no effort pick, and each of the last three has the recorded effort pick `low` and no model pick
- **Verified by:** `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-picks.spec.ts -g "each way to pick is recorded"`

### Requirement: Default gives a running thread the value pi-gui would use now

When the user chooses Default in a running thread, the system SHALL remove that picker's pick and set the value pi-gui would use for the thread now. For a lead this SHALL be the role table's lead entry, with effort `high` once its epic plan was approved. For a worker it SHALL be its role's model or fallback, and its brief's or role's effort. For any other thread it SHALL be the default settings. When every default model is refused, the pick SHALL stay.

#### Scenario: Each kind of thread has its own default

- **WHEN** the default is worked out with the default settings `anthropic/claude-haiku-4-5` and `low`, and a plan and an API key ready on `anthropic`, for: a lead; a lead that runs an epic workflow; a worker with the brief `Role: reviewer | Effort: medium | Task: x`; a worker with the brief `Role: implementer | Task: x`; a helper; a thread in a Freeform worktree; a thread in the primary checkout; and a thread in a task worktree with the lifecycle switched off
- **THEN** the lead gets `claude-bridge/claude-opus-5-6` and `medium`, and the workflow lead gets the same model and `high`
- **AND** the reviewer gets `openai-codex/gpt-6.2-sol`, then `claude-bridge/claude-opus-5-6`, and `medium`; and the implementer gets `claude-bridge/claude-sonnet-5-6` and `medium`
- **AND** each of the other four gets `anthropic/claude-haiku-4-5` with billing `plan`, and `low`
- **WHEN** main's conversation owner, with a fake driver that refuses `openai-codex/gpt-6.2-sol`, sets the reviewer with a recorded model pick to its default model
- **THEN** the driver is asked for `openai-codex/gpt-6.2-sol` and then set to `claude-bridge/claude-opus-5-6`, and the thread has no model pick
- **WHEN** the same is done with a fake driver that refuses both models
- **THEN** the call fails with the driver's error and the model pick is still recorded
- **Verified by:** `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-default.spec.ts -g "each kind of thread has its own default"`

### Requirement: Picks and Default survive a restart

The system SHALL save per thread which of its two pickers hold a user's pick. After an app restart each picker SHALL be as it was, and pi-gui's automatic rules SHALL still leave a picked value alone. A thread with no recorded pick SHALL count as Default.

#### Scenario: A lead's picks and its Default survive a restart

- **WHEN** the desktop app runs with a scripted model that has thinking levels, the default effort setting `high`, and a project with OpenSpec and a backlog epic, and the user starts a Lifecycle thread with untouched pickers
- **THEN** after its first run both buttons read `Default`, and the Default line of the effort picker shows `medium`, which the lifecycle plugin set
- **WHEN** the user picks in the thread the model it already runs on and the effort `low`, and quits and starts the app again
- **THEN** the model button names the picked model, and the effort button reads `low`
- **WHEN** the lead then proposes the epic plan and the user confirms it
- **THEN** the effort button still reads `low` after the lead's run ends
- **WHEN** the user chooses Default in the effort picker, and quits and starts the app again
- **THEN** the effort button reads `Default`, its Default line shows `high`, and the model button still names the picked model
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's picks and its Default survive a restart"`

#### Scenario: A thread from before this change keeps only the picks its start flags recorded

- **WHEN** a `ui-state.json` as the version before this change wrote it (version 19, a fixed text in the test) is read with `readPersistedUiState`, and its `extensionFlagsBySession` has one thread with only `some-flag`, one with `pi-gui-model-picked` `true` and `pi-gui-effort-picked` `low`, and no entry for a third thread
- **THEN** `picksOf` gives no model pick and no effort pick for the first and the third thread, and a model pick and the effort pick `low` for the second
- **Verified by:** `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-picks.spec.ts -g "a thread from before this change keeps only the picks its start flags recorded"`

## MODIFIED Requirements

### Requirement: One pick sets the thread's model and billing type

A pick in the model picker SHALL set the model and the billing type together, for that thread only. The next request SHALL use that billing type's credential. The choice SHALL survive an app restart and SHALL win over the default rule. A pick on the New thread screen SHALL apply from the thread's first request.

#### Scenario: A thread started on the API key bills to the API key from its first request

- **WHEN** the desktop app runs with an `anthropic` plan sign-in in `auth.json`, a saved Anthropic API key and a local fake Anthropic server, and the user picks a model under `Anthropic - API key` on the New thread screen and starts a thread
- **THEN** the thread's first request carries `x-api-key` with the saved key and no plan token, and the thread's model button reads `Anthropic - Haiku 4.5 (latest) - API key`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread started on the API key bills to the API key from its first request"`

#### Scenario: A thread switched to the API key stays on it after a restart

- **WHEN** in the same setup the user starts a thread without a pick and sends, then picks the same model under `Anthropic - API key` in the thread and sends, then quits and starts the app again and sends in that thread
- **THEN** the first request carries the plan token and no `x-api-key`, and the model button reads `Default`
- **AND** the second and the third request carry `x-api-key` with the saved key and no plan token, and the model button reads `Anthropic - Haiku 4.5 (latest) - API key` before and after the restart
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread switched to the API key stays on it after a restart"`
