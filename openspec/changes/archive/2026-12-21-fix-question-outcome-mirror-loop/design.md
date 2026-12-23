## Context

`createWorkflowOwner` in `apps/desktop/electron/workflows/app-store-workflows.ts` keeps `mirrored: Map<requestId, SessionRef>`. `mirrorLeadQuestions` adds an id when it copies a lead question into the workflow thread. `mirrorLeadOutcome(requestId, outcome)` looks the id up and appends the outcome record.

`AppStore.handleSessionEvent` in `apps/desktop/electron/application/app-store.ts` calls `mirrorLeadOutcome` for every `transcriptItemAppended` event of a question item with an outcome, from any session. The driver (`packages/pi-sdk-driver/src/session-supervisor.ts`, `appendQuestionRecord` -> `recordQuestion`) fires `transcriptItemAppended` for the record it appends to the workflow thread. That record has the same request id and an outcome. So the mirror's own write triggers the next mirror write, forever.

## Goals / Non-Goals

**Goals:**

- Each mirrored question gets at most one outcome write.
- The question copy keeps working as today.

**Non-Goals:**

- Cleaning up or trimming existing session files.
- The lifecycle plugin's ask_user guard.
- Phone list truncation.

## Decisions

1. **Keep a separate set `outcomeMirrored: Set<string>` in `createWorkflowOwner`.** `mirrorLeadOutcome` returns at once when the id is not in `mirrored` or is already in `outcomeMirrored`. Otherwise it adds the id to `outcomeMirrored` before it calls `mirror(...)`, so a second call in the same tick also writes nothing.
   - Rejected: `mirrored.delete(requestId)`. The existing test "a lead question still pending after its outcome is not recorded again" shows a dialog can stay in `pendingDialogs` after its outcome. Deleting the id would make `mirrorLeadQuestions` copy the question again.
   - Rejected: also filtering events by session in `handleSessionEvent`. The set already stops the echo and any other duplicate source. A second guard adds code without a new case it covers.
2. **A failed outcome write is not retried.** The id stays in `outcomeMirrored`. The `mirror` queue already swallows the failure for later writes, and the caller in `app-store.ts` logs it. A failed write appends nothing, so it fires no event and cannot loop. The lead's own outcome event fires only once, so a retry path would never run.

## Spikes

- Ran the existing test "a lead question still pending after its outcome is not recorded again" with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "..."` in the primary checkout: 1 passed. This confirms the `Verified by` command shape. The worktree has no `node_modules`; the implementer runs `pnpm install` first.
- Code read: `mirrorLeadOutcome` never removes or marks the id, so two calls with the same id give two `appendQuestionRecord` calls. The new test proves this by failing on current code.

## Risks / Trade-offs

- If the first outcome write fails, the workflow thread shows the question without its outcome. This is accepted: it is rare and it is far better than an endless loop.

## Review bar

The checks prove the workflow owner's write logic: one question write and one outcome write per mirrored question, whatever number of outcome events arrive. They call the owner directly with a stub host. They do not prove the event wiring in `app-store.ts` or the driver's event emission, and they do not run the Electron app. These are accepted risks: the fix lives entirely in the owner, which every outcome event passes through.
