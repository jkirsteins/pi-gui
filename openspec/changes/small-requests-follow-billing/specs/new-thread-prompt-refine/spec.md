## MODIFIED Requirements

### Requirement: A cheap model refines the draft with guidance from one versioned file

A refine request SHALL follow the billing New thread shows, by the `thread-billing` requirement "Small requests use the credential of the billing pick". Without a billing pick it SHALL go to the first model with credentials from the title fallback list. It SHALL never go to the selected model itself. It SHALL contain only the draft and the guidance, which SHALL be defined only in `packages/pi-sdk-driver/src/prompt-refine-prompt.ts`.

#### Scenario: A refine request goes to the cheap model with the guidance from the prompt file

- **WHEN** a draft that starts and ends with spaces is refined with no model shown while `anthropic/claude-haiku-5-5` and `openai/gpt-5.4-mini` both have credentials
- **THEN** exactly one request is sent, and it goes to `claude-haiku-5-5`
- **AND** the request has exactly two messages, compared without any change: a system message equal to the system prompt exported by `prompt-refine-prompt`, with nothing added (no working folder), and one user message equal to the instruction exported by `prompt-refine-prompt`, a blank line, `<user_message>`, the draft exactly as given with its spaces, and `</user_message>`, one per line
- **AND** the system prompt contains each of these texts: `Keep the user's intent`, `Do not add requirements`, `Keep every file name, path, identifier`, `Keep it short`, `Goal:`, `Done when:`, `Scope:`, `at most 3 questions`

### Requirement: A refine that cannot run leaves the draft unchanged and says why

When a refine finds no usable model, the app SHALL send no request, keep the draft, and show in the composer's error banner what is missing: for a billing pick the text a send with that billing fails with, otherwise "Refine needs an Anthropic, OpenAI, Google or GitHub Copilot sign-in.". When a refine fails for another reason, the app SHALL keep the draft and show "Refine failed. Your draft is unchanged." there.

#### Scenario: A refine that cannot run keeps the draft and says why

- **WHEN** in the desktop app no model in the cheap-model list has credentials, and the user types "add a refine button" into the new-thread composer and presses "Refine prompt"
- **THEN** the composer error banner shows "Refine needs an Anthropic, OpenAI, Google or GitHub Copilot sign-in."
- **AND** the composer still holds exactly "add a refine button"
- **AND** no request reached the cheap model's server and no "Undo refine" button is shown
- **AND** when the test then gives `anthropic` credentials, makes the cheap model's server answer with HTTP status 500, and the user presses "Refine prompt" again, the banner shows "Refine failed. Your draft is unchanged." and the composer still holds exactly "add a refine button"
