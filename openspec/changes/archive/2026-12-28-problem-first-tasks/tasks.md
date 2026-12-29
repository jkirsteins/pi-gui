# Problem-first tasks - tasks

## 1. One row for intent

- [x] 1.1 Plugin test first: "a question a task lead asks in discuss follows Intent and scope" in `plugins/lifecycle/test/lead-decisions.test.ts`, and the discuss recipe in the Ask me and Lead decides tests.
- [x] 1.2 `askDecisionType` in `plugins/lifecycle/src/decisions.ts`; `ask_user` uses it and takes `lead_decisions.understanding`.
- [x] 1.3 The label "Intent and scope" in `plugins/lifecycle/src/decisions.ts` and `apps/desktop/contracts/lead-decisions.ts`, with the new subtitle.

## 2. Instructions

- [x] 2.1 `lead.md`: the Intent and scope sentence, the ticket rule, the side remark rule, the Plan rule for results judged by eye.
- [x] 2.2 `designer.md`: binding scope, side remarks, verification by a look.
- [x] 2.3 `backlog.md` and `lead-backlog.md`: problem first, and the source task follows the confirmed understanding.
- [x] 2.4 The workflow agent's instructions and the `start_thread` tool text.
- [x] 2.5 `plugins/lifecycle/test/prompts.test.ts` and `apps/desktop/tests/unit/workflow-agent.spec.ts` pin the texts.

## 3. The real Electron surface

- [x] 3.1 `core/lead-decisions.spec.ts`: a lead's question in discuss is decided under "Intent and scope"; the subtitles.
- [x] 3.2 `core/epic-workflow.spec.ts`: "a lead's question is answered through the workflow thread" with "Intent and scope" on "Lead decides".
