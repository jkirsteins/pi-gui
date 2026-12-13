# new-thread-prompt-refine Specification

## Purpose

TBD - created by archiving change new-thread-prompt-refine. Update Purpose after archive.

## Requirements

### Requirement: A cheap model refines the draft with guidance from one versioned file

A refine request SHALL go to the first model with credentials from the fallback list thread titles use, never to the thread's selected model. It SHALL contain only the draft and the guidance. The guidance SHALL be defined only in `packages/pi-sdk-driver/src/prompt-refine-prompt.ts` and SHALL tell the model to keep the user's intent, add nothing, keep names, stay short, use Goal, Done when and Scope, and ask at most 3 questions.

#### Scenario: A refine request goes to the cheap model with the guidance from the prompt file

- **WHEN** a draft that starts and ends with spaces is refined while `anthropic/claude-haiku-5-5` and `openai/gpt-5.4-mini` both have credentials
- **THEN** exactly one request is sent, and it goes to `claude-haiku-5-5`
- **AND** the request has exactly two messages, compared without any change: a system message equal to the system prompt exported by `prompt-refine-prompt`, with nothing added (no working folder), and one user message equal to the instruction exported by `prompt-refine-prompt`, a blank line, `<user_message>`, the draft exactly as given with its spaces, and `</user_message>`, one per line
- **AND** the system prompt contains each of these texts: `Keep the user's intent`, `Do not add requirements`, `Keep every file name, path, identifier`, `Keep it short`, `Goal:`, `Done when:`, `Scope:`, `at most 3 questions`
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/prompt-refiner.test.mts "a refine request goes to the cheap model with the guidance from prompt-refine-prompt"`

### Requirement: The model's answer becomes a refined prompt and at most 3 questions

The refiner SHALL send exactly one model request and SHALL read its answer as JSON with a non-empty `prompt` text and an optional `questions` list of `question` texts with `options`. It SHALL accept a Markdown code fence and keep at most the first 3 questions. An answer that is not such JSON, and a request that did not end normally (an error, a cut-off stream, a tool call), SHALL produce a failure and no refined prompt.

#### Scenario: A fenced answer gives the refined prompt and the first 3 questions

- **WHEN** the model answers with a `json` code fence around an object whose `prompt` is "Goal: add a Refine button." and whose `questions` list has 4 questions, each with 2 options
- **THEN** the result is a success with the prompt "Goal: add a Refine button."
- **AND** it has exactly the first 3 questions, each with its question text and its 2 options in order
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/prompt-refiner.test.mts "a fenced answer gives the refined prompt and the first 3 questions"`

#### Scenario: An unusable answer is a failure

- **WHEN** a draft is refined five times, and the model answers first with plain prose, then with a JSON object that has no `prompt`, then with HTTP status 500, then with a valid answer whose stream is cut off before its end, then with a tool call
- **THEN** each of the five results is a failure and carries no prompt
- **AND** each refine sent exactly one request
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/prompt-refiner.test.mts "an unusable answer is a failure"`

### Requirement: The new-thread composer has a Refine button

The new-thread composer SHALL show a button named "Refine prompt" with both the Local and the Worktree environment. The button SHALL be disabled while the draft is empty or only whitespace. While a refine request runs, the button SHALL be disabled and marked busy. Pressing the button SHALL NOT start a thread.

#### Scenario: The Refine button is disabled for an empty draft and busy while the model runs

- **WHEN** in the desktop app the user opens New thread on a git project, with a cheap model whose reply the test holds back
- **THEN** the "Refine prompt" button is shown with Worktree selected and with Local selected
- **AND** it is disabled while the draft is empty and while the draft is only spaces
- **AND** after the user types a draft and presses it, it is disabled and has `aria-busy="true"` until the test releases the model reply
- **AND** after the reply it is enabled again and not busy
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/prompt-refine.spec.ts -g "the refine button is disabled for an empty draft and busy while the model runs"`

