# Tasks

Write each test first and see it fail. Names of files are from the repository root.

## 1. The rule in the driver

- [x] 1.1 Write `packages/pi-sdk-driver/test/reply-owed.test.mts` on the setup of `question-records.test.mts` (real Pi, scripted provider). It holds these four tests, and each covers every line of the scenario with the same name:
  - "Every kind of card is refused after every kind of typed reply"
  - "What needs no answer"
  - "What counts as the answer"
  - "Fork works on the answer and after it"
- [x] 1.2 Add `typed`, `byUser` and `replied` to the types in `packages/session-driver/src/transcript.ts` and `types.ts`, allow a `SessionTranscriptMessage` in `TranscriptItemAppendedEvent`, and export `REPLY_OWED_EVENT` from `index.ts`. Set and read the marks in `session-supervisor-utils.ts` (Decision 1).
- [x] 1.3 Write `src/reply-owed.ts` with `owedReply`, `replyOwedText` and `createAnswerUserExtension`, and register the extension as `pi-gui-answer-user` (Decisions 1 and 3).
- [x] 1.4 Add the check to `createDialogPromise` and to `request_mcp_server` (Decision 2).
- [x] 1.5 Draw the answer as a message, live and on a rebuild, and make Fork find it (Decision 4).
- [x] 1.6 In `question-records.test.mts` and `restored-questions.test.mts`, expect `byUser: true` on closes by the user. No other expectation changes.

## 2. The desktop

- [x] 2.1 In `answerCardAs` of `app-store-composer.ts`, send `replied: true` with a pick that has text.
- [x] 2.2 In `workflow-runtime.ts`, give `createPutSubtaskQuestionToUserTool` the extension's `events` and ask before `deps.putQuestion` (Decision 5). Pass `events` in the existing test of the put tool in `workflow-questions.spec.ts`.
- [x] 2.3 In `workflow-questions.spec.ts`, write the test "the put tool returns the refusal while a typed reply is not answered". Its `events` answer `pi-gui:reply-owed` with a refusal. The call returns that text, `putQuestion` is not called and no card shows. Then the events give no refusal, and the same call calls `putQuestion` once and shows its card.
- [x] 2.4 Write `apps/desktop/tests/core/answer-before-card.spec.ts` with the test "the answer is in the thread when the next card shows", which covers every line of that scenario, and the script `test:core:answer-before-card`, like `test:core:mcp-thread-card`.

## 3. The lifecycle plugin

- [x] 3.1 Give `test/support/harness.ts` an option `owed` that answers the event `pi-gui:reply-owed`. Write `plugins/lifecycle/test/reply-owed.test.ts` with these tests:
  - "set_stage stops before its checks": refused on "Ask me" with no check, no card and the same stage; goes on with "Lead decides".
  - "amend_contract stops before its checks": the same, on the setup of `lifecycle-amend.test.ts`. The gate agent and the changed scenario check do not run, and the approved copy stays. After the answer, the same call shows its card.
  - "a reply on the backlog card stops the call before the summary card": the next call shows the summary card and not the backlog card.
  - "The guidance and the tools name one way to answer": covers every line of that scenario.
- [x] 3.2 Add `replyOwed` to `src/decisions.ts` and use it in `set_stage` and `amend_contract`, with `keepDeclinedOffer` (Decision 5).
- [x] 3.3 Remove the old path (Decision 6). Delete `test/lifecycle-answer-first.test.ts`. In `test/lead-decisions.test.ts`, take the `answer_to_reply` part out of the test "ask_user with ask_reason shows the card on Lead decides, with the reason on it", and keep the rest of it. Update `test/ask.test.ts`, `test/prompts.test.ts` and `test/live/ask-reason/tools.ts`. In `test/lifecycle-close.test.ts`, leave `pi-gui:reply-owed` out of the events that three tests compare.
- [x] 3.4 Rewrite the reply line in `prompts/ask.md` and `ANSWER_FIRST_RULE` in `src/ask.ts`.

## 4. The live check

