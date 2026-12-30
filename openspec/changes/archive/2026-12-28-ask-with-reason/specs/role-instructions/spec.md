## ADDED Requirements

### Requirement: The lead is told when to ask against Lead decides, and never to ask in its reply

The "Decisions you make" section of `lead.md` SHALL tell the lead to ask the user about a type it decides only when the answer is the user's own to give: their taste, or something they said they want to decide or confirm themselves. It SHALL tell the lead to do so with `ask_user` and `ask_reason`, one sentence on why the user must answer, and that the card then shows with that reason. It SHALL tell the lead never to put such a question in its reply text, because the user then gets no card and no mark.

#### Scenario: lead.md has the rule

- **WHEN** the "Decisions you make" section of `lead.md` is read
- **THEN** it has the line "- Ask the user anyway only when the answer is the user's own to give: their taste, such as a look, a name or a wording, or something they said they want to decide or confirm themselves. Call `ask_user` with `ask_reason`, one sentence on why the user must answer. The card then shows with your reason on it. Never put such a question in your reply text: the user gets no card and no mark for it."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a lead asks the user against Lead decides only with a reason, never in its reply"`
