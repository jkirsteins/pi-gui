## ADDED Requirements

### Requirement: Leaving discuss needs an understanding and a UI

In Spec and Plan tasks, a `set_stage` call that moves a task from discuss to design SHALL need an `understanding` parameter (markdown). Without it, or in a thread with no UI, the call SHALL be refused before any card and SHALL change nothing.

#### Scenario: Refused without an understanding or without a UI

- **WHEN** the lead of a task in discuss calls `set_stage` with `stage: "design"` and no `understanding`, and in a second task in discuss, in a thread with no UI, calls it with `stage: "design"` and an `understanding`
- **THEN** the first reply contains `"understanding"`, the second reply says the thread has no UI, neither call shows a card, and both task state files are unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "leaving discuss without an understanding or without a UI is refused without a card"`

### Requirement: The user confirms the understanding on a card

When a move from discuss to design has an `understanding`, `set_stage` SHALL ask the user on a card titled "Does this capture what you want?", with the text as its body and the options "Yes, that's right" and "No, needs changes". The card SHALL NOT be marked as an `ask_user` question. Only a yes SHALL move the task to design and store the text in the task state as `understanding`, replacing any earlier one. Anything else SHALL keep the stage at discuss and store nothing.

#### Scenario: A yes moves to design and stores the summary

- **WHEN** the lead of a Spec task in discuss whose state holds an older `understanding`, and the lead of a Plan task in discuss, each call `set_stage` with `stage: "design"` and an `understanding` that contains a Mermaid block, and the user picks "Yes, that's right"
- **THEN** each call shows one card whose title's first line is "Does this capture what you want?", whose title after that line is exactly the `understanding` text, whose options are exactly "Yes, that's right" and "No, needs changes", and whose options object has no `askUser` mark; each reply says "Stage is now design"; and each task state holds stage design and the new `understanding` text
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "a confirmed understanding moves a Spec or Plan task to design and is stored"`

#### Scenario: Anything but a yes keeps discuss

- **WHEN** the lead of a task in discuss calls `set_stage` with `stage: "design"` and an `understanding`, once with the user picking "No, needs changes" and once with the card closed without an answer, as a typed reply closes it
- **THEN** each reply says the stage stays discuss, tells the lead to act on a reply that follows, and tells it to call `set_stage` again with a revised `understanding`; and the task state file is unchanged after each call
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "an understanding that is not confirmed keeps the task in discuss"`
