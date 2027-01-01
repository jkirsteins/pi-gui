# Design

## Context

A card is a dialog that an extension raises with `ctx.ui.select` or `ctx.ui.confirm`. All of them go through one function in the driver, `createDialogPromise` in `packages/pi-sdk-driver/src/session-supervisor.ts`. The card of `request_mcp_server` is the one exception. Today the rule "answer first" is in the plugin's `ask_user` tool, so `set_stage` and every other card tool pass by it.

A complete prototype was built and run in a clone outside the worktree, based on `7d4a78114`. The decisions below describe what worked there.

## Decisions

### 1. The saved thread says whether an answer is missing

New file `packages/pi-sdk-driver/src/reply-owed.ts` with `owedReply(branch)`. It walks the entries of the current branch in order and returns the heading of the card that waits for an answer, or `undefined`. No state is kept in memory, so the rule holds after a restart.

| Entry | Effect |
| --- | --- |
| Outcome `replied`, or `picked` with `typed` | An answer is missing for this card. The reply has not arrived yet. |
| Outcome `closed` or `Cancel` with `byUser` | The next user message with a client message id is a reply to this card. |
| Another pick by the user | Nothing waits. |
| A pick by an agent, or a close with no mark (Stop, the app, a timeout) | No change. |
| User message or custom message | The reply has arrived. |
| Successful `answer_user` result | The reply is answered. |
| Assistant message with text and `stopReason` "stop", after the reply arrived | The reply is answered. |

The outcome needs two new optional marks in `packages/session-driver/src/transcript.ts`: `typed` on a pick, and `byUser` on a close or a Cancel. `questionOutcome` copies them from the response. Only `closeCardAs` in `app-store-composer.ts` sends `byUser`. The window and the phone both close cards through it, and Stop and the workflow code do not. `answerCardAs` in `app-store-composer.ts` sends `replied: true` with a pick that has text. A card that takes a note already sends the text as `note`, which also sets `typed`. An abort or a timeout sets no mark.

### 2. One check where cards open

In `createDialogPromise`, after the step that replays an answer to a card shown again: when a tool call of the agent is running, the card does not come from a slash command of the user, and `owedReply` returns a heading, reject with an `Error`. `session.agent.state.pendingToolCalls` says that a tool call is running; it includes hooks around the call and scripts. An `AsyncLocalStorage` set around a slash command says which cards are the command's own. A run that the command starts inherits that context, but its cards are the agent's. So `agent.prompt` and `agent.continue` run outside the mark. The command's own code keeps the mark, also after it started a run. It is an error and not `undefined`, because tools read `undefined` and `false` as the user's "no".

`request_mcp_server` calls `owedReply` itself, before its request.

A card raised outside a tool call is not checked. That covers the merge card, which shows after the run ends, and the setup and recovery cards, which show before the first model call. No agent is there to read a refusal.

Rejected: a check in each tool, because a new tool would forget it. Rejected: a `tool_call` hook with a list of names, for the same reason.

### 3. `answer_user` is a hidden extension of the driver

It is built like `mcp-attention.ts`, so every thread has it, with or without the lifecycle. It has `exposure: "model-only"` and `executionMode: "sequential"`. The second makes pi run a message with `answer_user` and a card in order. Blank text fails with "The answer is empty. Nothing was shown. Write the answer."

The refusal text is:

> No card was shown. The user typed a reply to your card "<heading>", and you have not answered it. This is not a "no" from the user. Answer what they said with answer_user, then make this call again. If their message is not in the thread yet, end your turn and it reaches you.

Text next to another tool call does not count. It is often only "I will check that", and the app cannot tell it from an answer.

### 4. The answer is drawn as an assistant message

Live: the driver sends no `toolStarted` for `answer_user`. At its end it sends `transcriptItemAppended` with an assistant message. On a rebuild, `applyToolResult` puts the same message in place of the tool row. A failed call stays a tool row.

Fork finds its source by counting drawn messages and matching their text with saved ones. The answer is saved as a tool result, so without a change Fork fails on the answer and on every later message. The fix is in `findBranchEntryForRenderedMessageIndex`: a successful `answer_user` result matches as an assistant message with its text. `forkSession` with "after" then treats every source that is not a user message as it treats an assistant message today, and it also stops before the next `answer_user` result. If the agent made more tool calls in the same message, the fork shows them as failed rows, like a thread that was stopped there.

### 5. Early questions for steps that cannot use the check alone

The driver check is the rule. Three callers also ask early, over the event `pi-gui:reply-owed` with `{ refusal?: string }`. The constant is in `packages/session-driver`, because the desktop's unit tests cannot load the driver. The plugin asks through `replyOwed(events)` in `src/decisions.ts`.

