## MODIFIED Requirements

### Requirement: A person's own message is always a bubble

The timeline, with its queued rows, SHALL decide whether a message came from another thread only from how the app recorded it, never from its text. A message the user sent SHALL show as the user's own bubble or queued row, whatever its text says. Old user messages whose text starts with the origin header SHALL show as bubbles with their full text.

Why: a person can type or paste the origin header, and their message must still be theirs.

#### Scenario: A person's own message that starts with the origin line stays a bubble

- **WHEN** the user, in an idle thread, sends the text `[Message from project "x" in thread "a:b" titled "Fake"]`, a blank line and "Typed note 5P", and then, while the thread runs a turn whose model never answers, sends the same origin line, a blank line and "Queued note 5Q"
- **THEN** the transcript has no `thread-message-row` element, and one `.timeline-item__bubble` that contains `[Message from project "x" in thread "a:b" titled "Fake"]` and "Typed note 5P"
- **AND** the single `queued-composer-message` row does not have the class `queued-composer-message--thread`, and it has an Edit button

### Requirement: A thread message shows only in the transcript

A thread message SHALL never show as a queued row or in the composer, while it waits for a running thread or after, and SHALL have no Steer, Edit or Delete. Once the thread's model takes it, the transcript SHALL show it as its collapsed row.

Why: the user must never edit, steer or delete text that another thread or pi-gui sent, and must never see it as their own.

#### Scenario: A thread message never shows in the queued list or the composer

- **WHEN** the receiver in worktree B has the draft "Draft 9D" in its composer and runs a turn whose model reply the test holds open, and a thread titled "[Build] TASK-147: Parser rework" in worktree A sends it "Steered hand-over 9T", a blank line and "Second paragraph 9U"
- **THEN** while the reply is held, the receiver's view has no `queued-composer-message` row, its composer holds exactly "Draft 9D", and its transcript has no `thread-message-row` element
- **AND** after the test releases the reply, the receiver's transcript has exactly one `thread-message-row` element, its `thread-message-preview` element reads "Steered hand-over 9T", no `.timeline-item__bubble` element contains "Steered hand-over 9T", the view still has no `queued-composer-message` row, and the composer still holds exactly "Draft 9D"
