## Why

A question of a subtask lead, or of a worker under a lead, reached the user in one of two ways, by the Decisions setting of its type:

- **"Lead decides":** the lead got the card as a message and answered it.
- **"Ask me":** the lead was left out. The user got a copy of the asking thread's card, in that thread's words.

So the questions the user must answer were the ones with no project context. The asking thread knows the code of its subtask. The user knows the goal and has not read the code. On 2026-12-29 a subtask of an epic asked the user to confirm three test requirements. The user answered "do we need them?", and the subtask lead then found that two of the three tests guarded things that had never broken. The lead of the epic knew why the subtask existed and could have said so before the question reached the user.

The copy also made answers hard to follow:

- A reply in text went to the subtask's thread and did not show in the thread the user typed it in. The copy said "Not answered".
- While a copy was open, text typed in the lead's thread answered the first open copy, not the lead.

The user asked for this change directly on 2026-12-29: the lead stands between the user and the threads under it, and the setting only says who decides. No backlog task is linked.

## What Changes

- **Every choice and confirmation of a thread under a lead goes to the lead's agent**, as one message, whatever the setting. This holds for a subtask lead of an epic and for a worker or helper of any task lead. **BREAKING**: the user sees no copy of such a card in the lead's thread. A text prompt still shows there, because an agent cannot answer it.
- **The setting says who decides.** On "Lead decides" the lead answers with `answer_subtask_question`, as before. On "Ask me" the lead puts the card to the user with the new tool `put_subtask_question_to_user`: its own question, a context in the user's terms, 2 to 4 options with the answer each one sends, and a recommendation.
- **pi-gui refuses a lead's own answer to an "Ask me" card.** The rule does not depend on the model.
- **The lead's card does not block the lead.** The tool call returns at once and the card stays open. The lead goes on with other cards and messages.
- **pi-gui passes the user's pick on by itself.** The answer the lead wrote for that option goes to the asking thread, and both threads record it as decided by the user. The card shows what each option sends.
- **A reply in text goes to the lead.** The card closes, the lead is told, and the lead answers the user or passes their decision on with `decided_by` user.
- **The lead's card names the thread it is about**, with the same label a copy had, and quotes that thread's own question.
- **A lead's card whose own card was answered elsewhere closes by itself.** A worker's card stays answerable in the worker's own thread.
- The record of a copy in the lead's thread is gone with the copy. Records saved earlier still show.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sub-thread-cards`: a choice or confirmation goes to the entry point's agent, which decides it or puts it to the user.
- `epic-workflow`: the same for a subtask lead's cards, and the workflow agent's instructions say how to stand between the user and the leads.
- `lead-decisions`: the entry point's setting of a card's type says who decides, not whether the agent sees the card.
- `desktop-remote-api`, `desktop-notifications`: the scenarios that used a copy of a lead's card now use a text prompt, or the lead's own card with its label.

## Impact

- `crates/pi-client-core/src/thread_cards.rs`, `crates/pi-client-wasm/src/thread_list.rs`: the route of a card. The desktop computes the cards a phone shows, so the phone app needs no new build.
- `apps/desktop/electron/workflows/`: the messages to the lead, the new tool, the refusal, and the workflow agent's instructions.
- `packages/session-driver`, `packages/pi-sdk-driver`: a choice card can carry the subtask and thread it is about.
- The "Approve designs" button of the board still approves the listed design cards directly.
- A live-model check of the workflow agent: `plugins/lifecycle/test/live/put-to-user.live.mjs`.
