## Why

Today a question card sits above the message box as a separate bordered box. It has its own text field ("Add more context, if you want...") and its own Send button. The message box below has a second text field and a second send button. Two text fields and two send buttons are confusing. The rules also change with the thread's state: the message box counts as a reply to the card only while the thread is running, and the card shows the hint "or type a reply below" only then.

## What Changes

- The question card moves inside the message box. One border wraps the card's content and every part of the message box: chips and pinned cards, the text field, attachments, the model and effort pickers, the context meter, attach and send.
- **BREAKING** The card loses its own text field and its own Send button. The card keeps its title, body or tabs, option rows and Dismiss (or Cancel).
- The message box's send button and Enter answer the card. The ticked option and the typed text go together, as the card's Send did. Text with nothing ticked closes the card unanswered and is the user's reply. This works the same in running and idle threads.
- A ticked option counts as input. While the thread runs and an option is ticked, the button is Send, not Stop.
- Attachments and annotations in the message box go with the answer, on the same route as the text. An attachment or annotation alone counts as input and is sent as a reply. On a card that takes a note, the extension gets the text, and the files reach the thread as a user message.
- After the card is answered, the message box is empty. The old rule "the message box keeps its draft" goes away.
- Known limit: while a card is open, the text is sent literally, so slash and shell commands do not run.
- The hint "or type a reply below" is removed.
- Without a card, the message box looks and works as before.

Not changing: how an option or a note reaches the agent or extension, how questions are recorded, kept across thread switches and asked again after a restart, waiting marks, text prompts as modals, the `ask_user` tool rules, and sidebar quick answers.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: the card is drawn inside the message box and answered from it, with the box's text, attachments and annotations; the card's own text field and Send button are removed; the scenarios that type in the card or click its Send now use the message box.
- `task-stages`: the scenario "The merge card in the app" types in the message box and clicks its send button.

## Impact

- Renderer: `apps/desktop/src/features/extensions/question-card.tsx`, `apps/desktop/src/features/conversation/composer-panel.tsx`, `composer-surface.tsx`, `hooks/use-session-composer.tsx`, `apps/desktop/src/app/App.tsx`, `apps/desktop/src/app/use-app-actions.ts`, `apps/desktop/src/styles/main.css`.
- IPC and main: `answerQuestionCard` gets `withAttachments`; main takes the sender window's attachments and delivers them with the text through `deliverCardText` and `submitComposerToSession` (`apps/desktop/contracts/ipc.ts`, `electron/preload.ts`, `electron/ipc/request-validation.ts`, `electron/ipc/register-desktop-ipc.ts`, `electron/conversation/app-store-composer.ts`).
- No change to the driver or the lifecycle plugin.
- Tests: `apps/desktop/tests/helpers/question-cards.ts`, a new `apps/desktop/tests/helpers/annotations.ts`, `apps/desktop/tests/unit/composer-submit-recovery.spec.ts`, and the e2e tests that type in the card or click its Send.
