# thread-auto-title Specification

## Purpose

Gives every new thread that starts with a prompt a short generated title, by choosing a model that can actually write it, and keeps the guidance for how titles are written in one versioned place.

## Requirements

### Requirement: The thread's own model writes the title when it is usable

The title generator SHALL send the title request to the thread's selected model when that model is known to the title generator and its provider has credentials, and SHALL NOT contact any fallback model in that case.

#### Scenario: A usable selected model is used without fallback

- **WHEN** a title is generated for a thread whose selected model is known to the title generator and has credentials, and a fallback model also has credentials
- **THEN** the title request goes to the selected model
- **AND** no request goes to any fallback model
- **AND** the generated title is returned
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-title-generator.test.mts "a usable selected model is used without fallback"`

#### Scenario: A selected model whose credentials come from the environment is used

- **WHEN** a title is generated for a thread whose selected model's provider has credentials that pi accepts but that are not an API key in `auth.json` (for example `amazon-bedrock` with `AWS_PROFILE` set), and a fallback model also has credentials
- **THEN** the selected model is treated as usable and no request goes to any fallback model
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-title-generator.test.mts "a selected model with environment credentials is used without fallback"`

### Requirement: A fallback model writes the title when the thread's model is not usable

When the thread's selected model is unknown to the title generator (for example a model from an extension-registered provider) or its provider has no credentials, or no model is selected, the title generator SHALL use the first model with credentials from this ordered list: `anthropic/claude-haiku-5-5`, `openai/gpt-5.4-mini`, `google/gemini-flash-latest`, `github-copilot/claude-haiku-5.5`.

#### Scenario: An extension-provider model falls back to the first fallback model

- **WHEN** a title is generated for a thread whose selected model is `claude-bridge/claude-opus-5-5`, which the title generator does not know, and `anthropic/claude-haiku-5-5` has credentials
- **THEN** the title request goes to `anthropic/claude-haiku-5-5`
- **AND** the generated title is returned
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-title-generator.test.mts "an unknown selected model falls back to the first fallback model with credentials"`

#### Scenario: Fallback models without credentials are skipped

- **WHEN** a title is generated for a thread whose selected model is unknown, and of the fallback models only `openai/gpt-5.4-mini` has credentials
- **THEN** the title request goes to `openai/gpt-5.4-mini`
- **AND** the generated title is returned
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-title-generator.test.mts "fallback skips models without credentials"`

#### Scenario: A known selected model without credentials falls back

- **WHEN** a title is generated for a thread whose selected model is known to the title generator but its provider has no credentials, and `anthropic/claude-haiku-5-5` has credentials
- **THEN** the title request goes to `anthropic/claude-haiku-5-5`
- **AND** the generated title is returned
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-title-generator.test.mts "a selected model without credentials falls back"`

### Requirement: No usable model leaves the placeholder and logs the reason

When neither the selected model nor any fallback model is usable, the title generator SHALL return no title without throwing, SHALL NOT send any model request, and SHALL log exactly one warning that says no usable title model was found and names the selected model.

#### Scenario: No usable model returns no title and logs the reason

- **WHEN** a title is generated for a thread whose selected model is unknown and no fallback model has credentials
- **THEN** the generator resolves to no title and does not throw
- **AND** no model request is sent
- **AND** exactly one warning is logged that contains "no usable title model" and the selected model as `<provider>/<modelId>`
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-title-generator.test.mts "no usable model returns null and logs the reason"`

### Requirement: Title guidance lives in one versioned prompt file

The system prompt and the per-request instruction used for title generation SHALL be defined only in `packages/pi-sdk-driver/src/thread-title-prompt.ts`, and every title request SHALL use them as defined there.

#### Scenario: The title request uses the guidance from the prompt file

