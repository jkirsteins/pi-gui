# Spec Delta

## ADDED Requirements

### Requirement: The lead starts each worker once

The lead's instructions SHALL tell it to start each worker role at most once per task and to send every later piece of work for a role (a failed gate, added scenarios, review fixes) to that role's existing thread with `send_message_to_thread`. They SHALL say workers are listed under Task state, a second thread for a role is refused, and an unknown (archived) worker may be replaced.

#### Scenario: Later work goes to the same worker

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** the Build section says the implementer is started once and later work for it goes to the same thread with `send_message_to_thread`, says workers are listed under Task state and a second thread for a role is refused, explains when a worker may be replaced, and does not contain "one implementer at a time"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts each worker role once and sends later work to the same thread"`

### Requirement: The babysitter does not start an implementer

The babysitter's instructions SHALL tell it to send a fix that changes behaviour to the lead with `send_message_to_thread`, so the lead hands it to the task's implementer. They SHALL NOT tell the babysitter to call `create_child_thread` or to write an implementer brief.

#### Scenario: Behaviour fixes go through the lead

- **WHEN** the babysitter's instructions (`plugins/lifecycle/prompts/babysitter.md`) are read
- **THEN** they say a behaviour-changing fix goes to the lead with `send_message_to_thread`, and they contain neither `create_child_thread` nor `Role: implementer`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter sends behaviour fixes to the lead and starts no implementer"`
