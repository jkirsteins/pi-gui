## 1. Route

- [x] 1.1 Every choice and confirmation of a thread under a lead goes to the lead's agent; the route says who decides (`crates/pi-client-core/src/thread_cards.rs`)
- [x] 1.2 A card that goes to an agent notifies nobody and shows no copy

## 2. The lead's own card

- [x] 2.1 The messages to the lead say who decides, by the setting of the card's type
- [x] 2.2 Tool `put_subtask_question_to_user`: opens the lead's card and returns at once
- [x] 2.3 pi-gui passes the user's pick on, and tells the lead when the card closes with no pick
- [x] 2.4 pi-gui refuses the lead's own answer to an "Ask me" card
- [x] 2.5 The lead's card carries the subtask and the thread it is about, and closes when that thread's card is answered elsewhere
- [x] 2.6 The workflow agent's instructions describe the role

## 3. Records

- [x] 3.1 A reply in text is recorded as "Answered in text"
- [x] 3.2 Remove the copy of a lead's question in the workflow thread and the driver's writer for it

## 4. Proof

- [x] 4.1 Unit tests for the route, the messages, the tool and the refusals
- [x] 4.2 Electron tests: a task lead and a workflow lead put a card to the user; a reply in text; a restart
- [x] 4.3 Live-model check `plugins/lifecycle/test/live/put-to-user.live.mjs`
