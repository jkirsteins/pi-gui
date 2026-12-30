## Context

`QuestionCard` (`apps/desktop/src/features/extensions/question-card.tsx`) draws the thread's oldest open question. It keeps two pieces of state: the ticked option and the typed text. Its Send button calls `onSend({ option, text })`, which is `appActions.answerCard` (`apps/desktop/src/app/use-app-actions.ts:109`). That calls the IPC `answerQuestionCard`. Main routes the answer in `answerQuestionCard` (`apps/desktop/electron/conversation/app-store-composer.ts:912`): option alone, option with a note for the extension, option with text as a user message (before the answer when running, after it when idle), or text alone as a reply (close the card, deliver the text). The text goes through `deliverCardText`, which calls `submitComposerToSession` with `cardText` and no attachments.

`ComposerPanel` (`apps/desktop/src/features/conversation/composer-panel.tsx`) draws the card through its `questionCard` slot, above `ComposerSurface`. `ComposerSurface` (`composer-surface.tsx`) is the bordered box `.composer__surface` with `data-testid="composer-surface"`. The primary button is Stop when the thread runs and the box has no text, attachment or annotation (`primaryActionIsStop`). `submitComposerDraft` and `handleComposerKeyDown` in `hooks/use-session-composer.tsx` send the draft through `api.submitComposer`.

`App.tsx:850-863` builds the card list (`shownCards`) and `canReply` (the thread is running and owns the card). `canReply` only shows the hint "or type a reply below".

## Goals / Non-Goals

Goals:

- One border around the card's content and the whole message box.
- One text field and one send button. The message box answers the card in running and idle threads.
- Everything in the message box goes with the answer: text, attachments and annotations.
- Reuse the existing answer path and the normal composer send path for the message.

Non-goals:

- Any change to the driver, the lifecycle plugin, question records, re-asking, waiting marks, text prompts or sidebar quick answers.
- A new placeholder for the message box while a card is open.
- A file channel for an extension's note. `onNote` stays a text function.

## Assumptions checked

