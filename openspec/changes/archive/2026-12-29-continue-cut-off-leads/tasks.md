# Continue cut-off leads - tasks

## 1. The message

- [x] 1.1 Unit test first: "a cut-off lead is told to continue, and a question to ask again comes first" in `cut-off-questions.spec.ts`.
- [x] 1.2 `CUT_OFF_TURN_NOTICE` and `cutOffNotice` in `apps/desktop/electron/conversation/cut-off-questions.ts`.

## 2. The launch step

- [x] 2.1 Electron test first: `core/cut-off-lead.spec.ts` stops the app, once with a kill and once with a quit, while a lead and a Freeform thread run, and launches it again.
- [x] 2.2 `app-store.ts` sends the message to each task lead that the catalog listed as running.