- [x] 4.1 Write `plugins/lifecycle/test/live/answer-reply.live.mjs` with the four scenes, `--trials` (8 if not given), `--only` and `--root`. Exit 1 when a scene has fewer than seven of eight passes, or the same share of other run counts. A run with an error, no judge result or no next card is a failed run. Start from `eval/answer-reply.live.mjs` in the task's scratch folder, and do not change its scenes or its judge.
- [x] 4.2 Run it once. If a scene fails, report the runs to the lead before you change any wording.

## 5. Finish

- [x] 5.1 Search the repository without `openspec/` and `backlog/` for `answer_to_reply`, `answerReplyFirst` and `armReply`. None is left. Run `pnpm check`, the plugin tests, the driver tests and the scenario checks. Commit and push.

## Review fix round 1

Findings of the review at `ff88b790d`. All accepted fixes were built and run in a clone at that commit. The patch is `fix-round-1.patch` in the task's scratch folder. Read it before you start; it needs formatting.

Refuted, no change:

- **5, a note that a tool returns to the model.** The app has no such tool. Only the merge card uses `onNote`. It shows outside a tool call, and its note goes to the agent as a separate custom message, which counts as arrived.
- **8, Fork after compaction picks an older answer with the same text.** Ordinary assistant messages do the same on unmodified code: a fork from the visible "Yes." opened with the old question. It is an older fault of the text match, and this change does not make it worse.

Tasks:

- [x] 6.1 (findings 1 and 2) In `createDialogPromise`, check only while `session.agent.state.pendingToolCalls` is not empty, and not for a card of the user's slash command. Mark the command with an `AsyncLocalStorage` around `sendCheckedMessage`, and end the mark at `agent_start` (Decision 2).
- [x] 6.2 (findings 3 and 4) Add `byUser` to the `cancelled` and `confirmed` responses in `types.ts` and to a pick in `transcript.ts`. Send it from `closeCardAs` only. In `owedReply`, a close with no mark and a pick by an agent change nothing (Decision 1).
- [x] 6.3 (finding 7) In `forkSession`, "after" also stops before the next `answer_user` result (Decision 4).
- [x] 6.4 (finding 6) In `set_stage` to Done with an approval saved by the user, when a reply waits and the user decides Done, read the merged pull request first. Return the refusal when its number is not the approved one (Decision 5).
- [x] 6.5 Tests in `reply-owed.test.mts`. Under "Every kind of card is refused after every kind of typed reply": "closed, then another card times out, then typed", "while a slash command of the user is open", "in a run that a slash command started". Under "What needs no answer": "Stop or the app closed the card and the user types later", "a hook's card before the first model call", "a slash command's own card while a tool runs". New test: "Fork from one of two answers in one agent message".
- [x] 6.6 In `card-answer-race.spec.ts`, write "a card the user closes says so to the runtime" for the window and the phone. In `question-records.test.mts` and `restored-questions.test.mts`, send `byUser: true` where the test plays the user closing a card. No expectation changes.
- [x] 6.7 In the plugin's `reply-owed.test.ts`, write "set_stage stops before the merged gate when the saved approval is for another PR". It also shows that Done goes on when the approval is for the merged pull request.
- [x] 6.8 (finding 9) In "The guidance and the tools name one way to answer", take the picked and the closed text from real `ask_user` calls.
- [x] 6.9 (finding 10) In `answer-reply.live.mjs`, fail a run in Q1 to Q3 when the next card is the wrong one, and fail P1 when its card has an "Answer to your ..." heading. Check it with the reviewer's `eval-mock`: the command must exit 1. Do not run the live check again for this: all 32 recorded runs of the final code also pass the stricter rule.
- [x] 6.10 Run `pnpm check`, the plugin tests, the driver tests and the scenario checks except the live one. Commit and push.

## Review fix round 2

Findings of the review at `65432f0d2`. Both are accepted. The fixes were built and run in a clone at that commit. Apply `fix-round-2.patch` from the task's scratch folder with `git apply`. It holds all of 7.1 to 7.3.

