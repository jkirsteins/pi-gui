# Ask with a reason - tasks

## 1. The tool

- [x] 1.1 Plugin test first: "ask_user with ask_reason shows the card on Lead decides, with the reason on it" in `plugins/lifecycle/test/lead-decisions.test.ts`.
- [x] 1.2 `askReasonOf` and `ASK_REASON_HINT` in `plugins/lifecycle/src/decisions.ts`; the reason line in `questionTitle`; `ask_user` takes `ask_reason`.

## 2. Instructions

- [x] 2.1 `lead.md`: when to ask against Lead decides, and never in the reply.
- [x] 2.2 The workflow agent's instructions and the sub-thread card notice.
- [x] 2.3 `plugins/lifecycle/test/prompts.test.ts`, `apps/desktop/tests/unit/workflow-agent.spec.ts` and `apps/desktop/tests/unit/sub-thread-cards.spec.ts` pin the texts.

## 3. The real Electron surface

- [x] 3.1 `core/lead-decisions.spec.ts`: "a lead asks the user against Lead decides, and the card shows its reason".

## 4. Live check on the lead's model

- [x] 4.1 `plugins/lifecycle/test/live/ask-reason.live.mjs`: the scenarios, run on the changed code and on the code before the change.