- **WHEN** a title is generated for a first prompt
- **THEN** the system prompt of the title request equals the system prompt exported by `thread-title-prompt`
- **AND** the user message of the title request contains the instruction text exported by `thread-title-prompt` and the first prompt
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-title-generator.test.mts "the title request uses the guidance from thread-title-prompt"`

### Requirement: The desktop app titles extension-provider threads

In the desktop app, a new thread started with a prompt on a model from an extension-registered provider SHALL show a generated title in the sidebar and the thread header in place of "New thread", and when no usable title model exists it SHALL keep "New thread" without showing an error.

#### Scenario: An extension-provider thread gets a title in the app

- **WHEN** in the desktop app a new thread is started with a prompt on a model from an extension-registered provider, and a fallback model has credentials
- **THEN** the thread header and the sidebar row show the title written by the fallback model
- **AND** no sidebar row for that thread shows "New thread"
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/auto-title-fallback.spec.ts -g "an extension-provider thread gets a title from a fallback model"`

#### Scenario: Without a usable title model the app keeps the placeholder

- **WHEN** in the desktop app a new thread is started with a prompt on a model from an extension-registered provider, and no fallback model has credentials
- **THEN** the thread's first message still gets its reply
- **AND** the thread header still shows "New thread"
- **AND** no error banner is shown
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/auto-title-fallback.spec.ts -g "without a usable title model the thread keeps the placeholder"`

### Requirement: A thread started during a running refresh keeps its generated title

When the desktop app prunes per-session state after a state refresh, it SHALL keep the state of every session the app created after that refresh read its session list. A new thread started with a prompt while a refresh is running SHALL get its generated title.

#### Scenario: A thread started during the held startup refresh gets its generated title

- **WHEN** the desktop app's startup refresh is held after it read its session list
- **AND** a new local thread is started with a prompt, and its pending auto-title exists
- **AND** the startup refresh is then released and the title generator returns "Stale prune title"
- **THEN** the thread header shows "Stale prune title"
- **AND** no sidebar row shows "New thread"
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/stale-prune-auto-title.spec.ts -g "a thread started during the held startup refresh gets its generated title"`

### Requirement: The generated title keeps a stage tag set before it lands

When an extension puts a stage tag such as "[Discuss] " in front of the "New thread" placeholder before the generated title lands, the desktop app SHALL apply the generated title behind that tag. The sidebar SHALL show the stage badge from that first rename on.

#### Scenario: A Discuss tag stays in front of the generated title

- **WHEN** a project has an extension that, at each run start, puts "[Discuss] " in front of the session name unless it is already there, and a new thread is started with a prompt while the generated title is held back
- **THEN** before the generated title is released, the thread's sidebar row shows a badge `.session-row__stage--discuss` with the text "Discuss" and the title text "New thread"
- **AND** after the generated title "Shape the intake" is released, the session's title in the desktop state is "[Discuss] Shape the intake", and its sidebar row shows the Discuss badge and the text "Shape the intake" and not the text "[Discuss]"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:new-thread-auto-title --grep "a stage tag set before the generated title lands is kept"`

#### Scenario: The tag the session holds counts, not the title the desktop last saw

- **WHEN** a session's live name is "[Discuss] New thread" while its record title is still "New thread", and the generated title "Shape the intake" is applied over the placeholder
- **THEN** the session's name becomes "[Discuss] Shape the intake"
- **AND** when the live name is "Manual title" instead, applying the generated title over the placeholder leaves the name "Manual title" and writes no new name
- **AND** when the live name is "[Project] New thread", whose tag is not a lifecycle stage, applying the generated title leaves the name "[Project] New thread" and writes no new name
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/generated-title.test.mts "a generated title is applied over the live placeholder and keeps its tag"`

### Requirement: A late placeholder title does not replace a resolved title

When the desktop app applies a session update whose title is the "New thread" placeholder, with or without a stage tag in front, and the session's current title is not such a placeholder, the app SHALL keep the current title. Any other title in the update SHALL apply.

#### Scenario: A late plain or tagged placeholder keeps the resolved title

- **WHEN** `updateSessionRecord` applies a snapshot titled "[Discuss] New thread", and then one titled "New thread", to a session titled "[Discuss] Shape the intake"
- **THEN** both results keep the title "[Discuss] Shape the intake"
- **AND** a snapshot titled "[Discuss] New thread" applied to a session titled "New thread" gives "[Discuss] New thread"
- **AND** a snapshot titled "Renamed" applied to a session titled "[Discuss] Shape the intake" gives "Renamed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/session-title-guard.spec.ts --grep "a late placeholder snapshot does not replace a resolved title"`
