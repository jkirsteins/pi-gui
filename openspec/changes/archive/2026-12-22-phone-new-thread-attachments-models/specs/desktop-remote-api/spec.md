## ADDED Requirements

### Requirement: The desktop sends a project's New thread options like its New thread picker

The desktop SHALL answer a `new_thread_options_request` for a sidebar project with one `new_thread_options`: the models of `pickerModels` for the project's effective runtime, in order, and the defaults and levels of `newThreadDefaults` and `THINKING_OPTIONS`. The message SHALL fit the plaintext limit. A request for an unknown project or with an invalid shape SHALL get no answer. Details are in design.md, decision 2.

#### Scenario: New thread options list the desktop picker's models and thinking levels

- **WHEN** a phone view with a fake host gets a state where P1's effective runtime has the models "anthropic" / "claude-x" (available, on, the default), "anthropic" / "claude-b" (available, on), "anthropic" / "claude-off" (available, scope off) and "openai" / "gone" (not available, on), and the default thinking level "high"
- **AND** the phone sends `new_thread_options_request` for P1
- **THEN** the view sends one `new_thread_options` for P1 whose models are, in order, the provider, model id and label of each entry of `pickerModels` for P1's runtime, which are "claude-b" and "claude-x" and nothing else
- **AND** its `default_model` is "anthropic" / "claude-x", its `thinking_levels` are the values of `THINKING_OPTIONS` in order, and its `default_thinking_level` is "high"
- **WHEN** P1's runtime has 2000 available, enabled models with labels of 100 characters and the phone asks again
- **THEN** the answer has fewer than 2000 models, they are the first ones of `pickerModels` in order, and the message is at most `MAX_PLAINTEXT_BYTES` bytes
- **WHEN** the phone sends `new_thread_options_request` for "nope" and one with a number as project
- **THEN** the view sends nothing for them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "new thread options list the desktop picker's models and thinking levels"`

### Requirement: A phone start carries attachments and the picked model and thinking level

A `start_thread` MAY name a model, a thinking level and attachments; with an attachment its text MAY be empty. Its uploads name no thread and use its id as their command. Main SHALL check the picks, take the uploads, save files under `remote-uploads/new-thread/<project folder>/`, and build the input with `newThreadStartInput` and `pickerFlags` like the desktop New thread screen. A refused start SHALL start nothing and drop its uploads. Details are in design.md, decision 3.

#### Scenario: A phone start with an image, a file, a model and a thinking level starts the thread with all of them

- **WHEN** a phone view with a fake host that records each start and returns `P1:s9`, an upload folder in a temporary folder, and the state of the scenario above with P1's remembered flags `{ "some-flag": true }`
- **AND** the phone uploads, with no thread and command "c1", the PNG "a.png" as "c1-0" and the file "n.txt" as "c1-1"
- **AND** it sends `start_thread` "c1" for P1 with environment `local`, kind `spec`, text "", model "anthropic" / "claude-b", thinking level "low" and the attachments "c1-0" and "c1-1"
- **THEN** it gets one `command_result` "c1" with `ok` true and thread "P1:s9"
- **AND** the fake records one input equal to `newThreadStartInput` for P1, `local`, prompt "", the image "a.png" (MIME type "image/png", the PNG's bytes as base64) and then the file whose path is `new-thread/P1/n.txt` under the upload folder, provider "anthropic", model "claude-b", thinking level "low", flags `{ "some-flag": true, ...pickerFlags({ modelId: "claude-b", thinkingLevel: "low" }) }` and plan false, apart from the attachments' random ids
- **AND** that file holds the bytes of "n.txt"
- **WHEN** the phone uploads the file "m.txt" for command "c2", and sends `start_thread` "c2" for P1 with text "Hi", no model, no thinking level and the attachment "c2-0"
- **THEN** the fake records an input with provider "anthropic", model "claude-x", thinking level "high", flags `{ "some-flag": true }` and the file `new-thread/P1/m.txt`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a phone start with an image, a file, a model and a thinking level starts the thread with all of them"`

#### Scenario: A phone start with a bad model, thinking level or attachment is refused and starts nothing

- **WHEN** the phone view of the scenario above gets, each with its own id and text "Hi" for P1, a `start_thread` with the model "anthropic" / "claude-off", "openai" / "gone", "anthropic" / "nope", the thinking level "turbo", the attachment "c9-0" that was never uploaded, and the attachment "c5-0" listed twice
- **AND** one with the model "anthropic" / "claude-off" whose id "c6" has a completed file upload "c6-0" that it names
- **AND** one with text "" and no attachment, one with a model that has no provider, and one whose attachments are not a list
- **THEN** each gets one `command_result` with its id, `ok` false, a non-empty `error` and no `thread`
- **AND** the errors are "This model is not enabled on the desktop." for the three models and for "c6", "Unknown thinking level." for "turbo", "An attachment is missing. Send again." for "c9-0", "An attachment is listed twice" for the twice-listed one, and "The message is empty" for the empty text
- **AND** the fake records no start, and afterwards the upload folder holds no file
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a phone start with a bad model, thinking level or attachment is refused and starts nothing"`
