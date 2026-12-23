## ADDED Requirements

### Requirement: The lead may switch a worker's model

The lead's instructions SHALL describe `switch_worker_model`: the lead may switch any of its workers to any model, at any stage, with a reason, and the user confirms on a card. They SHALL tell the lead to tell the user in its thread which worker it switched, from which model to which and why, and to name every switch in the `summary` for the merge card.

#### Scenario: Switch instructions in the lead prompt

- **WHEN** the lead's instructions are read
- **THEN** they name `switch_worker_model`, say the switch needs a `reason` and the user's confirmation on a card, say it applies from the worker's next run, tell the lead to tell the user in its thread which worker it switched, from which model to which and why, and tell the lead to name every switch in the `summary` for the merge card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead may switch a worker's model with a reason and names each switch in the merge recap"`

### Requirement: The reviewer reports the model it ran on

The reviewer's instructions SHALL tell it to name the model it ran on in its report to the lead whenever its thread shows that it runs on a model other than its usual one: the fallback model, or a model the lead switched it to. The lead's instructions SHALL tell the lead to tell the user which model the review ran on and why.

#### Scenario: Another model is reported up

- **WHEN** the reviewer's and the lead's instructions are read
- **THEN** the reviewer is told to name the model it ran on in its report when its thread says it runs on a model other than its usual one, with the fallback and a switch by the lead as examples, and the lead is told to tell the user which model the review ran on
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a review on a model other than the reviewer's usual one is reported to the lead and the user"`

## REMOVED Requirements

### Requirement: The reviewer reports a fallback model

**Reason**: Replaced by "The reviewer reports the model it ran on", which covers the fallback and a switch by the lead.

**Migration**: The test "a review on the fallback model is reported to the lead and the user" in `plugins/lifecycle/test/prompts.test.ts` is replaced by "a review on a model other than the reviewer's usual one is reported to the lead and the user".