1. Main already routes every combination of option and text the merged box needs. `answerQuestionCard` takes `{ requestId, option?, text? }` and picks running or idle by the owner thread's status. Checked in `app-store-composer.ts:912-971`. Unit tests in `apps/desktop/tests/unit/composer-submit-recovery.spec.ts` cover idle card text and the running order.
2. Card text leaves the composer alone in main: `submitComposerToSession` with `cardText` sets `keepsComposer`, so main neither reads nor clears the draft or the attachments (`app-store-composer.ts:640-642`, and `sendMessageToSession` at `:1267-1275`). So the renderer must clear the draft itself, and main must remove the attachments it delivered.
3. `clearComposerDraftForSubmit` (`use-composer-draft-sync.ts:287`) only clears the renderer's copy and cancels the pending write. It relies on main clearing its own copy, which card text does not do (assumption 2). So the card path clears the draft with `setComposerDraft("")`, which writes through to main.
4. A card can be open while its thread is idle, and the real app shows it then. The lifecycle merge card is opened from a non-awaited `ctx.ui.select` in an `agent_settled` handler (`plugins/lifecycle/extensions/lifecycle.ts:558-596`). `apps/desktop/tests/core/merge-card.spec.ts:199` asserts the send button reads "Send message" with that card open, so the thread is idle. pi emits `agent_settled` to extensions after the run ends (`pi-coding-agent/dist/core/agent-session.js:761`). So a project extension in the test can open an idle card the same way.
5. A card answer is pending under the action key `hostUiResponseKey(owner.workspaceId, owner.sessionId, requestId)` (`use-app-actions.ts:116`). `isActionPending` and `usePendingKeys` read it.
6. `runStateAction` resolves `{ kind: "succeeded", state }` with main's state (`app/actions/use-desktop-actions.ts:19-22`). Main returns a state, not an error, when card text fails to deliver (`tryDeliverCardText`). So "the card closed" is read from the returned state.
7. A card shown in a thread can belong to another thread: a workflow thread shows its leads' cards (`contracts/workflow-cards.ts:52-76`). The answer and its message go to `card.owner`, as today. The message box that sends belongs to the selected thread.
8. Nothing between the card's Dismiss button and the message box's text field takes focus in a plain thread when the box is empty (`composer-surface.tsx:203-330`).
9. How attachments travel today. Main keeps each thread's attachments in `composerAttachmentsBySession`; the state pushed to a window holds its selected thread's list (`snapshot.composerAttachments`). The `submitComposer` IPC carries no attachments: main resolves the thread with `windows.targetForSender(event.sender)` (`register-desktop-ipc.ts:1205`) and reads that thread's list (`app-store-composer.ts:557-560`). `submitComposerToSession` already takes an `attachments` argument and passes it to the queued message (`buildQueuedComposerMessage`) or to `sendMessageToSession`. Card text passes `[]` today (`deliverCardText`).
10. How attachments reach the model. The driver turns image attachments into image parts and file attachments into a text block in front of the message text that names each file and its path (`injectFileAttachmentPreamble`, `packages/pi-sdk-driver/src/session-supervisor-utils.ts:388`). This holds for literal messages, both sent at once and queued (`session-supervisor.ts:1590-1602` and `:3244-3263`). An attachment with empty text is a normal message today. So a scripted model that reads text parts sees a dropped file's name.
11. How annotations travel today. They live only in the renderer (`use-transcript-annotations.ts`). At send, `annotations.take()` removes them and `formatAnnotatedPrompt` puts them as `<annotation>` blocks in front of the typed text (`use-session-composer.tsx:264-270`). A failed send calls `undo()`. So annotations are text by the time they reach main, a different path from attachments.
12. An extension's note is text only: `onNote(text)` is called from the driver's `parseResponse` with the response's `note` string. There is no place for files.
13. In an idle thread, an extension that is not awaited can start its own turn when it gets the answer (the merge card's `triggerTurn`). A message main sends after the answer can then meet a busy session. For the user's own send (`userSubmit: true`, which `deliverCardText` sets) `submitComposerToSession` catches the busy error and queues the message for the running turn instead (`app-store-composer.ts`, the `isSessionBusyError` branch). So the message is not lost.

No runtime spike was needed. Each answer is in one code path. Assumption 4 is already exercised by a passing e2e test, and the drop helper `dropFilesOnComposer` (`apps/desktop/tests/helpers/native-input.ts:268`) already adds file attachments in e2e tests.

## Decisions

### 1. Where the card is drawn

- `ComposerSurface` gets a new optional prop `questionCard?: ReactNode`. It draws it as the first child of `.composer__surface`, after the drop indicator and before the slash intent. When `questionCard` is set, the surface also gets the class `composer__surface--question`.
- `ComposerPanel` passes its `questionCard` prop to `ComposerSurface` and no longer draws it above the surface. `ExtensionNotices` stays above the surface.
- The new-thread composer passes no `questionCard`, so it does not change.
- `PendingQuestionCard` returns `null` when there is no question. `ComposerPanel` decides "a card is open" from the prop of decision 3, not from the node.

### 2. The card

In `QuestionCard`:

- Remove the `text` state, the `<textarea>` (`question-card-text`), the Send button (`question-card-send`), the `.question-card__answer` block, the hint and the props `onSend` and `canReply`.
- The tick becomes controlled: new props `ticked: string | undefined` and `onTick: (option: string | undefined) => void`. A click on a row calls `onTick(isTicked ? undefined : option)`.
- Keep the title, subtask line, body or tabs, option rows (`role="checkbox"`), the busy state, `ActionPendingIndicator`, Dismiss or Cancel (`extension-dialog-cancel`, still calling `onRespond`) and `ActionErrorAlert`. Keep `data-testid="extension-dialog"`, `data-question-card` and `aria-labelledby`.
- `PendingQuestionCard` gets the props `ticked` and `onTick` and passes them on. Its `onSend` and `canReply` props are removed. `ModalPrompt` does not change.
- `CardAnswer` stays exported and becomes `{ option?: string; text?: string; withAttachments?: true }`.

### 3. Tick state and the open card (App)

In `App.tsx`:

- Move the computation of `threadCardList` and `firstQuestionCard` above the `useSessionComposer` call. Remove `canReply`.
- Add `const [cardTick, setCardTick] = useState<{ readonly key: string; readonly option: string } | undefined>()`. The key of a card is `hostUiResponseKey(card.owner.workspaceId, card.owner.sessionId, card.dialog.requestId)`.
- `openQuestion` is `undefined` when there is no `firstQuestionCard`. Otherwise it is `{ card: firstQuestionCard, key, ticked }`, where `ticked` is `cardTick.option` when `cardTick?.key === key`, else `undefined`.
- `onTick(option)` sets `cardTick` to `{ key, option }`, or to `undefined` for `undefined`.
- Pass `openQuestion` to `useSessionComposer`. Pass `ticked` and `onTick` to `PendingQuestionCard`. Pass `questionAnswer={openQuestion ? { ticked: openQuestion.ticked !== undefined, actionKey: openQuestion.key } : undefined}` to `ComposerPanel`.
- One slot is enough: a new card has a new key, so it starts unticked.

### 4. The send button (ComposerPanel)

New prop `questionAnswer?: { readonly ticked: boolean; readonly actionKey: string }`.

When `questionAnswer` is set:

- `hasCardInput = questionAnswer.ticked || hasComposerInput`. `hasComposerInput` is today's value: text, an attachment or an annotation.
- `primaryActionIsStop = selectedSession.status === "running" && !hasCardInput`.
- Add `questionAnswer.actionKey` to the `usePendingKeys` list. `cardPending` is true while it is pending.
- The button is disabled when `cardPending`, or when it is not Stop and `!hasCardInput`. The MCP block and the model selection do not disable it, as they did not disable the card's Send.
- `aria-busy` is true while `cardPending`. The labels stay "Stop run" and "Send message". The double-click guard stays.

When `questionAnswer` is not set, every rule is the one in force today.

### 5. Sending (use-session-composer)

`UseSessionComposerParams` gets `openQuestion?: { readonly card: ThreadCard; readonly key: string; readonly ticked?: string }` and `answerCard: (card: ThreadCard, answer: CardAnswer) => Promise<boolean>`.

At the start of `submitComposerDraft`, after the `api`, session and target checks, when `openQuestion` is set:

1. When `openQuestion.ticked` is undefined and `hasComposerInput` is false: call `stopCurrentRun()` when the thread is running, then return.
2. When `isActionPending(openQuestion.key)`: return.
3. `sent = composerDraft`. When `annotations.list.length > 0`, `taken = annotations.take()` and `text = formatAnnotatedPrompt(taken.taken, sent)`; otherwise `text = sent.trim()`.
4. Call `answerCard(openQuestion.card, { ...(ticked !== undefined ? { option: ticked } : {}), ...(text ? { text } : {}), ...(composerAttachments.length > 0 ? { withAttachments: true } : {}) })`.
5. When it resolves `true`: call `setComposerDraft("")` when `composerDraftRef.current === sent`. When it resolves `false`: call `taken?.undo()`.
6. Return. The rest of `submitComposerDraft` (commands, shell, tree, MCP block, model check) does not run.

`deliverAs` is ignored on this path: main sends card text as a steer in a running thread already. So Enter and Ctrl/Cmd+Enter both answer the card.

In `handleComposerKeyDown`, the plain Enter guard that returns on an empty box also requires that nothing is ticked: with `openQuestion?.ticked` set, Enter sends. Shift+Enter, IME composition and the mention and slash menus keep their order and behavior.

The attachments are not hidden with `submittedAttachmentIds` on this path. Main removes them from the box once they are delivered (decision 7), and the state push redraws the box. The send button is disabled while the answer is pending.

### 6. answerCard returns whether the card closed

`answerCard` in `use-app-actions.ts` returns `Promise<boolean>`. It resolves `true` when the outcome is `succeeded` and `outcome.state.sessionExtensionUiBySession["<owner workspaceId>:<owner sessionId>"]?.pendingDialogs` holds no dialog with the card's `requestId`. It resolves `false` otherwise, and when `api` is missing. It keeps calling `focusComposer()` on success.

### 7. Routing with attachments (IPC and main)

IPC and validation:

- `answerQuestionCard`'s `answer` gets `withAttachments?: boolean` in `contracts/ipc.ts` and `electron/preload.ts`.
- `expectCardAnswer` (`electron/ipc/request-validation.ts:506`) reads `withAttachments` with `expectOptionalBoolean` and returns `withAttachments: true` when it is true. An answer is valid when it has an option, text, or `withAttachments`.
- The `answerQuestionCard` handler in `register-desktop-ipc.ts` passes a third argument to the owner: `windows.targetForSender(event.sender)` when the answer has `withAttachments`, else `undefined`. The attachments come from the sender window's thread, as for a normal send (assumption 9). The renderer sends no attachment data.

Main, `answerQuestionCard(store, sessionRef, answer, attachmentsFrom?: SessionRef)` in `app-store-composer.ts`:

- `attachments` is the list in `composerAttachmentsBySession` for `attachmentsFrom`, or `[]`.
- `note` is the text when an option is ticked, the dialog is a select with `takesNote === true`, and there is text. Otherwise there is no note.
- The message is `messageText = note ? "" : (text ?? "")` with `attachments`. There is a message when `messageText` is not empty or `attachments` is not empty.
- `deliverCardText` and `tryDeliverCardText` get an `attachments` argument and pass it to `submitComposerToSession` in place of `[]`. `submitComposerToSession` does not change.
- A new function `removeDeliveredAttachments(store, attachmentsFrom, delivered)` removes the delivered ids from that thread's list, then publishes and persists the rest, like `removeComposerAttachment` (`app-store-composer.ts:357`). It runs only after the message was delivered. When delivery fails, the attachments stay in the box.

| Ticked | Message | Note | Thread  | Steps                                                                                               |
| ------ | ------- | ---- | ------- | --------------------------------------------------------------------------------------------------- |
| yes    | none    | none | any     | answer (today)                                                                                      |
| yes    | none    | yes  | any     | answer with the note (today)                                                                        |
| yes    | yes     | any  | running | queue the message as the user's steer, then answer (with the note when there is one)                |
| yes    | yes     | any  | idle    | answer (with the note when there is one), then send the message                                     |
| no     | yes     | none | running | queue the message as the user's steer, then close the thread's open questions (today's typed reply) |
| no     | yes     | none | idle    | close this card (`cancelled: true`), then send the message                                          |
| no     | none    | none | any     | nothing (refresh)                                                                                   |

So on a card that takes a note, the extension gets the typed text, and the files arrive as a separate user message with empty text. In a running thread that message comes before the answer, in the same model request. In an idle thread it comes after the answer; if the extension started a turn meanwhile, the message joins that turn (assumption 13). Annotations are part of the text, so on such a card they go into the note.

The sidebar quick answer (`untilOutcome`) never sends `withAttachments`, so its path does not change.

### 8. Styles

In `apps/desktop/src/styles/main.css`:

- `.question-card` loses its border, border radius, background and box shadow, and its padding becomes `0 0 12px`. It gets `border-bottom: 1px solid var(--line)` and `margin-bottom: 10px` as the divider between the card and the rest of the box.
- Inside the message box, `.question-card` has the max height `max(160px, calc(100vh - 320px))`, and the message box's text field has the max height 120px (instead of 220px) while a card is open. Together they take the same room as the 200px of today plus a 220px text field. The long-dialogs tests are the check. The card outside the message box (the prompt-refine card) keeps `calc(100vh - 200px)`.
- `.composer__surface--question` takes the card's old border color, `color-mix(in srgb, var(--status-warning) 45%, var(--line))`. The focus style still wins while the box has focus.
- Remove `.question-card__answer`, `.question-card .question-card__answer-input` and `.question-card__hint`.

### 9. Tests helper

`answerCard(window, option, text?, scope?)` in `apps/desktop/tests/helpers/question-cards.ts`: tick `option` in the card (in `scope` when given), fill `window.getByTestId("composer")` with `text` when given, and click `window.getByTestId("send")`. Move `dragSelect` from `apps/desktop/tests/core/transcript-annotations.spec.ts` to `apps/desktop/tests/helpers/annotations.ts` and import it in both files.

## Known limits

- While a card is open, the message box's text is sent literally, as card text is today. Slash commands, `!` shell commands and `/tree` do not run. To run one, close the card first.
- On a card that takes a note, files do not reach the extension. They reach the thread as a user message next to the answer (decision 7).

## Existing scenarios that change

- user-questions, "A question is a card, not a modal": the card is inside the message box; the draft is cleared before confirming; the hint is gone in both states.
- user-questions, "Long questions and prompts keep their buttons on screen" and "A confirmation can show tabs": the card's text field and Send become the message box and its send button.
- user-questions, "A card's options toggle, and a tick never answers": the Send disabled clause moves to the new requirement on the send button.
- user-questions, "Send answers with the ticked option and passes on the text" and "Send with text alone is a reply": typed in the message box, cleared after; an idle scenario each.
- user-questions, "A question cut off by pi-gui stopping is asked again after launch": only the tick is checked; text in the message box is a draft like any other.
- user-questions, "A card has a text field and a Send button": removed. Its keyboard scenario moves to the new requirement.
- task-stages, "The merge card in the app": types in the message box.

Other tests change only in how they answer cards, with no scenario text change: every test that uses `answerCard`, and `remaining-responsive-actions.spec.ts` ("held answers to a question card..."), which double-clicks the card's Send today and must double-click the message box's send button and expect it disabled while held. `long-dialogs.spec.ts` "a long choice with a long note keeps its controls and the message box on screen" fills the message box with the ten lines instead of the card.

## Review bar

The scenario checks prove:

- The structure: one bordered box (`composer-surface`) holds the card, the only text field and the send button; the card has no text field, no Send button and no top, left or right border.
- The send button's state with a card open: Stop or Send by tick, text and attachment in a running thread, disabled with nothing in an idle thread.
- Routing from the message box: option with text and text alone, in a running thread (an `ask_user` card and a confirmation with tabs) and in an idle thread (a select opened after the run), each reaching the model in the expected request, in an idle thread only after the answer or the close, and the box empty after.
- Attachments and annotations with the answer: option, text and a file in a running thread; option and a file in an idle thread; a file alone as a reply; option and an annotation, and an annotation alone as a reply, in an idle thread. Each reaches the model, and the box has no attachment or annotation after.
- The note route in main: the note gets the text and the files go as a user message, in the right order for a running and an idle thread, and the box's attachments are removed only after delivery.
- The keyboard path: Tab through the options and Dismiss to the message box, Space to tick, Enter to send.
- No card: after the card closes the box has no card part and sends a normal message.
- The long-card layouts keep the options, Dismiss or Cancel, the send button and the message box inside the window.
- The merge card's note and text-alone paths from the message box, with the real lifecycle plugin.

They leave out:

- The look: the divider, spacing, the warning border color and the focus style.
- Image attachments end to end. They take the same `attachments` argument as files; the driver's image handling is the composer's and is not changed.
- The note route end to end with a real extension that starts its own turn in an idle thread (assumption 13). Main's order is checked by the unit test.
- Commands and shell text being sent literally while a card is open (a known limit).
- The MCP block and model selection not blocking a card answer.
- Editing a queued message while a card is open.
- An idle answer whose message then fails to send. The card is closed, the attachments stay in the box, and the typed text is cleared.

These are accepted risks.

## Size

The change has 32 scenarios. 9 are copied unchanged, because OpenSpec needs every scenario of a modified requirement. 12 are new. 11 change wording, most of them only from "the card's Send" to "the message box's send button".

Keep one change. It is one UI change: the card cannot move into the message box without the box taking over its text field and Send, and the box's attachments and annotations must then go somewhere when it answers the card. A slice without one part would leave two inputs, a card with no way to send, or attachments that a send silently leaves behind.

## Risks / Trade-offs

- [A long card plus a tall draft can push the box off screen] -> The card's max height leaves room for the text field's max height (decision 8), and the adapted long-dialogs tests check it in a 600px tall window.
- [The tick now lives in App] -> One slot keyed by owner and request id, so a new card always starts unticked and a stale tick never applies to another card.
- [Attachments come from the sender window's selected thread, which main reads at handling time] -> This is how a normal send works today (assumption 9). A thread switch between the click and main's handling is the same race the composer already has.

## Review fix round 1

The fix plans are in `tasks.md`, section "Review fix round 1". All seven findings are accepted.

| Finding                                                           | Verdict          | Reason                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. A card closed elsewhere eats the reply                         | Accepted, rule 1 | Main returns a normal state when the card is gone (`app-store-composer.ts`, `answerQuestionCard`, first `if`), and the renderer reads "card gone" as "answered", so it clears a draft that was never sent. Reproduced in Electron.                     |
| 2. An answer clears another thread's draft                        | Accepted, rule 1 | The completion compares only the text (`use-session-composer.tsx`, card branch). Reproduced in Electron. The same fix also clears the sent text from the answered thread when the user left it while the answer was pending.                           |
| 3. An idle `!` reply loses its files                              | Accepted, rule 1 | `sendMessageToSession` treats literal text that starts with `!` as a shell command and drops its attachments; the new removal then deletes them from the box. The driver already ignores shell parsing for literal input. Reproduced by the unit test. |
| 4. A reply can be sent twice                                      | Accepted, rule 1 | In an idle thread main closes the card before it delivers the text. Once the close is drawn, the button loses its pending state and sends the same draft again. Reproduced in Electron.                                                                |
| 5. Enter stops the run while an annotation-only answer is pending | Accepted, rule 1 | The stop check comes before the pending check in the card branch, and the taken annotations leave the box empty. Reproduced in Electron.                                                                                                               |
| 6. Enter does not answer a card opened by a waiting slash command | Accepted, rule 1 | The Enter guard in `handleComposerKeyDown` still checks the normal send key, which the waiting command keeps pending; the button ignores it. Reproduced in Electron.                                                                                   |
| 7. The idle checks miss the answer-first order                    | Accepted, rule 3 | The requirements say the text is sent after the answer or the close, and the review bar covers idle routing. The reviewer moved delivery first in the bundle and the five checks still passed.                                                         |

Contract change: the five idle scenarios ("Option and text in an idle thread", "Text alone in an idle thread", "Option and a file in an idle thread", "Option and an annotation in an idle thread", "An annotation alone is a reply") each get one more line: the extension logged its answer (or the close) before the model request with the user's message was made. Their names and `Verified by` commands do not change. No scenario is added or removed. Findings 1 to 6 get regression tests only.

Decision 8 now describes the card and text field heights as built. The reviewer found the built values fit the approved layout checks.

## Review fix round 2

The fix plans are in `tasks.md`, section "Review fix round 2". Both findings are accepted. Both are on lines added in round 1.

| Finding                                                   | Verdict          | Reason                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. A second pending answer unlocks the first thread       | Accepted, rule 1 | `answering` is one slot, so an answer sent in thread B replaces A's. Back on A, the guard and the button see nothing pending, and A's reply can be sent again. Reproduced in Electron. Fix: a map from the sending thread to its answer's action key.                                                                                                                                             |
| 2. An answer erases a newer draft saved by another window | Accepted, rule 1 | For a thread the window no longer shows, the renderer compares the sent text with its own cache and then writes `""` to main unconditionally, so a draft another window saved meanwhile is lost. Reproduced in Electron. Fix: a new IPC call `clearAnsweredComposerDraft(target, sentDraft)`, where main clears the draft only when it still equals the sent text. The renderer cache is removed. |

Why main can compare: a window flushes a thread's draft to main when it leaves that thread, and the new call runs on the same queue as draft writes. So main holds either the sent text (clear it) or a newer draft (keep it). A thread that is still shown is cleared by the renderer as before.

Contract change: none. No scenario is added, removed or reworded. Both fixes get regression tests only.

## Review fix round 3

The user allowed one more round for this single finding. The fix plan is in `tasks.md`, section "Review fix round 3".

| Finding                                              | Verdict          | Reason                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The conditional clear trims the draft it compares | Accepted, rule 1 | The `clearAnsweredComposerDraft` handler validates with `expectNonEmptyString`, which returns the trimmed string (`request-validation.ts:84-90`). Main stores drafts as typed. So a draft with spaces around it is never cleared, and a newer draft equal to the trimmed text is erased. Reproduced in Electron. Fix: a validator `expectSentDraft` that refuses a non-string or `""` and returns the string unchanged. |

I checked the rest of the path, and nothing else changes the text. The renderer sends the draft as it is, preload passes it on, the draft sync writes it as it is, `setComposerDraftForSession` stores it as it is, and the compare uses `!==`. The trim in the handler was the only change to the text.

Contract change: none. No scenario is added, removed or reworded. The fix gets regression tests only.