### Requirement: Refine replaces the draft and Undo restores it

When the refine result is a success, the app SHALL replace the new-thread draft with the refined prompt and SHALL show a button named "Undo refine". Pressing "Undo refine" SHALL restore the draft exactly as it was when the user pressed Refine, SHALL close any open refine question card, and SHALL hide the "Undo refine" button.

#### Scenario: Refine replaces the draft and Undo brings the original back

- **WHEN** in the desktop app the user types "add a refine button" into the new-thread composer and presses "Refine prompt", and the cheap model answers with the prompt "Goal: Add a Refine button." and no questions
- **THEN** the composer holds exactly "Goal: Add a Refine button."
- **AND** the cheap model received one request whose user message contains "add a refine button"
- **AND** no thread was started and the New thread surface is still shown
- **AND** after the user presses "Undo refine", the composer holds exactly "add a refine button" and no "Undo refine" button is shown
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/prompt-refine.spec.ts -g "refine replaces the draft and undo brings the original back"`

### Requirement: Open questions are asked one at a time as question cards

When the refine result has questions, the app SHALL show them one at a time, in order, as question cards above the new-thread composer, each with its suggested answers, a typed-answer field and "Dismiss". An answer SHALL be appended to the draft as the line `- <question> -> <answer>`, under a line `Answers to open questions:` that the first answer of a refine adds after a blank line. Dismiss SHALL change nothing in the draft. No model request SHALL be sent for the answers.

#### Scenario: The user picks, types and dismisses answers on question cards

- **WHEN** in the desktop app the user refines a draft, and the cheap model answers with the prompt "Goal: Add a Refine button." and the questions "Where should the button go?" (options "Composer footer", "Toolbar"), "Which label?" (options "Refine", "Improve") and "Any shortcut?" (options "Yes", "No")
- **THEN** exactly one question card is shown, titled "Where should the button go?"
- **AND** after the user presses "Composer footer", exactly one card is shown, titled "Which label?"
- **AND** after the user types "Refine prompt" into "Your answer" and presses "Use answer", exactly one card is shown, titled "Any shortcut?"
- **AND** after the user presses "Dismiss", no question card is shown and the composer holds exactly "Goal: Add a Refine button.\n\nAnswers to open questions:\n- Where should the button go? -> Composer footer\n- Which label? -> Refine prompt"
- **AND** the cheap model received exactly one request
- **AND** when the user then presses "Refine prompt" again and the same answer comes back, and presses "Undo refine" while the first card is shown, no question card is shown and the composer holds the same text as before this second refine
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/prompt-refine.spec.ts -g "the user picks, types and dismisses answers on question cards"`

### Requirement: A refine that cannot run leaves the draft unchanged and says why

When no model in the cheap-model list has credentials, the app SHALL send no model request, SHALL keep the draft unchanged, and SHALL show the message "Refine needs an Anthropic, OpenAI, Google or GitHub Copilot sign-in." in the new-thread composer's error banner. When the refine result is a failure for another reason, the app SHALL keep the draft unchanged and SHALL show the message "Refine failed. Your draft is unchanged." in the same banner.

#### Scenario: A refine that cannot run keeps the draft and says why

- **WHEN** in the desktop app no model in the cheap-model list has credentials, and the user types "add a refine button" into the new-thread composer and presses "Refine prompt"
- **THEN** the composer error banner shows "Refine needs an Anthropic, OpenAI, Google or GitHub Copilot sign-in."
- **AND** the composer still holds exactly "add a refine button"
- **AND** no request reached the cheap model's server and no "Undo refine" button is shown
- **AND** when the test then gives `anthropic` credentials, makes the cheap model's server answer with HTTP status 500, and the user presses "Refine prompt" again, the banner shows "Refine failed. Your draft is unchanged." and the composer still holds exactly "add a refine button"
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/prompt-refine.spec.ts -g "a refine that cannot run keeps the draft and says why"`