- [x] 7.1 (slash command, rule 1) In `session-supervisor.ts`, make `userCommand` an `AsyncLocalStorage<boolean>`. Remove `startedRun` and its lines in `agent_start`. Add `leaveCommandInRuns(session)`, called after `installMessageId(session)`. It wraps `agent.prompt` and `agent.continue` once per agent, so that they run with the mark `false`. `createDialogPromise` checks when a tool call is pending and `userCommand.getStore()` is not true (Decision 2).
- [x] 7.2 Tests in `reply-owed.test.mts`. Let the command `hold` start or queue a message, and remove the command `begin`.
  - New, under "What needs no answer": "a slash command's own card while a tool of the run it started runs". It fails before 7.1: the command's card never shows.
  - Extended, under "Every kind of card is refused after every kind of typed reply": "in a run that a slash command started". It covers the run, a message queued at the end of the run, and a later run while the command is open. It fails when the wrap of `agent.continue`, or the whole wrap, is removed.
  - New, in the same group: "after a message that a slash command queued into the run". It passes before 7.1 too and guards that direction.
- [x] 7.3 (live check, rule 3) In `answer-reply.live.mjs`, replace the heading pattern of P1 with a judge that reads the whole card and its options (`cardJudgePrompt`). P1 passes only when the judge says "no". Use one `ask` function for both judges. Write the whole card to the output file. Check it without a model: with `--only P1 --trials 1 --parallel 1`, the command must exit 1 with `--root` at `review-346-pass2/eval-inline` and at `review-346-pass2/eval-heading`, and exit 0 with `--root` at `eval-no`, where the stub judge says "no". All three are in the scratch folder. Do not run the live check again for this.
- [x] 7.4 Run `pnpm check` and `reply-owed.test.mts`. Commit the code with the edits of `design.md`, the spec and this file. Push.

## Scenario checks

### user-questions

#### A typed reply is answered before the next card

- Every kind of card is refused after every kind of typed reply: `pnpm build:shared && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG node --test packages/pi-sdk-driver/test/reply-owed.test.mts`
  (about 1 min)
- What needs no answer: `pnpm build:shared && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG node --test packages/pi-sdk-driver/test/reply-owed.test.mts`
  (about 1 min)
- What counts as the answer: `pnpm build:shared && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG node --test packages/pi-sdk-driver/test/reply-owed.test.mts`
  (about 1 min)

#### The answer shows as the agent's message before the next card

- The answer is in the thread when the next card shows: `pnpm --dir apps/desktop run test:core:answer-before-card`
  (about 3 min)
- Fork works on the answer and after it: `pnpm build:shared && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG node --test packages/pi-sdk-driver/test/reply-owed.test.mts`
  (about 1 min)

#### Long steps and background cards tell the agent early

- A lifecycle step stops before its checks and keeps what the user answered: `node --test plugins/lifecycle/test/reply-owed.test.ts`
  (about 10 s)
- A lead's card for the user returns the refusal: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "the put tool returns the refusal while a typed reply is not answered"`
  (about 15 s)

#### Agents are told to answer typed replies in the thread

- The guidance and the tools name one way to answer: `node --test plugins/lifecycle/test/reply-owed.test.ts`
  (about 10 s)

#### The lead's real model answers typed replies in the thread

- The lead answers typed text before its next card: `pnpm build:shared && node plugins/lifecycle/test/live/answer-reply.live.mjs`
  (about 10 min, expensive: 32 short runs of the lead's real model and a judge on the user's Claude subscription; both scenarios share this one run)
- The lead goes on after a pick with no text: `pnpm build:shared && node plugins/lifecycle/test/live/answer-reply.live.mjs`
  (about 10 min, expensive: 32 short runs of the lead's real model and a judge on the user's Claude subscription; both scenarios share this one run)

### lead-decisions

#### A lead asks the user against Lead decides only with a reason

- The card shows with the reason, and only against the setting: `node --test plugins/lifecycle/test/lead-decisions.test.ts`
  (about 15 s)
- The desktop shows the card, its reason and the question mark: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "a lead asks the user against Lead decides, and the card shows its reason"`
  (about 3 min)
