## ADDED Requirements

### Requirement: The desktop sends a thread's model options like its composer picker

The desktop SHALL answer a `thread_model_options_request` for a known thread with one `thread_model_options`: the models of `pickerModels` for the effective runtime of the thread's workspace, in order, and the values of `THINKING_OPTIONS`. The message SHALL fit the plaintext limit. A request for an unknown thread or with an invalid shape SHALL get no answer. Details are in design.md, decision 2.

#### Scenario: Thread model options list the desktop composer picker's models and thinking levels

- **WHEN** a phone view with a fake host gets a state where the thread "W1:s1" belongs to the workspace W1, and W1's effective runtime has the models "anthropic" / "claude-x" (available, on), "anthropic" / "claude-b" (available, on), "anthropic" / "claude-off" (available, scope off) and "openai" / "gone" (not available, on)
- **AND** the phone sends `thread_model_options_request` for "W1:s1"
- **THEN** the view sends one `thread_model_options` for "W1:s1" whose models are, in order, the provider, model id and label of each entry of `pickerModels` for W1's runtime, which are "claude-b" and "claude-x" and nothing else
- **AND** its `thinking_levels` are the values of `THINKING_OPTIONS` in order
- **WHEN** W1's runtime has 2000 available, enabled models with labels of 100 characters and the phone asks again
- **THEN** the answer has fewer than 2000 models, they are the first ones of `pickerModels` in order, and the message is at most `MAX_PLAINTEXT_BYTES` bytes
- **WHEN** the phone sends `thread_model_options_request` for "nope" and one with a number as thread
- **THEN** the view sends nothing for them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-thread-model.spec.ts -g "thread model options list the desktop composer picker's models and thinking levels"`

### Requirement: A phone model or thinking pick takes the desktop picker's path

The desktop SHALL apply a `set_model` with the store's `setSessionModel` and a `set_thinking_level` with the store's `setSessionThinkingLevel`, and then answer `ok` true. It SHALL refuse, with a reason and no store call, what the desktop composer picker does not allow: a model that `pickerModels` does not offer for the thread's workspace, a level that is not in `THINKING_OPTIONS`, a running thread and a read-only thread. Details are in design.md, decision 3.

#### Scenario: A phone pick changes the thread, and a pick the desktop picker would not allow changes nothing

- **WHEN** a phone view with a fake host that records each model and thinking change gets the state of the scenario above, with "W1:s1" idle
- **AND** the phone sends the command "c1" for "W1:s1" with `set_model` "anthropic" / "claude-b", and the command "c2" with `set_thinking_level` "high"
- **THEN** it gets `command_result` "c1" and "c2" with `ok` true
- **AND** the fake records the model change "anthropic" / "claude-b" and the thinking change "high", both for the session ref of "W1:s1"
- **WHEN** the phone sends for "W1:s1", each with its own id, `set_model` "anthropic" / "claude-off", "openai" / "gone" and "anthropic" / "nope", and `set_thinking_level` "turbo"
- **AND** it sends `set_model` "anthropic" / "claude-b" for a running thread of W1, and for a worker thread whose task lead is "W1:s1"
- **AND** it sends `set_model` with an empty provider, and `set_thinking_level` with no level
- **THEN** each gets one `command_result` with its id, `ok` false and a non-empty `error`
- **AND** the errors are "This model is not enabled on the desktop." for the three models, "Unknown thinking level." for "turbo", "The thread is running." for the running thread and "This thread is read-only." for the worker
- **AND** the fake records no further model or thinking change
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-thread-model.spec.ts -g "a phone pick changes the thread, and a pick the desktop picker would not allow changes nothing"`
