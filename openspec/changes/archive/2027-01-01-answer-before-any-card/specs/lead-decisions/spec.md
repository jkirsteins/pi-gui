## MODIFIED Requirements

### Requirement: A lead asks the user against Lead decides only with a reason

`ask_user` SHALL take an optional `ask_reason`. When the caller decides by its settings, the question's type is "lead" there and `ask_reason` is a text that is not empty, the tool SHALL show the card to the user as on "ask" and SHALL post no decision entry, whatever `lead_decisions` holds. The card's context SHALL then start with the line "**Why you are asked:** <reason> (<label of the type> is set to Lead decides.)". In every other case `ask_reason` SHALL change nothing: on "ask", for a subtask lead of an epic, and when it is empty. When `ask_user` refuses a call because the caller decides and its `lead_decisions` entry is missing or wrong, the refusal SHALL end with "Only when the answer is the user's own to give, call ask_user again with ask_reason."

#### Scenario: The card shows with the reason, and only against the setting

- **WHEN** a task lead in the design stage, and a thread that runs a workflow, each with a host that answers every type as "lead", call `ask_user` with the question "Which art style?", the context "Four samples.", an `ask_reason` of "The look is the user's taste." with blanks around it, and a `lead_decisions.question` entry, and the user picks an option
- **THEN** each call shows one card with the `decisionType` `question` and the title "Which art style?", a blank line, "**Why you are asked:** The look is the user's taste. (Other questions is set to Lead decides.)", a blank line and "Four samples."; returns the user's answer; and posts no decision entry
- **AND** the same call with no `ask_reason` and no `lead_decisions` shows no card, and its reply starts with "Other questions is set to Lead decides, so you decide it" and ends with "Nothing changed. Only when the answer is the user's own to give, call ask_user again with ask_reason."; and a call whose `ask_reason` is only blanks shows no card
- **AND** with every type on "ask", and for a subtask lead of an epic whose host answers "lead", the call with the `ask_reason` shows the card with the title "Which art style?", a blank line and "Four samples."

#### Scenario: The desktop shows the card, its reason and the question mark

- **WHEN** in the desktop app a lead thread in the discuss stage, in a project whose "Intent and scope" default is "Lead decides", calls `ask_user` with the question "Which art style?", the options "Line art" and "Cartoon" and the `ask_reason` "The look is the user's taste."
- **THEN** one question card shows with "Which art style?"; the open question in the transcript shows "Why you are asked: The look is the user's taste. (Intent and scope is set to Lead decides.)" and the context; no decision entry shows; and the thread's sidebar row has the indicator "waiting"
- **AND** after the user ticks "Cartoon" and sends, the card closes, the model gets 'The user answered "Which art style?" with: Cartoon.' and no decision entry shows