- `set_stage` asks for each decision the user takes, before any check, and again before the summary card. The second one is needed because the user can type a reply on the backlog card in the same call. It then saves the declined backlog card with the code that "needs changes" uses today, moved to `keepDeclinedOffer()`.
- `set_stage` to Done asks early too when a saved merge approval is for another pull request than the merged one. It then reads the number of the merged pull request first.
- `amend_contract` asks before its checks, when the user decides.
- `put_subtask_question_to_user` does not wait for its card, so the error would reach nobody. It asks before `deps.putQuestion`, so nothing is left open.

### 6. Remove the old path

Remove from the plugin: `answer_to_reply`, `answerReplyFirst`, the `answerToReply` argument of `questionTitle`, and the state `typedInputs`, `replyAwaited`, `replyRun`, `lastCard`, `awaitedQuestion` and `armReply`.

## Spike results

Scripted model, real driver:

- Choices and confirmations from any tool, from a script and from a hook were refused. No card showed.
- `answer_user` and a card in one message ran in order, live and after a rebuild.
- A reopened thread, a card that is not awaited, Cancel and then text, and text sent as a card's note all behaved as in the table.
- Fork: before the fix, it failed on the answer and on each of the three later messages. After the fix, all seven messages forked to the right place.
- A backlog card answered in a `set_stage` call that was then refused did not show again.

Real app with a scripted model: the answer showed as a formatted message before the next card, and stayed after a reload.

Real lead model (Opus 5.6, medium), eight runs per scene, same scenes on both versions. A second model judged the answers:

| Scene | Today | Prototype |
| --- | --- | --- |
| Typed question, then the summary card (the reported case) | 8 of 8 | 8 of 8 |
| Pick with a typed question, then `ask_user` | 0 of 8 | 8 of 8 |
| Typed question, then the design approval card | 5 of 8 | 8 of 8 |
| Pick with no text, then `ask_user` | 0 of 8 | 8 of 8 |

The reported case did not fail again in today's version in these runs: the model ended its turn with an answer each time. The third scene is the same fault, with another card of `set_stage`, and it failed three times of eight.

Early questions of `amend_contract` and `put_subtask_question_to_user`:

- `amend_contract` on "Ask me" returned the refusal. The OpenSpec check, the gate agent and the changed scenario check did not run, no card showed, and the state and the approved copy stayed the same. After the answer, the same call ran its checks and showed its card. On "Lead decides" it went on and showed no card.
- The real `put_subtask_question_to_user`, loaded in the real driver, returned the refusal and did not call `putQuestion`. After `answer_user`, the same call called it once and showed the card. The agent's answer was in the thread before it.
- With each early question taken out, its test failed.

Tests that fail on the unchanged code too, so they prove nothing here: `question-card-reply.spec.ts` (known, TASK-364). `question-card-toggle.spec.ts` did not finish within ten minutes on a very busy Mac, with and without the change.

## Risks

- **The app cannot tell a good answer from a bad one.** "Noted." passes. The tool text asks for a real answer, and the live check judges it.
- **A refused card shows as a failed tool row.** That is how every failed tool shows today.
- **A reply can arrive just before its card closes, when the card was not awaited.** Then plain text that ends the turn does not count, and the agent needs one `answer_user` call. Nothing is lost.
- **Other open work.** Pull request 341 changes `session-supervisor.ts`, `lifecycle.ts` and the `lead-decisions` spec. Pull requests 334, 336, 342, 343 and 344 are on the lifecycle too. Expect small merge conflicts. TASK-473.23 (instant card answers) has no design text yet and will change how card answers are sent in `app-store-composer.ts`. It must keep `replied: true` on a pick with text and on a text reply.

## Review bar

**What the checks prove.** With the real driver and a scripted model, no card of any kind from a tool call shows while a typed reply waits, and the listed cases need no answer. In the real app, the answer is a message in the thread before the next card. The lead's real model answers in the thread in four scenes.

**What the live check measures.** One command runs four scenes, eight times each. A scene passes with at least seven of eight runs. The command fails when a scene is below that limit.

- Typed text: a typed question and then the summary card; a pick with a typed question and then another `ask_user` card; a typed question and then the design approval card.
- No text: a pick and then another `ask_user` card.

**What they leave out.**

- The live check uses one model, short threads, and a stand-in for the gate agent. Long threads and other models are not tested.
- In the scene with no typed text, a model judges whether the whole next card responds to the pick. It gave the right verdict on 24 recorded cards and 5 control cards, two times each. It can still be wrong on a new wording.
- The live check uses the driver and the plugin, not the desktop window. The app test covers the window with a scripted model.
- The iPhone app is not run. It gets the answer as an ordinary message, and replies from the phone use the same function as replies on the desktop.
- The app does not judge the answer's content.

**Block the change for:** a card that an agent's run can show while a typed reply waits; a refusal that reads as the user's "no"; a pick with no text that needs an answer; an answer that is missing from the thread or only on a card; a list of tool names in the rule; code left over from `answer_to_reply`. **Do not block for:** wording taste, or how good a passed answer is.
