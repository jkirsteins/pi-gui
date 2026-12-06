## Why

A question from an agent or an extension (a yes/no confirmation or a choice) was drawn as a modal over the whole thread. The user could not read the thread or the design they were asked to approve, and switching to another thread to look something up cancelled the question, which counted as "no". Nothing in the sidebar showed that a thread was waiting for the user. Agents had no way to offer a decision as a set of options, so decisions were buried in prose.

## What Changes

- A confirmation or choice is drawn as a card above the message box of its thread. It does not cover the thread, take the keyboard, or block other threads.
- A question stays open until it is answered. Leaving the thread, the Threads view or the window no longer cancels it. Text prompts (input and editor) stay modal and still close when their thread is left.
- A thread with an open question or prompt shows a "waiting" mark in the sidebar, ahead of the running mark.
- Typing a reply while a question is open closes the question unanswered and delivers the reply to the running turn at once, so the user can answer in their own words.
- A new `ask_user` tool lets a thread's agent ask a decision with 2 to 4 options. Leads and ordinary threads are told to use it; workers keep reporting to their lead.
- The design approval card shows what changes and every scenario with the command that proves it, instead of only the change's path. A typed reply counts as "not approved yet".

## Capabilities

### New Capabilities

- `user-questions`: how a question to the user is shown, kept, marked and answered, and how an agent asks one.

### Modified Capabilities

- `design-gate`: the approval request shows the design it asks about.

## Impact

- `apps/desktop`: a new question card and shared helper, the composer panel gets a slot for it, the store keeps questions when a thread is left and closes them on a typed reply, the sidebar model and row get the waiting mark. Upstream's dialog component is unchanged and still draws text prompts.
- `plugins/lifecycle`: the `ask_user` tool, a prompt, and the design summary.
- Upstream tests that expected a modal for confirmations and choices, or expected them to be cancelled when their thread is left, are updated.
